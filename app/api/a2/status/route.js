export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

export async function GET() {
  const databaseUrlConfigured = Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL);
  const managedAuthHints = [
    "NEON_AUTH_JWKS_URL",
    "NEON_AUTH_BASE_URL",
    "BETTER_AUTH_SECRET",
    "AUTH_SECRET",
    "NEXTAUTH_SECRET"
  ].filter((key) => Boolean(process.env[key]));
  return new Response(JSON.stringify({
    status: databaseUrlConfigured ? "BACKEND_ENV_READY" : "BACKEND_ENV_BLOCKED",
    database_url_configured: databaseUrlConfigured,
    auth_env_configured: managedAuthHints.length > 0,
    auth_env_hint_count: managedAuthHints.length,
    fail_closed: true,
    checked_at: new Date().toISOString()
  }), { status: databaseUrlConfigured ? 200 : 503, headers: headers() });
}
