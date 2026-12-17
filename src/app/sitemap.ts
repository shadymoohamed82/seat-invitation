import type { MetadataRoute } from "next";
import { PUBLIC_PATHS, langUrl } from "@/lib/shared/seo";

/**
 * Public pages only — never an event, invite, sample or host
 * surface. Each entry carries its EN/AR hreflang alternates
 * (the same set the page head declares; ?lang=ar is honoured
 * by middleware).
 *
 * Deliberately no priority/changeFrequency: Google documents
 * ignoring both, Bing likewise, and maintaining invented
 * values per page is randomness. Deliberately no lastModified
 * either: Google uses it only when consistently and verifiably
 * accurate, and this leaf has no per-page significant-change
 * source — a deploy date on every URL would be fake freshness
 * that teaches crawlers to ignore the field. Add lastModified
 * only when a real per-page change date exists to state.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.map((path) => ({
    url: langUrl(path, "en"),
    alternates: {
      languages: {
        en: langUrl(path, "en"),
        ar: langUrl(path, "ar"),
        "x-default": langUrl(path, "en"),
      },
    },
  }));
}
