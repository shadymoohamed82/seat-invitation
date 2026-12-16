import type { MetadataRoute } from "next";
import { siteBase } from "@/lib/shared/site-url";

/**
 * Crawlers may index the public face only. Guest invitation links,
 * door/check-in, host and operator surfaces carry credentials or
 * private data in the URL — they must never be indexed, even if a
 * link is pasted somewhere public. (Slice C market readiness:
 * previously no robots.txt existed at all.)
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/help", "/privacy"],
      disallow: [
        "/api/", "/invite/", "/door", "/checkin", "/events/",
        "/home", "/operator", "/team", "/halls", "/templates", "/docs",
      ],
    },
    sitemap: `${siteBase()}/sitemap.xml`,
  };
}
