export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Transitional (2026-12-12): env override added; hardcoded preview fallback kept
// until Vercel env is confirmed — Fase 1 makes this fail-fast (see docs/architecture).
const AUTH_BASE = process.env.NEON_AUTH_BASE_URL || "https://ep-odd-queen-ac6cph0i.neonauth.sa-east-1.aws.neon.tech/aio_prop_auth_preview/auth";

function passthroughHeaders(request) {
  const headers = new Headers();
  for (const name of ["content-type", "accept", "cookie", "authorization", "origin", "user-agent"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

async function proxy(request, params) {
  const segments = Array.isArray(params?.path) ? params.path : [];
  // Reject traversal segments; encode each segment (2026-12-13 hardening).
  if (segments.some((s) => s === "." || s === "..")) {
    return Response.json({ status: "AUTH_PATH_REJECTED", fail_closed: true }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  const path = segments.map((s) => encodeURIComponent(s)).join("/");
  const incoming = new URL(request.url);
  const target = `${AUTH_BASE}/${path}${incoming.search}`;
  const method = request.method.toUpperCase();
  const headers = passthroughHeaders(request);
  let body;
  if (!['GET','HEAD'].includes(method)) body = await request.arrayBuffer();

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
    outHeaders.set("x-aio-auth-route", "neon-auth-preview-v1");
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers: outHeaders });
  } catch (error) {
    return Response.json({ status: "AUTH_SERVICE_UNAVAILABLE", fail_closed: true, reason: "UPSTREAM_UNAVAILABLE" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

export async function GET(request, { params }) { return proxy(request, await params); }
export async function POST(request, { params }) { return proxy(request, await params); }
export async function PUT(request, { params }) { return proxy(request, await params); }
export async function PATCH(request, { params }) { return proxy(request, await params); }
export async function DELETE(request, { params }) { return proxy(request, await params); }
export async function OPTIONS() { return new Response(null, { status: 204, headers: { "cache-control": "no-store" } }); }
