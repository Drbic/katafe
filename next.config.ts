import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // obrázky k oznámením se posílají přes Server Action (v prohlížeči se nejdřív zmenší)
    serverActions: { bodySizeLimit: "2mb" },
  },
};

export default nextConfig;
