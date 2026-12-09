import {
  getOwnerSocialConsent,
  grantOrRevokeOwnerSocialConsent,
  type OwnerSocialConsentStore,
} from './owner-social-consent-route';

export async function runOwnerSocialConsentRouteSyntheticTests(): Promise<Record<string, boolean>> {
  let propertyOwner = 'owner-a';
  let saved: Record<string, unknown> | null = null;
  let lastWrite: Record<string, unknown> | null = null;
  const store: OwnerSocialConsentStore = {
    findOwnedProperty: async (_propertyId, ownerId) => ownerId === propertyOwner,
    upsertConsent: async (input) => {
      lastWrite = input;
      saved = {
        id: input.id, propertyId: input.propertyId, ownerId: input.ownerId,
        approved: input.approved ? 1 : 0, consentVersion: input.consentVersion,
        consentedAt: input.consentedAt, revokedAt: input.revokedAt,
        preparedCaption: null, preparedTitle: null, preparedAt: null,\n        preparedVideoUrl: 'https://private.invalid/reel.mp4', objectKey: 'private/internal/object-key',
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
    grantStoresConsentTimestamp: (lastWrite as Record<string, unknown> | null)?.consentedAt === fixedNow,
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
    privatePreparedVideoUrlNeverReturned: !JSON.stringify(grant.body).includes('preparedVideoUrl'),\n    privateObjectKeyNeverReturned: !JSON.stringify(get.body).includes('private/internal/object-key'),
  };
}
