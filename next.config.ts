import type { NextConfig } from "next";
import { STATIC_SECURITY_HEADERS } from "./src/server/http/securityHeaders";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Loads optional native parts at run time, which bundling breaks.
  serverExternalPackages: ["ws"],
  headers: async () => [{ source: "/(.*)", headers: STATIC_SECURITY_HEADERS }],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
