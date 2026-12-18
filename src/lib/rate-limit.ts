interface Bucket {
  timestamps: number[];
}

const globalRateLimiter = globalThis as unknown as {
  korpuyRateLimitBuckets?: Map<string, Bucket>;
};

function getBuckets(): Map<string, Bucket> {
  if (!globalRateLimiter.korpuyRateLimitBuckets) {
    globalRateLimiter.korpuyRateLimitBuckets = new Map<string, Bucket>();
  }
  return globalRateLimiter.korpuyRateLimitBuckets;
}

export function extractClientKey(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get('x-real-ip')?.trim();
  return realIp || 'local-client';
}

/**
 * Simple sliding-window in-memory rate limiter for write routes.
 */
export function checkWriteRateLimit(params: {
  key: string;
  maxRequests?: number;
  windowMs?: number;
}): { allowed: boolean; retryAfterSeconds: number } {
  const maxRequests = params.maxRequests ?? 20;
  const windowMs = params.windowMs ?? 60_000;
  const now = Date.now();
  const cutoff = now - windowMs;

  const buckets = getBuckets();
  const bucket = buckets.get(params.key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(params.key, bucket);
    return { allowed: false, retryAfterSeconds };
  }

  bucket.timestamps.push(now);
  buckets.set(params.key, bucket);

  if (buckets.size > 500) {
    for (const [k, b] of buckets) {
      if (b.timestamps.every((t) => t <= cutoff)) {
        buckets.delete(k);
      }
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}
