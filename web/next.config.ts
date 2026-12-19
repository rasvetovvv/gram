import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";
const contentSecurityPolicy = [
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  // Statically rendered Next pages include inline bootstrap code. Production blocks remote scripts
  // and eval while continuing to hydrate those pages.
  `script-src 'self' 'unsafe-inline'${isProduction ? "" : " 'unsafe-eval'"}`
].join("; ");

/**
 * Uploads are stored by the API and served from its own `/media` mount, so their urls come back
 * root-relative (`/media/avatars/…`). They are proxied by the route handler at
 * `src/app/media/[...path]/route.ts` — not by a `rewrites()` entry here, because a rewrite
 * destination is resolved during `next build` and frozen into the standalone output, which pinned
 * every proxied upload to whatever origin the *build* happened to know.
 */
const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        ...(isProduction ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : [])
      ]
    }];
  },
  allowedDevOrigins: ["127.0.0.1"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "i.pravatar.cc" },
      // Gift model artwork comes from the same renderer the reference uses.
      { protocol: "https", hostname: "api.changes.tg" },
      { protocol: "http", hostname: "localhost", port: "8000" },
      { protocol: "http", hostname: "api", port: "8000" }
    ]
  }
};

export default nextConfig;
