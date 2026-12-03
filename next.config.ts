import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    // Krátká adresa pro záložku na tabletu.
    return [{ source: "/provoz", destination: "/admin/provoz", permanent: false }];
  },
};

export default nextConfig;
