import crypto from 'node:crypto';

const buckets = globalThis.__aioRateLimitBuckets || new Map();
if (!globalThis.__aioRateLimitBuckets) globalThis.__aioRateLimitBuckets = buckets;

function clientKey(request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
  return ip.slice(0, 128);
}

function subjectKey(request, subject) {
  return String(subject || clientKey(request)).slice(0, 160);
}

export function enforceRateLimit(request, { namespace, limit, windowMs, subject }) {
  const now = Date.now();
  const resolvedSubject = subjectKey(request, subject);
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
    'x-ratelimit-reset': String(Math.ceil(bucket.resetAt / 1000)),
    'x-aio-rate-limit-mode': 'process-local'
  };

  if (bucket.count > limit) {
    return { allowed: false, headers: { ...headers, 'retry-after': String(retryAfterSeconds) } };
  }
  return { allowed: true, headers };
}

export async function enforceSharedRateLimit(request, { namespace, limit, windowMs, subject }) {
  const endpoint = process.env.AIO_SHARED_RATE_LIMIT_URL || '';
  const token = process.env.AIO_SHARED_RATE_LIMIT_TOKEN || '';
  const requireShared = process.env.AIO_REQUIRE_SHARED_RATE_LIMIT === '1';

  if (!endpoint || !token) {
    if (requireShared) {
      return {
        allowed: false,
        infrastructure_error: true,
        status: 503,
        headers: { 'cache-control': 'no-store', 'x-aio-rate-limit-mode': 'shared-required-unavailable' }
      };
    }
    return enforceRateLimit(request, { namespace, limit, windowMs, subject });
  }

  const resolvedSubject = subjectKey(request, subject);
  const subjectHash = crypto.createHash('sha256').update(resolvedSubject).digest('hex');
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json'
      },
      body: JSON.stringify({
        namespace,
        subject_hash: subjectHash,
        limit,
        window_seconds: Math.max(1, Math.ceil(windowMs / 1000))
      }),
      cache: 'no-store'
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || typeof body.allowed !== 'boolean') {
      return {
        allowed: false,
        infrastructure_error: true,
        status: 503,
        headers: { 'cache-control': 'no-store', 'x-aio-rate-limit-mode': 'shared-fail-closed' }
      };
    }
    const headers = {
      'x-ratelimit-limit': String(limit),
      'x-ratelimit-remaining': String(Math.max(0, Number(body.remaining ?? 0))),
      'x-ratelimit-reset': String(body.reset_epoch_seconds || ''),
      'x-aio-rate-limit-mode': 'shared-server-to-server'
    };
    if (!body.allowed) headers['retry-after'] = String(Math.max(1, Number(body.retry_after_seconds || 1)));
    return { allowed: body.allowed, headers };
  } catch {
    return {
      allowed: false,
      infrastructure_error: true,
      status: 503,
      headers: { 'cache-control': 'no-store', 'x-aio-rate-limit-mode': 'shared-fail-closed' }
    };
  }
}

export function rateLimitResponse(result) {
  if (result.infrastructure_error) {
    return Response.json(
      { status: 'RATE_LIMIT_BACKEND_UNAVAILABLE', fail_closed: true },
      { status: result.status || 503, headers: { 'cache-control': 'no-store', ...result.headers } }
    );
  }
  return Response.json(
    { status: 'RATE_LIMITED', fail_closed: true },
    { status: 429, headers: { 'cache-control': 'no-store', ...result.headers } }
  );
}
