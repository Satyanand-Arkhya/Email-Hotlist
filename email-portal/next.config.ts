import type { NextConfig } from "next";

/**
 * Security headers for every response. The Content-Security-Policy (with a per-request nonce)
 * is added in src/proxy.ts because it must change on every request.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  // Full cross-origin isolation (Spectre): every resource is our own; fonts are self-hosted by next/font.
  { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
];

const nextConfig: NextConfig = {
  // Off on purpose: every page is personal and rendered per request so it can carry the CSP nonce
  // (static pre-rendering / PPR can't use nonces). See src/proxy.ts.
  cacheComponents: false,
  // The production image (Dockerfile) builds a self-contained server; local `next start` keeps the normal output.
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" as const } : {}),
  poweredByHeader: false,
  reactStrictMode: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
