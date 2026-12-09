export interface OwnerSocialConsentD1Statement {
  bind(...values: unknown[]): OwnerSocialConsentD1Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}
export interface OwnerSocialConsentD1Database {
  prepare(sql: string): OwnerSocialConsentD1Statement;
}

export function createOwnerSocialConsentD1Store(db: OwnerSocialConsentD1Database) {
  return {
    findOwnedProperty: async (propertyId: string, ownerId: string) => {
      const property = await db.prepare('SELECT "id" FROM "Property" WHERE "id"=? AND "ownerId"=?')
        .bind(propertyId, ownerId).first<{ id: string }>();
      return Boolean(property);
    },
    upsertConsent: async (input: {
      id: string; propertyId: string; ownerId: string; approved: boolean;
      consentVersion: string; consentedAt: string | null; revokedAt: string | null; now: string;
    }) => {
      await db.prepare(`INSERT INTO "SocialMarketingConsent" ("id","propertyId","ownerId","approved","consentVersion","consentedAt","revokedAt","createdAt","updatedAt")
        VALUES (?,?,?,?,?,?,?,?,?)
        ON CONFLICT("propertyId") DO UPDATE SET
          "ownerId"=excluded."ownerId",
          "approved"=excluded."approved",
          "consentVersion"=excluded."consentVersion",
          "consentedAt"=CASE WHEN excluded."approved"=1 THEN excluded."consentedAt" ELSE "SocialMarketingConsent"."consentedAt" END,
          "revokedAt"=CASE WHEN excluded."approved"=1 THEN NULL ELSE excluded."revokedAt" END,
          "updatedAt"=excluded."updatedAt"
        WHERE "SocialMarketingConsent"."ownerId"=excluded."ownerId"`)
        .bind(input.id, input.propertyId, input.ownerId, input.approved ? 1 : 0, input.consentVersion,
          input.consentedAt, input.revokedAt, input.now, input.now).run();
    },
    findConsent: (propertyId: string, ownerId: string) =>
      db.prepare('SELECT "id","propertyId","ownerId","approved","consentVersion","consentedAt","revokedAt","preparedCaption","preparedTitle","preparedAt","createdAt","updatedAt" FROM "SocialMarketingConsent" WHERE "propertyId"=? AND "ownerId"=?')
        .bind(propertyId, ownerId).first<Record<string, unknown>>(),
  };
}
