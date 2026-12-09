import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // pg (Postgres) usa módulos de Node (fs, path): se mantiene fuera del
  // bundle para que el compilador no intente resolverlos en el navegador/edge.
  serverExternalPackages: ["pg"],
  experimental: {
    serverActions: {
      bodySizeLimit: "5mb",
    },
  },
};

export default nextConfig;
