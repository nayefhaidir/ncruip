import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async rewrites() {
    const api = process.env.GO_API_URL ?? "http://api:8080";
    return [
      { source: "/api/:path*", destination: `${api}/api/:path*` },
      { source: "/punchlist-foto/:path*", destination: `${api}/punchlist-foto/:path*` },
    ];
  },
};

export default nextConfig;
