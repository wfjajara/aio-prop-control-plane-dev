import crypto from 'node:crypto';
import { enforceSharedRateLimit, rateLimitResponse } from '../../../../lib/rate-limit.js';

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATA_API_URL = process.env.NEON_DATA_API_URL || "https://ep-odd-queen-ac6cph0i.apirest.sa-east-1.aws.neon.tech/aio_prop_control_dev/rest/v1";
const GET_RESOURCES = new Set(["capability_contracts", "api_contract_registry", "decision_pro_entitlements"]);
const RPC_RESOURCES = new Set(["cockpit_profile_get", "cockpit_profile_put", "passport_append", "outcome_append", "lifecycle_append"]);
const DEFAULT_PAGE_LIMIT = 100;
const MAX_PAGE_LIMIT = 200;

function baseHeaders() {
  return { "cache-control": "no-store, no-cache, must-revalidate, proxy-revalidate", "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "authorization, content-type, prefer" };
}
function json(body, status = 200, extra = {}) { return new Response(JSON.stringify(body), { status, headers: { ...baseHeaders(), ...extra, "content-type": "application/json; charset=utf-8" } }); }
function bearer(request) { const value = request.headers.get("authorization") || ""; return /^Bearer\s+\S+/i.test(value) ? value : null; }
function bearerSubject(authorization) { return `bearer:${crypto.createHash('sha256').update(authorization).digest('hex').slice(0,32)}`; }
function paginatedSearch(request) {
  const url = new URL(request.url);
  const raw = Number.parseInt(url.searchParams.get("limit") || String(DEFAULT_PAGE_LIMIT), 10);
  const limit = Number.isFinite(raw) && raw > 0 ? Math.min(raw, MAX_PAGE_LIMIT) : DEFAULT_PAGE_LIMIT;
  url.searchParams.set("limit", String(limit));
  return `?${url.searchParams.toString()}`;
}

async function forward(request, resource, method) {
  const authorization = bearer(request);
  if (!authorization) return json({ status: "AUTH_REQUIRED", fail_closed: true, resource }, 401);

  const limit = await enforceSharedRateLimit(request, {
    namespace: `a2-bearer:${method}:${resource || 'unknown'}`,
    subject: bearerSubject(authorization),
    limit: method === 'GET' ? 120 : 60,
    windowMs: 60_000
  });
  if (!limit.allowed) return rateLimitResponse(limit);

  const isGet = method === "GET" && GET_RESOURCES.has(resource);
  const isRpc = method === "POST" && RPC_RESOURCES.has(resource);
  if (!isGet && !isRpc) return json({ status: "RESOURCE_NOT_ALLOWED", fail_closed: true, resource }, 404, limit.headers);

  const sourceUrl = isGet ? `${DATA_API_URL}/${encodeURIComponent(resource)}${paginatedSearch(request)}` : `${DATA_API_URL}/rpc/${encodeURIComponent(resource)}`;
  const headers = { authorization, accept: "application/json", "accept-profile": "api_a2", "content-profile": "api_a2" };
  const prefer = request.headers.get("prefer"); if (prefer) headers.prefer = prefer;
  let body;
  if (isRpc) { headers["content-type"] = "application/json"; body = await request.text(); }

  try {
    const upstream = await fetch(sourceUrl, { method, headers, body, cache: "no-store" });
    const text = await upstream.text();
    return new Response(text || JSON.stringify({ status: upstream.ok ? "OK" : "UPSTREAM_ERROR" }), {
      status: upstream.status,
      headers: { ...baseHeaders(), ...limit.headers, "content-type": upstream.headers.get("content-type") || "application/json; charset=utf-8", "x-aio-a2-proxy": "api_a2" }
    });
  } catch (error) {
    return json({ status: "BACKEND_UNAVAILABLE", fail_closed: true, resource, reason: String(error?.message || "FETCH_FAILED") }, 503, limit.headers);
  }
}

export async function OPTIONS() { return new Response(null, { status: 204, headers: baseHeaders() }); }
export async function GET(request, { params }) { const { resource } = await params; return forward(request, resource, "GET"); }
export async function POST(request, { params }) { const { resource } = await params; return forward(request, resource, "POST"); }
