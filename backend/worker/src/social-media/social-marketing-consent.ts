export interface SocialMarketingConsentRecord {
  ownerId: string;
  approved: boolean | number;
  consentVersion: string;
  revokedAt: string | Date | null;
}

/** A consent is usable only for its canonical owner, current version, and active grant. */
export function isActiveSocialMarketingConsent(
  consent: SocialMarketingConsentRecord | null | undefined,
  propertyOwnerId: string,
  requiredVersion = '1.0',
): boolean {
  return Boolean(
    consent &&
    consent.ownerId === propertyOwnerId &&
    (consent.approved === true || consent.approved === 1) &&
    consent.consentVersion === requiredVersion &&
    consent.revokedAt == null,
  );
}
