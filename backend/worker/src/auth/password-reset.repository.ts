/**
 * Persistence boundary for the Worker password-reset use case.
 *
 * This is an application port only. It deliberately contains no Prisma or
 * Cloudflare types so the use case can be tested independently of D1.
 *
 * Implementations must persist only SHA-256 token digests, never raw tokens.
 */
export interface PasswordResetRecipient {
  id: string;
  email: string;
  fullName: string;
  canResetPassword: boolean;
}

export interface ReplacePasswordResetTokenInput {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

/**
 * A reset token is consumed at most once. A losing concurrent request must
 * return invalid_or_expired and must not update the password or revoke sessions.
 */
export type ConsumePasswordResetResult =
  | { status: 'consumed' }
  | { status: 'invalid_or_expired' };

export interface ConsumePasswordResetInput {
  tokenHash: string;
  newPasswordHash: string;
  now: Date;
}

export interface PasswordResetRepository {
  /**
   * The caller supplies an already trim/lowercase-normalized email.
   * Unknown users are represented by null; callers must preserve the generic
   * public response for unknown and passwordless accounts.
   */
  findRecipientByNormalizedEmail(
    normalizedEmail: string,
  ): Promise<PasswordResetRecipient | null>;

  /**
   * Replace all existing reset tokens for this user with one digest.
   * D1 implementations must use one atomic batch for delete + insert so an
   * insertion failure preserves the previously valid token.
   */
  replaceResetToken(input: ReplacePasswordResetTokenInput): Promise<void>;

  /**
   * Preflight lookup only; consumeResetAndRevokeSessions is authoritative and
   * must re-check token existence and strict expiry within its atomic write.
   */
  findValidResetToken(
    tokenHash: string,
    now: Date,
  ): Promise<{ id: string; userId: string; expiresAt: Date } | null>;

  /**
   * Atomically update the password, revoke all refresh sessions, and consume
   * the matching unexpired token. Implementations must not blindly retry after
   * an ambiguous transport failure.
   */
  consumeResetAndRevokeSessions(
    input: ConsumePasswordResetInput,
  ): Promise<ConsumePasswordResetResult>;
}
