import { enforceRateLimit, rateLimitResponse } from '../../../../lib/rate-limit.js';

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AUTH_BASE = process.env.NEON_AUTH_BASE_URL || "https://ep-odd-queen-ac6cph0i.neonauth.sa-east-1.aws.neon.tech/aio_prop_auth_preview/auth";
const AUTH_ORIGIN = new URL(AUTH_BASE).origin;

function passthroughHeaders(request) {
  const headers = new Headers();
  for (const name of ["content-type", "accept", "cookie", "authorization", "user-agent"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

function validateBrowserOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return { ok: true, origin: null };

  let requestOrigin;
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    return { ok: false, reason: "INVALID_REQUEST_URL" };
  }

  if (origin !== requestOrigin) {
    return { ok: false, reason: "CROSS_ORIGIN_AUTH_REQUEST_BLOCKED" };
  }

  return { ok: true, origin };
}

async function proxy(request, params) {
  const path = Array.isArray(params?.path) ? params.path.join("/") : "";
  const incoming = new URL(request.url);
  const target = `${AUTH_BASE}/${path}${incoming.search}`;
  const method = request.method.toUpperCase();
  const limit = enforceRateLimit(request, {
    namespace: `auth:${method}:${path || 'root'}`,
    limit: ["GET", "HEAD"].includes(method) ? 120 : 30,
    windowMs: 60_000
  });
  if (!limit.allowed) return rateLimitResponse(limit);

  const browserOrigin = validateBrowserOrigin(request);
  if (!browserOrigin.ok) {
    return Response.json(
      { status: "AUTH_ORIGIN_REJECTED", fail_closed: true, reason: browserOrigin.reason },
      { status: 403, headers: { "cache-control": "no-store", "x-aio-auth-route": "neon-auth-preview-v2" } }
    );
  }

  const headers = passthroughHeaders(request);
  if (browserOrigin.origin) headers.set("origin", AUTH_ORIGIN);

  let body;
  if (!["GET", "HEAD"].includes(method)) body = await request.arrayBuffer();

  try {
    const upstream = await fetch(target, {
      method,
      headers,
      body,
      redirect: "manual",
      cache: "no-store"
    });
    const outHeaders = new Headers();
    for (const name of ["content-type", "location", "set-auth-jwt"]) {
      const value = upstream.headers.get(name);
      if (value) outHeaders.set(name, value);
    }
    const cookies = typeof upstream.headers.getSetCookie === "function"
      ? upstream.headers.getSetCookie()
      : (upstream.headers.get("set-cookie") ? [upstream.headers.get("set-cookie")] : []);
    for (const cookie of cookies) outHeaders.append("set-cookie", cookie);
    outHeaders.set("cache-control", "no-store");
    outHeaders.set("x-aio-auth-route", "neon-auth-preview-v2");
    for (const [name, value] of Object.entries(limit.headers)) outHeaders.set(name, value);
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers: outHeaders });
  } catch (error) {
    return Response.json(
      { status: "AUTH_SERVICE_UNAVAILABLE", fail_closed: true, reason: String(error?.message || error) },
      { status: 503, headers: { "cache-control": "no-store", "x-aio-auth-route": "neon-auth-preview-v2" } }
    );
  }
}

export async function GET(request, { params }) { return proxy(request, await params); }
export async function POST(request, { params }) { return proxy(request, await params); }
export async function PUT(request, { params }) { return proxy(request, await params); }
export async function PATCH(request, { params }) { return proxy(request, await params); }
export async function DELETE(request, { params }) { return proxy(request, await params); }
export async function OPTIONS() { return new Response(null, { status: 204, headers: { "cache-control": "no-store" } }); }
