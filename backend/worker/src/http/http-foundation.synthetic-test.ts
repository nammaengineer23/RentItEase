import { Hono } from 'hono';
import { apiErrorHandler, ApiError } from './api-error';
import { parseValidatedJson } from './json-validation';

interface CreateNoteInput { title: string }

const validateCreateNote = (value: unknown) => {
  if (
    typeof value === 'object' && value !== null &&
    'title' in value && typeof value.title === 'string' &&
    value.title.trim().length > 0
  ) {
    return { success: true as const, data: { title: value.title.trim() } };
  }
  return {
    success: false as const,
    issues: [{ path: 'title', message: 'Title is required' }],
  };
};

export async function runHttpFoundationSyntheticTests(): Promise<Record<string, boolean>> {
  const app = new Hono();
  app.onError(apiErrorHandler);
  app.post('/validate', async (context) => {
    const input = await parseValidatedJson<CreateNoteInput>(context.req.raw, validateCreateNote);
    return context.json({ title: input.title });
  });
  app.get('/known-error', () => { throw new ApiError('not_found', 'Resource not found'); });
  app.get('/unknown-error', () => { throw new Error('database password leaked if exposed'); });

  const malformed = await app.request('/validate', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{',
  });
  const invalid = await app.request('/validate', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"title":"  "}',
  });
  const valid = await app.request('/validate', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"title":"  viewing  "}',
  });
  const known = await app.request('/known-error');
  const unknown = await app.request('/unknown-error');
  const malformedBody = await malformed.json() as { error?: { code?: string } };
  const invalidBody = await invalid.json() as { error?: { code?: string; details?: unknown } };
  const validBody = await valid.json() as { title?: string };
  const knownBody = await known.json() as { error?: { code?: string; message?: string } };
  const unknownBody = await unknown.json() as { error?: { code?: string; message?: string } };

  return {
    malformedJsonIs400: malformed.status === 400 && malformedBody.error?.code === 'bad_request',
    invalidInputIs422: invalid.status === 422 && invalidBody.error?.code === 'unprocessable_entity',
    validationDetailsReturned: Array.isArray(invalidBody.error?.details),
    validInputIsNormalized: valid.status === 200 && validBody.title === 'viewing',
    knownErrorsKeepStatus: known.status === 404 && knownBody.error?.code === 'not_found',
    unknownErrorsAreSanitized: unknown.status === 500
      && unknownBody.error?.code === 'internal_error'
      && unknownBody.error?.message === 'An unexpected error occurred',
  };
}
