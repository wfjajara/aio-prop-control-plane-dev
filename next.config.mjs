/** @type {import('next').NextConfig} */
// Security headers (2026-12-13): non-CSP set only — CSP needs staging tests
// before enforcement (Fase 4 in docs/architecture/ARCHITECTURE.md). The
// auth-bridge is a popup, never framed, hence DENY.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  }
};

export default nextConfig;
