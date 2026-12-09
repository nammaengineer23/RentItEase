import { createOwnerSocialConsentD1Store, type OwnerSocialConsentD1Database } from './owner-social-consent.d1-store';

/** Exercises the same D1 adapter used by the live owner-consent endpoints with isolated fixtures. */
export async function runOwnerSocialConsentD1IntegrationTests(db: OwnerSocialConsentD1Database): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const ownerId = crypto.randomUUID();
  const otherOwnerId = crypto.randomUUID();
  const propertyId = `consent-property-${suffix}`;
  const now = '2026-12-09T12:00:00.000Z';
  const grantAt = '2026-12-09T12:01:00.000Z';
  const revokeAt = '2026-12-09T12:02:00.000Z';
  const regrantAt = '2026-12-09T12:03:00.000Z';
  const store = createOwnerSocialConsentD1Store(db);
  const checks: Record<string, boolean> = {};
  try {
    for (const [id, label] of [[ownerId, 'Consent owner fixture'], [otherOwnerId, 'Other consent owner fixture']] as const) {
      const inserted = await db.prepare('INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)')
        .bind(id, label, `${id}@example.invalid`, now, 'synthetic-only').run();
      if (!inserted.success || inserted.meta.changes !== 1) throw new Error('Could not create synthetic consent User fixture');
    }
    await db.prepare(`INSERT INTO "Property" ("id","title","description","pricePaise","transactionType","address","city","state","country","pincode","bedrooms","bathrooms","area","propertyType","furnishing","securityDepositPaise","ownerId","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(propertyId, 'Consent D1 fixture', 'Synthetic validation only', 150000, 'RENT', 'Test Road', 'Bengaluru', 'Karnataka', 'India', '560001', 1, 1, 50, 'HOUSE', 'UNFURNISHED', 0, ownerId, now).run();

    checks.ownerPropertyFoundByExactOwner = await store.findOwnedProperty(propertyId, ownerId);
    checks.otherOwnerCannotClaimProperty = !(await store.findOwnedProperty(propertyId, otherOwnerId));

    const consentId = `consent-${suffix}`;
    await store.upsertConsent({ id: consentId, propertyId, ownerId, approved: true, consentVersion: '1.0', consentedAt: grantAt, revokedAt: null, now: grantAt });
    let row = await store.findConsent(propertyId, ownerId) as Record<string, unknown> | null;
    checks.realD1GrantPersistsCurrentVersionAndTimestamp = row?.id === consentId && row?.approved === 1 &&
      row?.consentVersion === '1.0' && row?.consentedAt === grantAt && row?.revokedAt === null;

    await store.upsertConsent({ id: `foreign-${suffix}`, propertyId, ownerId: otherOwnerId, approved: false, consentVersion: '0.9', consentedAt: null, revokedAt: revokeAt, now: revokeAt });
    row = await store.findConsent(propertyId, ownerId) as Record<string, unknown> | null;
    checks.foreignOwnerUpsertCannotTakeOverConsent = row?.ownerId === ownerId && row?.approved === 1 && row?.consentedAt === grantAt;

    await store.upsertConsent({ id: `revoke-${suffix}`, propertyId, ownerId, approved: false, consentVersion: '1.0', consentedAt: null, revokedAt: revokeAt, now: revokeAt });
    row = await store.findConsent(propertyId, ownerId) as Record<string, unknown> | null;
    checks.realD1RevocationPreservesGrantHistory = row?.approved === 0 && row?.consentedAt === grantAt && row?.revokedAt === revokeAt;

    await store.upsertConsent({ id: `regrant-${suffix}`, propertyId, ownerId, approved: true, consentVersion: '1.0', consentedAt: regrantAt, revokedAt: null, now: regrantAt });
    row = await store.findConsent(propertyId, ownerId) as Record<string, unknown> | null;
    checks.realD1RegrantRefreshesTimestamp = row?.approved === 1 && row?.consentedAt === regrantAt && row?.revokedAt === null;

    checks.privatePreparedVideoUrlIsNotSelected = row !== null && !Object.prototype.hasOwnProperty.call(row, 'preparedVideoUrl');
    checks.unknownOwnerCannotReadConsent = await store.findConsent(propertyId, otherOwnerId) === null;

    if (Object.values(checks).some(value => value !== true)) {
      throw new Error(`Owner social consent D1 checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key).join(', ')}`);
    }
    return checks;
  } finally {
    await db.prepare('DELETE FROM "User" WHERE "id" IN (?,?)').bind(ownerId, otherOwnerId).run().catch(() => undefined);
  }
}
