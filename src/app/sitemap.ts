import type { MetadataRoute } from "next";
import { siteBase } from "@/lib/shared/site-url";

/** Public pages only — never an event, invite, or host surface. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteBase();
  return [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/help`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/privacy`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/templates`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/docs`, changeFrequency: "monthly", priority: 0.3 },
  ];
}
