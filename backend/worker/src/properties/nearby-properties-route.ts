import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import { serializePublicProperty, type PublicPropertyRow } from './public-property-list-route';

export interface NearbyPropertyRow extends PublicPropertyRow {
  latitudeMicrodegrees: number | null;
  longitudeMicrodegrees: number | null;
  reviews?: Array<{ rating: number }>;
}
export interface NearbyPropertyStore {
  listCandidates(input: { minLatitude: number; maxLatitude: number; minLongitude: number; maxLongitude: number }): Promise<NearbyPropertyRow[]>;
}
function numberParam(url: string, key: string, min: number, max: number): number {
  const raw = new URL(url).searchParams.get(key);
  if (raw === null || raw.trim() === '') throw new ApiError('bad_request', `Missing or invalid ${key}.`);
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max) throw new ApiError('bad_request', `Invalid ${key}.`);
  return value;
}
function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const radians = (value: number) => value * Math.PI / 180;
  const dLat = radians(lat2 - lat1), dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
export function createNearbyPropertiesHandler(store: NearbyPropertyStore) {
  return async (context: Context) => {
    const latitude = numberParam(context.req.url, 'latitude', -90, 90);
    const longitude = numberParam(context.req.url, 'longitude', -180, 180);
    const radius = new URL(context.req.url).searchParams.has('radius')
      ? numberParam(context.req.url, 'radius', 0.1, 100) : 5;
    const latDelta = radius / 111;
    const longitudeScale = Math.max(Math.cos(latitude * Math.PI / 180), 0.1);
    const lngDelta = radius / (111 * longitudeScale);
    const candidates = await store.listCandidates({
      minLatitude: Math.max(-90, latitude - latDelta),
      maxLatitude: Math.min(90, latitude + latDelta),
      minLongitude: Math.max(-180, longitude - lngDelta),
      maxLongitude: Math.min(180, longitude + lngDelta),
    });
    const data = candidates.flatMap((row) => {
      if (row.latitudeMicrodegrees === null || row.longitudeMicrodegrees === null) return [];
      const distance = distanceKm(latitude, longitude, row.latitudeMicrodegrees / 1e6, row.longitudeMicrodegrees / 1e6);
      if (distance > radius) return [];
      const reviews = row.reviews ?? [];
      const { reviews: _reviews, latitudeMicrodegrees: _lat, longitudeMicrodegrees: _lng, ...safeRow } = row;
      const averageRating = reviews.length
        ? Number((reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1)) : 0;
      return [{ ...serializePublicProperty(safeRow), distance: Number(distance.toFixed(2)), averageRating, totalReviews: reviews.length }];
    }).sort((a, b) => Number(a.distance) - Number(b.distance)).slice(0, 100);
    return context.json({ success: true, total: data.length, radius, data });
  };
}
