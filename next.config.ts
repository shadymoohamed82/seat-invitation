import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Venue photos are organizer-provided only and stored in the
  // database as data URLs on the venue row (v2.3 — the lambda
  // filesystem does not persist on Vercel). No remote images, no
  // external link to any real venue. Organizer photos are served
  // through next/image (unoptimized for data URLs, lazy).
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 640, 768, 1080],
    imageSizes: [128, 256, 384],
  },
  reactStrictMode: true,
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
        source: "/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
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
