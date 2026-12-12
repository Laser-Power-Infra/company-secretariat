import type { NextConfig } from "next";

// cacheComponents is left off on purpose: every page shows live compliance data.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  allowedDevOrigins: ['192.168.0.245'],
};

export default nextConfig;
