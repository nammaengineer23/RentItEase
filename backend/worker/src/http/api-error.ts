import type { Context, ErrorHandler } from 'hono';

export type ApiErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'unprocessable_entity'
  | 'rate_limited'
  | 'internal_error';

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  unprocessable_entity: 422,
  rate_limited: 429,
  internal_error: 500,
};

export class ApiError extends Error {
  readonly status: number;
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = STATUS_BY_CODE[code];
  }
}

export function apiErrorResponse(
  context: Context,
  error: unknown,
): Response {
  const known = error instanceof ApiError ? error : null;
  const status = known?.status ?? 500;
  const code = known?.code ?? 'internal_error';
  const message = known?.message ?? 'An unexpected error occurred';
  const requestId = context.get('requestId') as string | undefined;
  return context.json({
    status: 'error',
    error: { code, message, ...(known?.details === undefined ? {} : { details: known.details }) },
    ...(requestId ? { requestId } : {}),
  }, status as 400);
}

export const apiErrorHandler: ErrorHandler = (error, context) => {
  // Do not leak unexpected exception messages, SQL details, or secrets.
  return apiErrorResponse(context, error);
};
