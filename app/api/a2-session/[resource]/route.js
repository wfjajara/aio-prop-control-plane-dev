import crypto from 'node:crypto';
import { enforceRateLimit, rateLimitResponse } from '../../../../lib/rate-limit.js';

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AUTH_BASE = process.env.NEON_AUTH_BASE_URL || "https://ep-odd-queen-ac6cph0i.neonauth.sa-east-1.aws.neon.tech/aio_prop_auth_preview/auth";
const DATA_API_URL = process.env.NEON_DATA_API_URL || "https://ep-odd-queen-ac6cph0i.apirest.sa-east-1.aws.neon.tech/aio_prop_control_dev/rest/v1";
const GET_RESOURCES = new Set(["capability_contracts", "api_contract_registry", "decision_pro_entitlements"]);
const RPC_RESOURCES = new Set(["session_context", "cockpit_profile_get", "cockpit_profile_put", "passport_append", "outcome_append", "lifecycle_append"]);
const DEFAULT_PAGE_LIMIT = 100;
const MAX_PAGE_LIMIT = 200;
if (process.env.AIO_GOVERNANCE_TEST_MODE === '1') RPC_RESOURCES.add('preview_test_bind_tenant');

function headers(extra = {}) {
  return {
    "cache-control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    "content-type": "application/json; charset=utf-8",
    ...extra
  };
}

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: headers(extra) });
}

function sessionSubject(request) {
  const cookie = request.headers.get("cookie") || "";
  if (!cookie) return "unauthenticated";
  return `session:${crypto.createHash("sha256").update(cookie).digest("hex").slice(0, 32)}`;
}

function paginatedSearch(search = "") {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const raw = Number.parseInt(params.get("limit") || String(DEFAULT_PAGE_LIMIT), 10);
  const limit = Number.isFinite(raw) && raw > 0 ? Math.min(raw, MAX_PAGE_LIMIT) : DEFAULT_PAGE_LIMIT;
  params.set("limit", String(limit));
  return `?${params.toString()}`;
}

async function sessionJwt(request) {
  const cookie = request.headers.get("cookie") || "";
  if (!cookie) return { ok: false, status: 401, reason: "NO_SESSION_COOKIE" };
  try {
    const upstream = await fetch(`${AUTH_BASE}/get-session`, {
      method: "GET",
      headers: { cookie, accept: "application/json", "user-agent": request.headers.get("user-agent") || "aio-prop-control-plane" },
      cache: "no-store"
    });
    const jwt = upstream.headers.get("set-auth-jwt") || "";
    if (!upstream.ok || !jwt) return { ok: false, status: 401, reason: "SESSION_INVALID_OR_EXPIRED" };
    return { ok: true, jwt };
  } catch (error) {
    return { ok: false, status: 503, reason: String(error?.message || error) };
  }
}

async function dataApi(jwt, resource, method, bodyText, search = "") {
  const isGet = method === "GET" && GET_RESOURCES.has(resource);
  const isRpc = method === "POST" && RPC_RESOURCES.has(resource);
  if (!isGet && !isRpc) return { allowed: false, response: json({ status: "RESOURCE_NOT_ALLOWED", fail_closed: true, resource }, 404) };
  const url = isGet
    ? `${DATA_API_URL}/${encodeURIComponent(resource)}${paginatedSearch(search)}`
    : `${DATA_API_URL}/rpc/${encodeURIComponent(resource)}`;
  const h = {
    authorization: `Bearer ${jwt}`,
    accept: "application/json",
    "accept-profile": "api_a2",
    "content-profile": "api_a2",
    "content-type": "application/json",
    prefer: "return=representation"
  };
  const upstream = await fetch(url, { method, headers: h, body: isRpc ? (bodyText || "{}") : undefined, cache: "no-store" });
  return { allowed: true, upstream };
}

async function contextRows(jwt) {
  const r = await dataApi(jwt, "session_context", "POST", "{}", "");
  if (!r.allowed) return [];
  if (!r.upstream.ok) return [];
  try {
    const value = await r.upstream.json();
    return Array.isArray(value) ? value : [];
  } catch (_) {
    return [];
  }
}

function tenantFromPayload(text) {
  if (!text) return null;
  try {
    const p = JSON.parse(text);
    return p?.p_tenant_id ? String(p.p_tenant_id) : null;
  } catch (_) {
    return null;
  }
}

async function forward(request, resource, method) {
  const routeNamespace = `${method}:${resource || 'unknown'}`;
  const ipLimit = enforceRateLimit(request, {
    namespace: `a2-session-ip:${routeNamespace}`,
    limit: method === "GET" ? 120 : 60,
    windowMs: 60_000
  });
  if (!ipLimit.allowed) return rateLimitResponse(ipLimit);

  const perSessionLimit = enforceRateLimit(request, {
    namespace: `a2-session-subject:${routeNamespace}`,
    subject: sessionSubject(request),
    limit: method === "GET" ? 60 : 30,
    windowMs: 60_000
  });
  if (!perSessionLimit.allowed) return rateLimitResponse(perSessionLimit);

  const auth = await sessionJwt(request);
  if (!auth.ok) return json({ status: auth.status === 503 ? "AUTH_SERVICE_UNAVAILABLE" : "AUTH_REQUIRED", fail_closed: true, reason: auth.reason }, auth.status, perSessionLimit.headers);

  if (resource === "session_context") {
    const rows = await contextRows(auth.jwt);
    return json({ status: rows.length ? "AUTHENTICATED" : "NO_TENANT_MEMBERSHIP", authenticated: true, memberships: rows, fail_closed: !rows.length }, rows.length ? 200 : 403, perSessionLimit.headers);
  }

  const bodyText = method === "POST" ? await request.text() : "";
  if (method === "POST" && resource !== 'preview_test_bind_tenant') {
    const tenant = tenantFromPayload(bodyText);
    if (tenant) {
      const memberships = await contextRows(auth.jwt);
      const allowed = memberships.some((m) => String(m.tenant_id) === tenant);
      if (!allowed) return json({ status: "TENANT_MEMBERSHIP_REQUIRED", fail_closed: true, tenant_id: tenant }, 403, perSessionLimit.headers);
    }
  }

  try {
    const result = await dataApi(auth.jwt, resource, method, bodyText, new URL(request.url).search);
    if (!result.allowed) return result.response;
    const text = await result.upstream.text();
    return new Response(text || JSON.stringify({ status: result.upstream.ok ? "OK" : "UPSTREAM_ERROR" }), {
      status: result.upstream.status,
      headers: headers({ "x-aio-a2-session-proxy": "http-only-session-v1", ...perSessionLimit.headers })
    });
  } catch (error) {
    return json({ status: "BACKEND_UNAVAILABLE", fail_closed: true, resource, reason: String(error?.message || error) }, 503, perSessionLimit.headers);
  }
}

export async function GET(request, { params }) {
  const { resource } = await params;
  return forward(request, resource, "GET");
}

export async function POST(request, { params }) {
  const { resource } = await params;
  return forward(request, resource, "POST");
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
