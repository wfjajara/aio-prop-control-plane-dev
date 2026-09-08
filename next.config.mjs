/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  async rewrites() {
    return [
      {
        source: "/v1/:path*",
        destination: "/api/dis19-gateway/:path*"
      }
    ];
  }
};

export default nextConfig;
