import { NextResponse } from 'next/server';
import { z } from 'zod';

import { FystackApiError } from './fystack';
import { KorpuyAppError } from './korpuy-service';
import { checkWriteRateLimit, extractClientKey } from './rate-limit';

export function enforceRateLimit(request: Request, routeKey: string, maxRequests = 25): NextResponse | null {
  const ip = extractClientKey(request.headers);
  const res = checkWriteRateLimit({
    key: `${routeKey}:${ip}`,
    maxRequests,
    windowMs: 60_000,
  });
  if (!res.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment and try again.' },
      { status: 429, headers: { 'Retry-After': String(res.retryAfterSeconds) } },
    );
  }
  return null;
}

export async function parseJsonBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 }),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        },
        { status: 400 },
      ),
    };
  }
  return { ok: true, data: parsed.data };
}

export function handleRouteError(err: unknown): NextResponse {
  if (err instanceof KorpuyAppError) {
    return NextResponse.json(
      { error: err.message, ...(err.details ? err.details : {}) },
      { status: err.statusCode },
    );
  }
  if (err instanceof FystackApiError) {
    return NextResponse.json(
      { error: `Fystack error (${err.statusCode}): ${err.message}` },
      { status: err.statusCode >= 500 ? 502 : err.statusCode },
    );
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  return NextResponse.json({ error: message }, { status: 500 });
}
