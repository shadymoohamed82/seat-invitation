import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Venue photos are organizer-provided only and stored in the
  // database as data URLs on the venue row (v2.3 — the lambda
  // filesystem does not persist on Vercel). No remote images, no
  // external link to any real venue. Organizer photos are served
  // through next/image (unoptimized for data URLs, lazy).
  // No X-Powered-By fingerprint (slice C); compression is Next's
  // default and stays explicit so a future edit cannot drop it.
  poweredByHeader: false,
  compress: true,
  images: {
    // Optimised persona imagery is static per deploy; the 60 s
    // default re-optimises constantly. A week is safe because the
    // source filenames change rarely and a stale week is bounded.
    minimumCacheTTL: 604800,
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 640, 768, 1080],
    imageSizes: [128, 256, 384],
  },
  reactStrictMode: true,
  experimental: {
    // CI267: `next build` OOM'd under the old 1536MB heap cap during
    // compile + lint/type phases. Reduce real webpack memory first
    // (this flag trades some build speed for lower peak RSS); the
    // package.json heap cap is raised to 4096 to match CI/Vercel
    // builder capacity. Lint and type checking stay ON in build —
    // no gate-weakening ignore flags.
    webpackMemoryOptimizations: true,
    // lucide-react is imported by name across the app; without this
    // Next can pull the whole icon barrel into client chunks.
    optimizePackageImports: ["lucide-react"],
  },
  /**
   * Referrer-Policy: no-referrer (P2-12, Wave 5 hardening).
   *
   * Host access travels in the `?host=` query parameter, so the
   * dashboard URL itself IS a credential. Without a Referrer-Policy
   * the browser sends that full URL as the Referer on every
   * navigation away from a host page — to an external site, and
   * (same-origin) into server access logs. `no-referrer`, not
   * `strict-origin-when-cross-origin`: the latter still sends the
   * full URL as the Referer on same-origin navigations, and nothing
   * in this codebase reads the Referer (no analytics, no
   * CSRF-by-Referer — grep finds zero Referer reads), so
   * suppressing it entirely costs nothing. Applied to every route
   * (pages and API alike) via next.config, not middleware — a static
   * header needs no per-request runtime hop.
   */
  async headers() {
    return [
      {
        // Static persona imagery + wedding music (slice C): Next
        // serves public/ with max-age=0, so every guest revalidates
        // ~150 KB images. Filenames are unversioned, so a week +
        // stale-while-revalidate — never immutable.
        source: "/imagery/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" },
        ],
      },
      {
        source: "/music/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          // Production-hardening set (eng round slice E). Each one
          // is safe for this app's real behaviour, verified by grep:
          // - nosniff: uploaded venue photos + JSON APIs must never
          //   be MIME-sniffed into something executable.
          // - frame denial: nothing in the product is meant to be
          //   embedded (no <iframe> anywhere); the dashboard and
          //   door must not be clickjacked inside a foreign page.
          //   This static CSP is the baseline for routes the
          //   middleware matcher skips (API, static assets, public
          //   files). Document requests get the full per-request
          //   nonce policy from src/middleware.ts (script-src
          //   'nonce-…' 'strict-dynamic', built in
          //   src/lib/shared/csp.ts), which contains these two
          //   directives verbatim — so even if both headers reach
          //   a browser, their intersection is the full policy.
          // - Permissions-Policy: camera stays (door QR scan uses
          //   getUserMedia, same-origin only); mic/geo/payment/usb
          //   are never used, so they are denied outright.
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; base-uri 'self'",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
          },
          // HSTS only where TLS is real (Vercel): pinning it from a
          // local http dev server would poison localhost. No
          // preload — the custom domain does not exist yet and a
          // *.vercel.app subdomain must never be preloaded.
          ...(process.env.VERCEL
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=63072000; includeSubDomains",
                },
              ]
            : []),
        ],
      },
    ];
  },
  // 3D hall view (P0-7): three + R3F + drei ship ESM that Next must
  // transpile; the scene itself is still lazy (next/dynamic ssr:false
  // in hall3d/Hall3DView), so this adds nothing to any first load.
  transpilePackages: ["three", "@react-three/fiber", "@react-three/drei"],
  // The OpenAPI contract is read from disk by its route handler;
  // trace the committed spec into that route's serverless bundle.
  outputFileTracingIncludes: {
    "/api/openapi.json": ["./docs/openapi.json"],
  },
};

export default nextConfig;
