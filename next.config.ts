import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // A Content-Security-Policy needs per-request nonces to work with Next's inline scripts; not added yet (see docs/SECURITY.md).
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Logo uploads go through a Server Action: 1 MB file + multipart overhead needs more than the 1 MB default.
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  // The PDF route reads the font from disk at runtime; make sure it ships with the serverless function.
  outputFileTracingIncludes: { "/api/v1/invoices/[id]/pdf": ["./assets/fonts/**"], "/api/v1/invoices/[id]/send": ["./assets/fonts/**"], "/invoices/[id]": ["./assets/fonts/**"], "/api/v1/quotes/[id]/pdf": ["./assets/fonts/**"], "/api/v1/quotes/[id]/send": ["./assets/fonts/**"], "/quotes/[id]": ["./assets/fonts/**"] },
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
