export interface OwnerSocialConsentPrincipal {
  id: string;
  role: string;
}

export interface OwnerSocialConsentStore {
  findOwnedProperty(propertyId: string, ownerId: string): Promise<boolean>;
  upsertConsent(input: {
    id: string;
    propertyId: string;
    ownerId: string;
    approved: boolean;
    consentVersion: string;
    consentedAt: string | null;
    revokedAt: string | null;
    now: string;
  }): Promise<void>;
  findConsent(propertyId: string, ownerId: string): Promise<Record<string, unknown> | null>;
}

export interface OwnerSocialConsentResult {
  status: number;
  body: Record<string, unknown>;
}

const invalid = (message = 'Provide propertyId, approved, and an optional consentVersion.'): OwnerSocialConsentResult =>
  ({ status: 400, body: { status: 'invalid_request', message } });

function toPublicConsent(consent: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!consent) return null;
  const allowed = [
    'id', 'propertyId', 'ownerId', 'approved', 'consentVersion', 'consentedAt',
    'revokedAt', 'preparedCaption', 'preparedTitle', 'preparedAt', 'createdAt', 'updatedAt',
  ];
  return Object.fromEntries(allowed.filter((key) => key in consent).map((key) => [key, consent[key]]));
}

export async function grantOrRevokeOwnerSocialConsent(
  principal: OwnerSocialConsentPrincipal,
  input: unknown,
  store: OwnerSocialConsentStore,
  now = new Date().toISOString(),
): Promise<OwnerSocialConsentResult> {
  if (principal.role !== 'OWNER') {
    return { status: 403, body: { status: 'forbidden', message: 'Owner role is required.' } };
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid();
  const body = input as Record<string, unknown>;
  if (typeof body.propertyId !== 'string' || !body.propertyId.trim() ||
      typeof body.approved !== 'boolean' ||
      (body.consentVersion !== undefined &&
        (typeof body.consentVersion !== 'string' || !body.consentVersion.trim() || body.consentVersion.length > 32)) ||
      Object.keys(body).some((key) => !['propertyId', 'approved', 'consentVersion'].includes(key))) {
    return invalid();
  }
  const propertyId = body.propertyId.trim();
  const consentVersion = typeof body.consentVersion === 'string' ? body.consentVersion.trim() : '1.0';
  if (body.approved && consentVersion !== '1.0') {
    return invalid('The current owner consent version is 1.0.');
  }
  if (!await store.findOwnedProperty(propertyId, principal.id)) {
    return { status: 404, body: { status: 'not_found', message: 'Property not found or does not belong to the authenticated owner.' } };
  }
  await store.upsertConsent({
    id: crypto.randomUUID(),
    propertyId,
    ownerId: principal.id,
    approved: body.approved,
    consentVersion,
    consentedAt: body.approved ? now : null,
    revokedAt: body.approved ? null : now,
    now,
  });
  const saved = await store.findConsent(propertyId, principal.id);
  if (!saved) return { status: 409, body: { status: 'conflict', message: 'Consent could not be saved for this owner.' } };
  return { status: 200, body: { status: 'ok', consent: toPublicConsent(saved) } };
}

export async function getOwnerSocialConsent(
  principal: OwnerSocialConsentPrincipal,
  propertyId: string,
  store: OwnerSocialConsentStore,
): Promise<OwnerSocialConsentResult> {
  if (principal.role !== 'OWNER') {
    return { status: 403, body: { status: 'forbidden', message: 'Owner role is required.' } };
  }
  const normalizedId = propertyId.trim();
  if (!normalizedId || !await store.findOwnedProperty(normalizedId, principal.id)) {
    return { status: 404, body: { status: 'not_found', message: 'Property not found or does not belong to the authenticated owner.' } };
  }
  const consent = await store.findConsent(normalizedId, principal.id);
  return { status: 200, body: { status: 'ok', consent: toPublicConsent(consent) } };
}
