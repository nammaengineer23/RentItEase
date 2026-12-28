import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type Principal = { id: string; role: string };
type RouteContext = Context<{ Bindings: { PROPERTY_MARKETPLACE_ENABLED?: string }; Variables: { applicationUser: Principal } }>;
type EnquiryStatus = 'OPEN' | 'CONTACTED' | 'CLOSED';
type Enquiry = Record<string, unknown> & { id: string; propertyId: string; senderId: string; status: EnquiryStatus };
export interface PropertyEnquiriesStore {
  findEnquiryProperty(id: string): Promise<{ id: string; ownerId: string; transactionType: string; isVerified: boolean; isAvailable: boolean } | null>;
  createEnquiry(input: { propertyId: string; senderId: string; message: string }): Promise<Enquiry>;
  listMine(senderId: string): Promise<Enquiry[]>;
  listForOwner(ownerId: string): Promise<Enquiry[]>;
  findForStatus(id: string): Promise<{ id: string; property: { ownerId: string } } | null>;
  updateStatus(id: string, status: EnquiryStatus): Promise<Enquiry>;
}
function principal(c: RouteContext): Principal {
  const user = c.get('applicationUser');
  if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
  return user;
}
function enabled(c: RouteContext) {
  if (c.env.PROPERTY_MARKETPLACE_ENABLED !== 'true') {
    throw new ApiError('bad_request', 'Property sales and lease enquiries are not enabled yet.');
  }
}
function objectBody(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError('bad_request', 'A valid request body is required.');
  return body as Record<string, unknown>;
}
async function jsonBody(c: RouteContext) {
  try { return objectBody(await c.req.json()); }
  catch (error) { if (error instanceof ApiError) throw error; throw new ApiError('bad_request', 'A valid JSON body is required.'); }
}
export function createPropertyEnquiryHandler(store: PropertyEnquiriesStore) {
  return async (c: RouteContext) => {
    const user = principal(c); enabled(c);
    const body = await jsonBody(c);
    if (Object.keys(body).some(k => !['propertyId', 'message'].includes(k))) throw new ApiError('bad_request', 'Unknown request fields are not allowed.');
    if (typeof body.propertyId !== 'string' || !body.propertyId.trim() || body.propertyId.length > 100) throw new ApiError('bad_request', 'A valid propertyId is required.');
    if (typeof body.message !== 'string' || body.message.length > 2000) throw new ApiError('bad_request', 'Enquiry message must be a string of at most 2000 characters.');
    const message = body.message.trim();
    if (message.length < 5) throw new ApiError('bad_request', 'Enquiry message must contain at least 5 characters.');
    const property = await store.findEnquiryProperty(body.propertyId);
    if (!property || !property.isVerified || !property.isAvailable || property.transactionType === 'RENT') {
      throw new ApiError('not_found', 'Eligible sale, site-sale, or lease listing not found.');
    }
    if (property.ownerId === user.id) throw new ApiError('bad_request', 'You cannot enquire about your own listing.');
    const enquiry = await store.createEnquiry({ propertyId: property.id, senderId: user.id, message });
    return c.json({ success: true, enquiry }, 201);
  };
}
export function createListMyPropertyEnquiriesHandler(store: PropertyEnquiriesStore) {
  return async (c: RouteContext) => {
    const user = principal(c); enabled(c);
    return c.json(await store.listMine(user.id));
  };
}
export function createListOwnerPropertyEnquiriesHandler(store: PropertyEnquiriesStore) {
  return async (c: RouteContext) => {
    const user = principal(c); enabled(c);
    return c.json(await store.listForOwner(user.id));
  };
}
export function createUpdatePropertyEnquiryStatusHandler(store: PropertyEnquiriesStore) {
  return async (c: RouteContext) => {
    const user = principal(c); enabled(c);
    const id = c.req.param('id');
    if (!id || id.length > 128) throw new ApiError('not_found', 'Property enquiry not found.');
    const body = await jsonBody(c);
    if (Object.keys(body).some(k => !['status', 'note'].includes(k))) throw new ApiError('bad_request', 'Unknown request fields are not allowed.');
    if (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 500)) throw new ApiError('bad_request', 'Note must be a string of at most 500 characters.');
    if (!['OPEN', 'CONTACTED', 'CLOSED'].includes(String(body.status))) throw new ApiError('bad_request', 'Invalid enquiry status.');
    const existing = await store.findForStatus(id);
    if (!existing) throw new ApiError('not_found', 'Property enquiry not found.');
    if (user.role !== 'ADMIN' && existing.property.ownerId !== user.id) {
      throw new ApiError('forbidden', 'Only the listing owner or an administrator can update this enquiry.');
    }
    const enquiry = await store.updateStatus(id, body.status as EnquiryStatus);
    return c.json({ success: true, enquiry });
  };
}
