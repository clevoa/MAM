/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api/v1",
  },

  // Permite acesso ao dev server (HMR) a partir do DuckDNS
  allowedDevOrigins: ["dropmidia2.duckdns.org"],

  // Proxy reverso interno: /api/* e /socket.io/* → backend:3001
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://127.0.0.1:3001/api/:path*",
      },
      {
        source: "/socket.io/:path*",
        destination: "http://127.0.0.1:3001/socket.io/:path*",
      },
    ];
  },
};

module.exports = nextConfig;
