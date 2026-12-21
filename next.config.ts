import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Logo uploads go through a Server Action: 1 MB file + multipart overhead needs more than the 1 MB default.
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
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
