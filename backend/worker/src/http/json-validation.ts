import { ApiError } from './api-error';

export interface ValidationIssue {
  path: string;
  message: string;
}

export type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; issues: ValidationIssue[] };

export type JsonValidator<T> = (value: unknown) => ValidationResult<T>;

/**
 * Parses JSON and validates its shape without trusting caller-provided types.
 * Malformed JSON is 400; well-formed but invalid input is 422.
 */
export async function parseValidatedJson<T>(
  request: Request,
  validate: JsonValidator<T>,
): Promise<T> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    throw new ApiError('bad_request', 'Request body must contain valid JSON');
  }
  const result = validate(value);
  if (!result.success) {
    throw new ApiError('unprocessable_entity', 'Request validation failed', result.issues);
  }
  return result.data;
}
