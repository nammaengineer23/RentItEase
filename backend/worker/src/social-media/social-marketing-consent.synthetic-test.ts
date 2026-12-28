import { isActiveSocialMarketingConsent } from './social-marketing-consent';

export function runSocialMarketingConsentSyntheticTests(): Record<string, boolean> {
  const valid = {
    ownerId: 'owner-a', approved: 1, consentVersion: '1.0', revokedAt: null,
  };
  return {
    activeCurrentOwnerConsentAccepted: isActiveSocialMarketingConsent(valid, 'owner-a'),
    missingConsentRejected: !isActiveSocialMarketingConsent(null, 'owner-a'),
    anotherOwnersConsentRejected: !isActiveSocialMarketingConsent(valid, 'owner-b'),
    revokedConsentRejected: !isActiveSocialMarketingConsent({ ...valid, revokedAt: '2026-12-09T00:00:00.000Z' }, 'owner-a'),
    unapprovedConsentRejected: !isActiveSocialMarketingConsent({ ...valid, approved: 0 }, 'owner-a'),
    staleConsentVersionRejected: !isActiveSocialMarketingConsent({ ...valid, consentVersion: '0.9' }, 'owner-a'),
    explicitBooleanApprovalAccepted: isActiveSocialMarketingConsent({ ...valid, approved: true }, 'owner-a'),
  };
}
