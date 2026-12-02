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
};

export default nextConfig;
