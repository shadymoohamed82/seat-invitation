import type { MetadataRoute } from "next";
import { siteBase } from "@/lib/shared/site-url";
import { prefixedPublicPath } from "@/lib/shared/public-lang";
import {
  DISALLOW_PATHS,
  INDEXED_PUBLIC_PATHS,
  SEARCH_CRAWLERS,
  TRAINING_CRAWLERS,
} from "@/lib/shared/seo";

/**
 * Crawlers may index the public face only. Guest invitation
 * links, door/check-in, host, operator and agent-approval
 * surfaces carry credentials or private data — they must never
 * be indexed, even if a link is pasted somewhere public.
 * Template samples are public for humans but not index-ready
 * (see NON_INDEXED_PATHS in seo.ts).
 *
 * AI policy (seo-discovery, deliberate and reversible — the
 * reasoning and per-bot purposes live in seo.ts): search and
 * answer bots are named and allowed the public paths, so
 * ChatGPT, Claude, Perplexity, Meta AI, Siri/Spotlight and
 * classic search can cite the real pages; training crawlers
 * are named and disallowed everything, which each operator
 * documents as independent of answer visibility. A named
 * group replaces the "*" group for that crawler (RFC 9309),
 * so every allowed group repeats the full disallow list.
 * Unnamed bots (including FacebookExternalHit link previews)
 * keep today's "*" behaviour unchanged.
 */
const allowPublic = (userAgent: string) => ({
  userAgent,
  allow: [
    ...INDEXED_PUBLIC_PATHS,
    ...INDEXED_PUBLIC_PATHS.map((path) => prefixedPublicPath(path, "ar") ?? path),
    ...INDEXED_PUBLIC_PATHS.map((path) => prefixedPublicPath(path, "en") ?? path),
  ],
  disallow: [...DISALLOW_PATHS],
});

const refuseTraining = (userAgent: string) => ({
  userAgent,
  disallow: ["/"],
});

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      ...SEARCH_CRAWLERS.map(allowPublic),
      ...TRAINING_CRAWLERS.map(refuseTraining),
      allowPublic("*"),
    ],
    sitemap: `${siteBase()}/sitemap.xml`,
  };
}
