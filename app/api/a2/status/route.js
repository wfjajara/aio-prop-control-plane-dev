export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATA_API_URL = process.env.NEON_DATA_API_URL || "https://ep-odd-queen-ac6cph0i.apirest.sa-east-1.aws.neon.tech/aio_prop_control_dev/rest/v1";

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

async function dataApiHealth() {
  try {
    const res = await fetch(`${DATA_API_URL}/ping`, {
      headers: { accept: "application/json", "accept-profile": "health" },
      cache: "no-store"
    });
    return { reachable: res.ok, http_status: res.status };
  } catch {
    return { reachable: false, http_status: null };
  }
}

export async function GET() {
  const health = await dataApiHealth();
  const databaseUrlConfigured = Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL);
  const managedAuthHints = [
    "NEON_AUTH_JWKS_URL",
    "NEON_AUTH_BASE_URL",
    "BETTER_AUTH_SECRET",
    "AUTH_SECRET",
    "NEXTAUTH_SECRET"
  ].filter((key) => Boolean(process.env[key]));
  const authReady = managedAuthHints.length > 0;
  const status = health.reachable
    ? (authReady ? "BACKEND_PROXY_READY" : "BACKEND_PROXY_READY_AUTH_BLOCKED")
    : "BACKEND_UNAVAILABLE";
  const httpStatus = health.reachable ? (authReady ? 200 : 424) : 503;

  return new Response(JSON.stringify({
    status,
    data_api_reachable: health.reachable,
    data_api_http_status: health.http_status,
    database_url_configured: databaseUrlConfigured,
    auth_env_configured: authReady,
    auth_env_hint_count: managedAuthHints.length,
    fail_closed: true,
    checked_at: new Date().toISOString()
  }), { status: httpStatus, headers: headers() });
}
