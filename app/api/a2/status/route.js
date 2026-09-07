export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATA_API_URL = process.env.NEON_DATA_API_URL || "https://ep-odd-queen-ac6cph0i.apirest.sa-east-1.aws.neon.tech/aio_prop_control_dev/rest/v1";
const AUTH_JWKS_URL = process.env.NEON_AUTH_JWKS_URL || "https://ep-odd-queen-ac6cph0i.neonauth.sa-east-1.aws.neon.tech/aio_prop_auth_preview/auth/.well-known/jwks.json";

function headers() {
  return {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "content-type, authorization"
  };
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: headers() });
}

async function dataApiProbe() {
  try {
    const res = await fetch(`${DATA_API_URL}/ping`, {
      headers: { accept: "application/json", "accept-profile": "health" },
      cache: "no-store"
    });
    return { reachable: true, http_status: res.status };
  } catch {
    return { reachable: false, http_status: null };
  }
}

async function authProbe() {
  try {
    const res = await fetch(AUTH_JWKS_URL, { headers: { accept: "application/json" }, cache: "no-store" });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch {}
    const keys = Array.isArray(data?.keys) ? data.keys : [];
    return { reachable: res.ok && keys.length > 0, http_status: res.status, key_count: keys.length };
  } catch {
    return { reachable: false, http_status: null, key_count: 0 };
  }
}

export async function GET() {
  const [dataApi, auth] = await Promise.all([dataApiProbe(), authProbe()]);
  const ready = dataApi.reachable && auth.reachable;
  const status = ready ? "BACKEND_PROXY_READY" : (dataApi.reachable ? "BACKEND_PROXY_READY_AUTH_BLOCKED" : "BACKEND_UNAVAILABLE");
  const httpStatus = ready ? 200 : (dataApi.reachable ? 424 : 503);

  return new Response(JSON.stringify({
    status,
    data_api_reachable: dataApi.reachable,
    data_api_probe_http_status: dataApi.http_status,
    auth_jwks_reachable: auth.reachable,
    auth_jwks_http_status: auth.http_status,
    auth_jwks_key_count: auth.key_count,
    auth_contract: "NEON_AUTH_BETTER_AUTH_JWKS",
    fail_closed: true,
    checked_at: new Date().toISOString()
  }), { status: httpStatus, headers: headers() });
}
