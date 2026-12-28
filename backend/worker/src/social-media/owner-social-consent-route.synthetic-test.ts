import { Hono } from 'hono';
import { createApplicationJwtMiddleware, type ApplicationJwtVariables } from '../auth/application-jwt-middleware';
import { signApplicationJwtTestToken } from '../auth/application-jwt-middleware.synthetic-test';
import {
  getOwnerSocialConsent,
  grantOrRevokeOwnerSocialConsent,
  type OwnerSocialConsentStore,
} from './owner-social-consent-route';

export async function runOwnerSocialConsentRouteSyntheticTests(): Promise<Record<string, boolean>> {
  let propertyOwner = 'owner-a';
  let saved: Record<string, unknown> | null = null;
  let lastWrite: Record<string, unknown> | null = null;
  let grantWrite: Record<string, unknown> | null = null;
  const store: OwnerSocialConsentStore = {
    findOwnedProperty: async (_propertyId, ownerId) => ownerId === propertyOwner,
    upsertConsent: async (input) => {
      lastWrite = input;
      saved = {
        id: input.id, propertyId: input.propertyId, ownerId: input.ownerId,
        approved: input.approved ? 1 : 0, consentVersion: input.consentVersion,
        consentedAt: input.approved ? input.consentedAt : saved?.consentedAt ?? null, revokedAt: input.revokedAt,
        preparedCaption: null, preparedTitle: null, preparedAt: null,
        preparedVideoUrl: 'https://private.invalid/reel.mp4', objectKey: 'private/internal/object-key',
        createdAt: input.now, updatedAt: input.now,
      };
    },
    findConsent: async () => saved,
  };
  const owner = { id: 'owner-a', role: 'OWNER' };
  const fixedNow = '2026-12-09T12:00:00.000Z';

  const grant = await grantOrRevokeOwnerSocialConsent(owner,
    { propertyId: 'property-a', approved: true }, store, fixedNow);
  const grantSaved = saved;
  grantWrite = lastWrite;
  const wrongOwner = await grantOrRevokeOwnerSocialConsent(
    { id: 'owner-b', role: 'OWNER' }, { propertyId: 'property-a', approved: true }, store, fixedNow);
  const invalidExtra = await grantOrRevokeOwnerSocialConsent(owner,
    { propertyId: 'property-a', approved: true, preparedVideoUrl: 'https://example.invalid/private.mp4' }, store, fixedNow);
  const invalidType = await grantOrRevokeOwnerSocialConsent(owner,
    { propertyId: 'property-a', approved: 'true' }, store, fixedNow);
  const staleGrant = await grantOrRevokeOwnerSocialConsent(owner,
    { propertyId: 'property-a', approved: true, consentVersion: '0.9' }, store, fixedNow);
  const wrongRole = await grantOrRevokeOwnerSocialConsent(
    { id: 'admin-a', role: 'ADMIN' }, { propertyId: 'property-a', approved: true }, store, fixedNow);
  const revoke = await grantOrRevokeOwnerSocialConsent(owner,
    { propertyId: 'property-a', approved: false }, store, '2026-12-09T12:01:00.000Z');
  const revokeSaved = saved;
  const get = await getOwnerSocialConsent(owner, 'property-a', store);
  const wrongOwnerGet = await getOwnerSocialConsent({ id: 'owner-b', role: 'OWNER' }, 'property-a', store);
  const wrongRoleGet = await getOwnerSocialConsent({ id: 'admin-a', role: 'ADMIN' }, 'property-a', store);

  return {
    ownerCanGrantCurrentConsent: grant.status === 200 && (grantSaved as Record<string, unknown> | null)?.approved === 1,
    grantStoresConsentTimestamp: (grantWrite as Record<string, unknown> | null)?.consentedAt === fixedNow,
    wrongOwnerCannotGrant: wrongOwner.status === 404,
    unknownFieldsRejected: invalidExtra.status === 400,
    malformedApprovalRejected: invalidType.status === 400,
    staleVersionGrantRejected: staleGrant.status === 400,
    nonOwnerCannotGrant: wrongRole.status === 403,
    ownerCanRevokeConsent: revoke.status === 200 && (revokeSaved as Record<string, unknown> | null)?.approved === 0,
    revokePreservesGrantTimestamp: (revokeSaved as Record<string, unknown> | null)?.consentedAt === fixedNow,
    revokeRecordsRevocationTimestamp: (revokeSaved as Record<string, unknown> | null)?.revokedAt === '2026-12-09T12:01:00.000Z',
    ownerCanReadOwnConsent: get.status === 200 && (get.body.consent as Record<string, unknown> | null)?.propertyId === 'property-a',
    wrongOwnerCannotReadConsent: wrongOwnerGet.status === 404,
    nonOwnerCannotReadConsent: wrongRoleGet.status === 403,
    privatePreparedVideoUrlNeverReturned: !JSON.stringify(grant.body).includes('preparedVideoUrl'),
    privateObjectKeyNeverReturned: !JSON.stringify(get.body).includes('private/internal/object-key'),
  };
}


