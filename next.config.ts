import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Logo uploads go through a Server Action: 1 MB file + multipart overhead needs more than the 1 MB default.
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  // The PDF route reads the font from disk at runtime; make sure it ships with the serverless function.
  outputFileTracingIncludes: { "/api/v1/invoices/[id]/pdf": ["./assets/fonts/**"], "/api/v1/invoices/[id]/send": ["./assets/fonts/**"], "/invoices/[id]": ["./assets/fonts/**"] },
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
