import type { MetadataRoute } from "next";
import { PUBLIC_PATHS, langUrl } from "@/lib/shared/seo";

/**
 * Public pages only — never an event, invite, or host surface.
 * Each entry carries its EN/AR hreflang alternates (the same set
 * the page head declares; ?lang=ar is honoured by middleware).
 */
const PRIORITY: Record<string, number> = {
  "/": 1, "/templates": 0.8, "/help": 0.5, "/privacy": 0.5, "/docs": 0.3,
};

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.map((path) => ({
    url: langUrl(path, "en"),
    changeFrequency: path === "/" || path === "/templates" ? "weekly" : "monthly",
    priority: PRIORITY[path],
    alternates: {
      languages: {
        en: langUrl(path, "en"),
        ar: langUrl(path, "ar"),
        "x-default": langUrl(path, "en"),
      },
    },
  }));
}
