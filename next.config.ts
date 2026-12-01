import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Venue photos are local files in /public/venues (organizer-provided
  // only). No remote images, no external link to any real venue.
  // Organizer photos are served through next/image (sharp) as AVIF/WebP.
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 640, 768, 1080],
    imageSizes: [128, 256, 384],
  },
  reactStrictMode: true,
};

export default nextConfig;