/** Exercises the actual Hono/JWT boundary used by the owner consent endpoints. */
export async function runOwnerSocialConsentHttpBoundaryTests(): Promise<Record<string, boolean>> {
  const secret = 'owner-social-consent-http-test-secret-32-bytes';
  const now = Math.floor(Date.now() / 1000);
  const principals: Record<string, { id: string; role: string }> = {
    'owner-http': { id: 'owner-http', role: 'OWNER' },
    'user-http': { id: 'user-http', role: 'USER' },
  };
  const app = new Hono<{
    Bindings: { JWT_ACCESS_SECRET?: string };
    Variables: ApplicationJwtVariables;
  }>();
  app.use('/social-media/owner/consent*', createApplicationJwtMiddleware({
    resolveUser: async (id) => principals[id] ?? null,
  }));
  let saved: Record<string, unknown> | null = null;
  const store: OwnerSocialConsentStore = {
    findOwnedProperty: async (propertyId, ownerId) => propertyId === 'owned-property' && ownerId === 'owner-http',
    upsertConsent: async (input) => {
      saved = { id: input.id, propertyId: input.propertyId, ownerId: input.ownerId,
        approved: input.approved ? 1 : 0, consentVersion: input.consentVersion,
        consentedAt: input.consentedAt, revokedAt: input.revokedAt };
    },
    findConsent: async () => saved,
  };
  app.post('/social-media/owner/consent', async (c) => {
    const principal = c.get('applicationUser');
    let body: unknown;
    try { body = await c.req.json(); } catch { return c.json({ status: 'invalid_request' }, 400); }
    const result = await grantOrRevokeOwnerSocialConsent(principal, body, store);
    return c.json(result.body, result.status as 200);
  });
  app.get('/social-media/owner/consent/:propertyId', async (c) => {
    const result = await getOwnerSocialConsent(c.get('applicationUser'), c.req.param('propertyId'), store);
    return c.json(result.body, result.status as 200);
  });
  const token = async (sub: string) => signApplicationJwtTestToken({
    sub, email: sub + '@example.invalid', role: 'ADMIN', iat: now - 5, exp: now + 300,
  }, secret);
  const ownerToken = await token('owner-http');
  const userToken = await token('user-http');
  const anonymous = await app.request('/social-media/owner/consent', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ propertyId: 'owned-property', approved: true }),
  }, { JWT_ACCESS_SECRET: secret });
  const nonOwner = await app.request('/social-media/owner/consent', {
    method: 'POST', headers: { Authorization: 'Bearer ' + userToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ propertyId: 'owned-property', approved: true }),
  }, { JWT_ACCESS_SECRET: secret });
  const wrongProperty = await app.request('/social-media/owner/consent', {
    method: 'POST', headers: { Authorization: 'Bearer ' + ownerToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ propertyId: 'someone-elses-property', approved: true }),
  }, { JWT_ACCESS_SECRET: secret });
  const grant = await app.request('/social-media/owner/consent', {
    method: 'POST', headers: { Authorization: 'Bearer ' + ownerToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ propertyId: 'owned-property', approved: true }),
  }, { JWT_ACCESS_SECRET: secret });
  const read = await app.request('/social-media/owner/consent/owned-property', {
    headers: { Authorization: 'Bearer ' + ownerToken },
  }, { JWT_ACCESS_SECRET: secret });
  return {
    anonymousRequestRejected: anonymous.status === 401,
    nonOwnerRoleRejectedAtHttpBoundary: nonOwner.status === 403,
    unrelatedPropertyRejectedAtHttpBoundary: wrongProperty.status === 404,
    ownerGrantAcceptedAtHttpBoundary: grant.status === 200,
    ownerReadAcceptedAtHttpBoundary: read.status === 200,
    tokenRoleIgnoredInFavorOfCanonicalRole: nonOwner.status === 403,
  };
}
