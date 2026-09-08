import crypto from "node:crypto";
import {
  GET as decisionGET,
  POST as decisionPOST,
  OPTIONS as decisionOPTIONS
} from "../../../v1/[...segments]/route.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AUTH_BASE =
  process.env.AIO_AUTH_BASE ||
  "https://ep-odd-queen-ac6cph0i.neonauth.sa-east-1.aws.neon.tech/aio_prop_auth_preview/auth";
const DATA_API =
  process.env.NEON_DATA_API_URL ||
  "https://ep-odd-queen-ac6cph0i.apirest.sa-east-1.aws.neon.tech/aio_prop_control_dev/rest/v1";

const POLICY = Object.freeze({
  policy_id: "DIS19-RL-POLICY-v1",
  scope: "AGGREGATE_AUTHENTICATED_SUBJECT_ACROSS_ALL_V1_ENDPOINTS",
  minute_limit: 60,
  minute_window_seconds: 60,
  burst_limit: 12,
  burst_window_seconds: 10,
  max_inflight: 4,
  backend: "SHARED_NEON_RPC",
  no_per_endpoint_multiplication: true,
  exceeded_status: 429,
  backend_unavailable_status: 503
});

function baseHeaders(extra = {}) {
  return {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-aio-rate-limit-policy": POLICY.policy_id,
    "x-aio-rate-limit-state": "APPROVED_SHARED_ENFORCED",
    "x-aio-rate-limit-bounded": "true",
    "x-aio-rate-limit-policy-approved": "true",
    "x-aio-rate-limit-mode": "shared-neon-rpc",
    "x-ratelimit-limit": String(POLICY.minute_limit),
    "x-aio-rate-limit-window-seconds": String(POLICY.minute_window_seconds),
    "x-aio-rate-limit-burst-limit": String(POLICY.burst_limit),
    "x-aio-rate-limit-burst-window-seconds": String(POLICY.burst_window_seconds),
    "x-aio-rate-limit-max-inflight": String(POLICY.max_inflight),
    "x-aio-rate-limit-no-per-endpoint-multiplication": "true",
    ...extra
  };
}

function fail(status, code, extra = {}, extraHeaders = {}) {
  return Response.json(
    {
      status: code,
      fail_closed: true,
      rate_limit_policy: POLICY,
      ...extra
    },
    { status, headers: baseHeaders(extraHeaders) }
  );
}

function bearer(request) {
  const value = request.headers.get("authorization") || "";
  const match = value.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function decodeJwt(token) {
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(Buffer.from(p, "base64").toString("utf8"));
  } catch {
    return {};
  }
}

async function sessionToken(request) {
  const cookie = request.headers.get("cookie") || "";
  if (!cookie) return null;
  try {
    const response = await fetch(`${AUTH_BASE}/get-session`, {
      headers: {
        cookie,
        accept: "application/json",
        "user-agent": request.headers.get("user-agent") || "aio-dis19-rate-limit-gateway"
      },
      cache: "no-store"
    });
    if (!response.ok) return null;
    return response.headers.get("set-auth-jwt") || null;
  } catch {
    return null;
  }
}

