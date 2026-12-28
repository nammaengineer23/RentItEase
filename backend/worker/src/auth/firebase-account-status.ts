export interface FirebaseAccountStatus {
  uid: string;
  disabled: boolean;
  validSince: number;
}

export interface FirebaseAccountStatusOptions {
  apiKey: string;
  fetcher?: typeof fetch;
}

export class FirebaseAccountStatusUnavailableError extends Error {
  constructor(message = 'Firebase account status is unavailable') {
    super(message);
    this.name = 'FirebaseAccountStatusUnavailableError';
  }
}

/**
 * Performs Firebase's authoritative per-request account lookup.
 * A successful lookup is not cached: disabled/revoked state must remain fresh.
 */
export async function checkFirebaseAccountStatus(
  idToken: string,
  expectedUid: string,
  authTime: number,
  options: FirebaseAccountStatusOptions,
): Promise<boolean> {
  if (
    !options.apiKey ||
    options.apiKey.length > 512 ||
    !expectedUid ||
    !Number.isInteger(authTime) ||
    authTime < 0
  ) {
    throw new FirebaseAccountStatusUnavailableError('Firebase account-status configuration is invalid');
  }

  const fetcher = options.fetcher ?? fetch;
  let response: Response;
  try {
    response = await fetcher(
      'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(options.apiKey),
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
  } catch {
    throw new FirebaseAccountStatusUnavailableError();
  }

  if (response.status === 400) {
    let errorCode = '';
    try {
      const errorBody = await response.json() as { error?: { message?: unknown } };
      errorCode = typeof errorBody?.error?.message === 'string' ? errorBody.error.message : '';
    } catch {
      throw new FirebaseAccountStatusUnavailableError('Firebase account-status error response is malformed');
    }
    if (/^(INVALID_ID_TOKEN|TOKEN_EXPIRED|USER_NOT_FOUND|USER_DISABLED)(:|$)/.test(errorCode)) return false;
    throw new FirebaseAccountStatusUnavailableError('Firebase account-status request was rejected');
  }
  if (!response.ok) throw new FirebaseAccountStatusUnavailableError();

  const contentLength = Number(response.headers.get('content-length') ?? 0);
  if (contentLength > 64 * 1024) throw new FirebaseAccountStatusUnavailableError();

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new FirebaseAccountStatusUnavailableError('Firebase account-status response is malformed');
  }

  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('users' in payload) ||
    !Array.isArray(payload.users) ||
    payload.users.length !== 1
  ) {
    throw new FirebaseAccountStatusUnavailableError('Firebase account-status response is malformed');
  }

  const user: unknown = payload.users[0];
  if (
    typeof user !== 'object' ||
    user === null ||
    !('localId' in user) ||
    !('disabled' in user) ||
    !('validSince' in user) ||
    typeof user.localId !== 'string' ||
    typeof user.disabled !== 'boolean' ||
    typeof user.validSince !== 'string' ||
    !/^\d{1,16}$/.test(user.validSince)
  ) {
    throw new FirebaseAccountStatusUnavailableError('Firebase account-status response is malformed');
  }

  if (user.localId !== expectedUid) return false;

  const validSince = Number(user.validSince);
  if (!Number.isSafeInteger(validSince) || validSince < 0) {
    throw new FirebaseAccountStatusUnavailableError('Firebase revocation timestamp is malformed');
  }

  return user.disabled === false && authTime >= validSince;
}
