import type { NextConfig } from "next";

// Static CSP (no nonces, so pages stay cacheable). 'unsafe-inline' is needed for Next's inline bootstrap scripts;
// 'unsafe-eval' only in dev (React refresh). Turnstile needs challenges.cloudflare.com for script, frame and connect.
const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"} https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseOrigin}`.trim(),
  "font-src 'self' data:",
  `connect-src 'self' ${supabaseOrigin} https://challenges.cloudflare.com`.replace(/\s+/g, " ").trim(),
  "frame-src https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