async function dataRpc(token, name, body = {}) {
  const response = await fetch(`${DATA_API}/rpc/${encodeURIComponent(name)}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      "content-type": "application/json",
      "accept-profile": "api_a2",
      "content-profile": "api_a2",
      prefer: "return=representation"
    },
    body: JSON.stringify(body),
    cache: "no-store"
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: response.ok, status: response.status, data };
}

async function identityForLimiter(request) {
  const token = bearer(request) || (await sessionToken(request));
  if (!token) return { ok: false, kind: "UNAUTHENTICATED" };

  const claims = decodeJwt(token);
  if (!claims.sub) {
    return { ok: false, kind: "INVALID", response: fail(401, "AUTH_INVALID_OR_EXPIRED") };
  }

  let context;
  try {
    context = await dataRpc(token, "session_context", {});
  } catch {
    return {
      ok: false,
      kind: "BACKEND_UNAVAILABLE",
      response: fail(503, "RATE_LIMIT_IDENTITY_BACKEND_UNAVAILABLE")
    };
  }

  if (!context.ok) {
    if ([401, 403].includes(context.status)) {
      return { ok: false, kind: "INVALID", response: fail(401, "AUTH_INVALID_OR_EXPIRED") };
    }
    return {
      ok: false,
      kind: "BACKEND_UNAVAILABLE",
      response: fail(503, "RATE_LIMIT_IDENTITY_BACKEND_UNAVAILABLE", {
        upstream_status: context.status
      })
    };
  }

  return { ok: true, token, subject: claims.sub };
}

function rowOf(data) {
  if (Array.isArray(data)) return data[0] || null;
  return data && typeof data === "object" ? data : null;
}

function policyHeaders(row = {}, releaseState = "NOT_APPLICABLE") {
  const extra = {
    "x-aio-rate-limit-release": releaseState
  };
  if (row.minute_remaining != null) {
    extra["x-ratelimit-remaining"] = String(Math.max(0, Number(row.minute_remaining)));
  }
  if (row.burst_remaining != null) {
    extra["x-aio-rate-limit-burst-remaining"] = String(Math.max(0, Number(row.burst_remaining)));
  }
  if (row.inflight_count != null) {
    extra["x-aio-rate-limit-inflight"] = String(Math.max(0, Number(row.inflight_count)));
  }
  if (row.reason) {
    extra["x-aio-rate-limit-reason"] = String(row.reason);
  }
  return baseHeaders(extra);
}

async function acquire(token) {
  const leaseId = crypto.randomUUID();
  let rpc;
  try {
    rpc = await dataRpc(token, "dis19_rate_limit_acquire", { p_lease_id: leaseId });
  } catch {
    return {
      ok: false,
      response: fail(503, "RATE_LIMIT_BACKEND_UNAVAILABLE", {
        enforcement: "FAIL_CLOSED"
      })
    };
  }

  const row = rowOf(rpc.data);
  if (!rpc.ok || !row || typeof row.allowed !== "boolean") {
    return {
      ok: false,
      response: fail(
        503,
        "RATE_LIMIT_BACKEND_UNAVAILABLE",
        { enforcement: "FAIL_CLOSED", upstream_status: rpc.status },
        { "x-aio-rate-limit-mode": "shared-neon-rpc-fail-closed" }
      )
    };
  }

  if (!row.allowed) {
    const retry = Math.max(1, Number(row.retry_after_seconds || 1));
    return {
      ok: false,
      response: fail(
        429,
        "RATE_LIMITED",
        {
          reason: row.reason || "RATE_LIMIT_EXCEEDED",
          minute_remaining: row.minute_remaining ?? null,
          burst_remaining: row.burst_remaining ?? null,
          inflight_count: row.inflight_count ?? null
        },
        {
          ...policyHeaders(row, "NO_LEASE_GRANTED"),
          "retry-after": String(retry)
        }
      )
    };
  }

  return { ok: true, leaseId, row };
}

async function release(token, leaseId) {
  try {
    const rpc = await dataRpc(token, "dis19_rate_limit_release", { p_lease_id: leaseId });
    if (!rpc.ok) return false;
    if (typeof rpc.data === "boolean") return rpc.data;
    if (Array.isArray(rpc.data)) return rpc.data[0] === true || rpc.data[0]?.dis19_rate_limit_release === true;
    if (rpc.data && typeof rpc.data === "object") {
      return rpc.data.dis19_rate_limit_release === true || rpc.data.result === true;
    }
    return false;
  } catch {
    return false;
  }
}

function delegatedRequest(request, token) {
  const h = new Headers(request.headers);
  h.set("authorization", `Bearer ${token}`);
  return new Request(request, { headers: h });
}

async function delegate(method, request, context, token) {
  const delegated = delegatedRequest(request, token);
  return method === "GET"
    ? decisionGET(delegated, context)
    : decisionPOST(delegated, context);
}

async function gateway(request, context, method) {
  const identity = await identityForLimiter(request);

  // The approved quota is per authenticated subject. Preserve the frozen route's
  // exact unauthenticated behavior without consuming an authenticated bucket.
  if (!identity.ok && identity.kind === "UNAUTHENTICATED") {
    return method === "GET"
      ? decisionGET(request, context)
      : decisionPOST(request, context);
  }
  if (!identity.ok) return identity.response;

  const grant = await acquire(identity.token);
  if (!grant.ok) return grant.response;

  let downstream;
  let releaseState = "LEASE_TTL_FALLBACK";
  try {
    downstream = await delegate(method, request, context, identity.token);
  } catch (error) {
    await release(identity.token, grant.leaseId).catch(() => false);
    return fail(503, "DECISION_API_GATEWAY_FAILURE", {
      reason: String(error?.message || error)
    });
  }

  if (await release(identity.token, grant.leaseId)) {
    releaseState = "RELEASED";
  }

  const h = new Headers(downstream.headers);
  Object.entries(policyHeaders(grant.row, releaseState)).forEach(([key, value]) => h.set(key, value));
  const text = await downstream.text();
  return new Response(text, { status: downstream.status, headers: h });
}

export async function GET(request, context) {
  return gateway(request, context, "GET");
}

export async function POST(request, context) {
  return gateway(request, context, "POST");
}

export async function OPTIONS(request, context) {
  const response = await decisionOPTIONS(request, context);
  const h = new Headers(response.headers);
  Object.entries(
    baseHeaders({
      "x-aio-rate-limit-options-consumes-quota": "false",
      "x-aio-rate-limit-release": "NOT_APPLICABLE"
    })
  ).forEach(([key, value]) => h.set(key, value));
  return new Response(null, { status: response.status, headers: h });
}
