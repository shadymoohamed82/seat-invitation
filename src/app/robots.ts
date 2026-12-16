import type { MetadataRoute } from "next";
import { siteBase } from "@/lib/shared/site-url";
import { PRIVATE_PATHS, PUBLIC_PATHS } from "@/lib/shared/seo";

/**
 * Crawlers may index the public face only. Guest invitation links,
 * door/check-in, host and operator surfaces carry credentials or
 * private data in the URL — they must never be indexed, even if a
 * link is pasted somewhere public.
 *
 * Agentic-c: the search crawlers that answer people are named
 * explicitly — Googlebot, Bingbot and OAI-SearchBot (ChatGPT
 * search) — so a future wildcard change cannot silently drop the
 * site from search/AI answers. A named group replaces the "*"
 * group for that crawler (RFC 9309), so every group repeats the
 * private disallows in full. Training crawlers are NOT decided
 * here: they fall under "*" (public pages only) until Shady
 * chooses a training policy — see docs/seo-aeo-geo.md.
 */
const rule = (userAgent: string) => ({
  userAgent,
  allow: [...PUBLIC_PATHS],
  disallow: [...PRIVATE_PATHS],
});

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [rule("Googlebot"), rule("Bingbot"), rule("OAI-SearchBot"), rule("*")],
    sitemap: `${siteBase()}/sitemap.xml`,
  };
}
