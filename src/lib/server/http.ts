import { z } from 'zod';
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function fail(status: number, code: string, message: string): never {
  throw new HttpError(status, code, message);
}
/** Next may rewrite request.url to an internal hostname behind its listener. */
export function requestOrigin(request: Request): string {
  const configured = process.env.MEMOJIX_ORIGIN;
  if (configured) {
    const canonical = new URL(configured);
    if (
      !['http:', 'https:'].includes(canonical.protocol) ||
      canonical.username ||
      canonical.password ||
      canonical.pathname !== '/' ||
      canonical.search ||
      canonical.hash
    )
      throw new Error('MEMOJIX_ORIGIN must be an HTTP or HTTPS origin.');
    return canonical.origin;
  }
  const internal = new URL(request.url);
  const forwardedProtocol = request.headers.get('x-forwarded-proto');
  if (forwardedProtocol && !['http', 'https'].includes(forwardedProtocol)) {
    fail(
      400,
      'invalid_origin',
      'The forwarded protocol must be http or https.',
    );
  }
  const protocol = forwardedProtocol
    ? `${forwardedProtocol}:`
    : internal.protocol;
  const host = request.headers.get('host') || internal.host;
  let external: URL;
  try {
    external = new URL(`${protocol}//${host}`);
  } catch {
    fail(400, 'invalid_origin', 'The request host is invalid.');
  }
  if (
    !['http:', 'https:'].includes(external.protocol) ||
    external.username ||
    external.password ||
    external.pathname !== '/' ||
    external.search ||
    external.hash
  )
    fail(400, 'invalid_origin', 'The request host is invalid.');
  return external.origin;
}
export function json(
  data: unknown,
  status = 200,
  extra?: HeadersInit,
): Response {
  return Response.json(
    { data },
    { status, headers: { 'Cache-Control': 'no-store', ...extra } },
  );
}
export async function body<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<T> {
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    fail(
      415,
      'unsupported_media_type',
      'Send an application/json request body.',
    );
  if (Number(request.headers.get('content-length')) > 16_384)
    fail(413, 'body_too_large', 'Request body exceeds 16 KiB.');
  const reader = request.body?.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  if (reader) {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 16_384) {
        await reader.cancel();
        fail(413, 'body_too_large', 'Request body exceeds 16 KiB.');
      }
      chunks.push(next.value);
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    fail(400, 'invalid_json', 'The request body must be valid JSON.');
  }
  const result = schema.safeParse(parsed);
  if (!result.success)
    fail(
      400,
      'validation_error',
      result.error.issues
        .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
        .join('; '),
    );
  return result.data;
}
export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError)
    return Response.json(
      { error: { code: error.code, message: error.message } },
      {
        status: error.status,
        headers: {
          'Cache-Control': 'no-store',
          ...(error.status === 429 ? { 'Retry-After': '60' } : {}),
        },
      },
    );
  return Response.json(
    {
      error: {
        code: 'internal_error',
        message: 'The server could not complete the request.',
      },
    },
    { status: 500, headers: { 'Cache-Control': 'no-store' } },
  );
}
