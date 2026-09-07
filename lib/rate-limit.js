const buckets = globalThis.__aioRateLimitBuckets || new Map();
if (!globalThis.__aioRateLimitBuckets) globalThis.__aioRateLimitBuckets = buckets;

function clientKey(request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
  return ip.slice(0, 128);
}

export function enforceRateLimit(request, { namespace, limit, windowMs, subject }) {
  const now = Date.now();
  const resolvedSubject = String(subject || clientKey(request)).slice(0, 160);
  const key = `${namespace}:${resolvedSubject}`;
  const current = buckets.get(key);
  const bucket = !current || current.resetAt <= now
    ? { count: 0, resetAt: now + windowMs }
    : current;

  bucket.count += 1;
  buckets.set(key, bucket);

  if (buckets.size > 5000) {
    for (const [k, value] of buckets) {
      if (value.resetAt <= now) buckets.delete(k);
    }
  }

  const remaining = Math.max(0, limit - bucket.count);
  const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  const headers = {
    'x-ratelimit-limit': String(limit),
    'x-ratelimit-remaining': String(remaining),
    'x-ratelimit-reset': String(Math.ceil(bucket.resetAt / 1000))
  };

  if (bucket.count > limit) {
    return {
      allowed: false,
      headers: { ...headers, 'retry-after': String(retryAfterSeconds) }
    };
  }

  return { allowed: true, headers };
}

export function rateLimitResponse(result) {
  return Response.json(
    { status: 'RATE_LIMITED', fail_closed: true },
    { status: 429, headers: { 'cache-control': 'no-store', ...result.headers } }
  );
}
