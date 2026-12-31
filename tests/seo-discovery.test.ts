/**
 * Seo-discovery pins (2026-12-17): deliberate AI crawler
 * policy (answer bots allowed the public face with the full
 * disallow list repeated per RFC 9309 group; training
 * crawlers refused everything), /agent and template samples
 * no longer crawlable by omission, llms.txt generated from
 * the seo leaf with public links only and no invented
 * claims, and a sitemap with no ignored/fake-freshness fields.
 */
import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { GET as llmsGet } from "@/app/llms.txt/route";
import {
  DISALLOW_PATHS,
  INDEXED_PUBLIC_PATHS,
  NON_INDEXED_PATHS,
  PRIVATE_PATHS,
  PUBLIC_PATHS,
  SEARCH_CRAWLERS,
  TRAINING_CRAWLERS,
  langUrl,
  llmsTxt,
  structuredData,
} from "@/lib/shared/seo";
import { getDict } from "@/lib/i18n";
import { siteBase } from "@/lib/shared/site-url";

type Rule = { userAgent: string; allow?: string[]; disallow?: string[] };
const rules = () => robots().rules as Rule[];
const byAgent = (name: string) => rules().find((r) => r.userAgent === name);

describe("AI crawler policy — answers yes, training no", () => {
  it("names exactly the verified search/answer and training bots, plus *", () => {
    expect(rules().map((r) => r.userAgent)).toEqual([
      ...SEARCH_CRAWLERS, ...TRAINING_CRAWLERS, "*",
    ]);
    // The two halves never overlap: no bot is both cited and refused.
    for (const bot of TRAINING_CRAWLERS) {
      expect(SEARCH_CRAWLERS as readonly string[]).not.toContain(bot);
    }
  });

  it("every answer bot and * may crawl the public face only", () => {
    for (const bot of [...SEARCH_CRAWLERS, "*"]) {
      const rule = byAgent(bot)!;
      expect(rule.allow).toHaveLength(INDEXED_PUBLIC_PATHS.length * 3);
      expect(rule.allow).toContain("/ar/templates");
      expect(rule.allow).toContain("/en/templates");
      // RFC 9309: a named group replaces "*", so the full
      // disallow list must be repeated in every group.
      expect(rule.disallow).toEqual([...DISALLOW_PATHS]);
    }
  });

  it("every training crawler is disallowed everything, allowed nothing", () => {
    for (const bot of TRAINING_CRAWLERS) {
      const rule = byAgent(bot)!;
      expect(rule.disallow).toEqual(["/"]);
      expect(rule.allow ?? []).toEqual([]);
    }
  });

  it("organizer agent approvals and template samples are not crawlable", () => {
    expect(PRIVATE_PATHS).toContain("/agent");
    expect(NON_INDEXED_PATHS).toContain("/templates/sample/");
    // Coherence36: prefixed sample URLs are disallowed too.
    expect(NON_INDEXED_PATHS).toContain("/en/templates/sample/");
    expect(NON_INDEXED_PATHS).toContain("/ar/templates/sample/");
    for (const bot of [...SEARCH_CRAWLERS, "*"]) {
      expect(byAgent(bot)!.disallow).toContain("/agent");
      expect(byAgent(bot)!.disallow).toContain("/templates/sample/");
    }
    // Samples stay out of the sitemap/indexed list (Coherence36:
    // they are public paths so prefixed URLs resolve, but the
    // non-indexed decision stands).
    expect(INDEXED_PUBLIC_PATHS.some((p) => p.includes("/sample/"))).toBe(false);
    for (const entry of sitemap()) {
      expect(new URL(entry.url).pathname).not.toContain("/sample");
    }
  });

  it("no indexed public path is shadowed by a disallow prefix", () => {
    for (const p of INDEXED_PUBLIC_PATHS) {
      for (const d of DISALLOW_PATHS) {
        // "/templates/sample/" disallows only the sample subtree;
        // the gallery "/templates" itself stays crawlable.
        expect(p.startsWith(d)).toBe(false);
      }
    }
  });
});

describe("llms.txt — generated, public-only, truthful", () => {
  const text = llmsTxt();

  it("follows the proposal shape: H1, blockquote summary, H2 link sections", () => {
    expect(text.startsWith("# Seat Invitation\n")).toBe(true);
    expect(text).toContain("\n> Seat Invitation");
    expect(text).toContain("## Start here");
    expect(text).toContain("## Arabic versions");
  });

  it("every URL is a public path in EN or AR; every public path is listed", () => {
    const urls = [...text.matchAll(/\((https?:[^)]+)\)/g)].map((m) => m[1]);
    const allowed = new Set(
      INDEXED_PUBLIC_PATHS.flatMap((p) => [langUrl(p, "en"), langUrl(p, "ar")]),
    );
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) expect(allowed.has(url)).toBe(true);
    for (const p of INDEXED_PUBLIC_PATHS) {
      expect(urls).toContain(langUrl(p, "en"));
      expect(urls).toContain(langUrl(p, "ar"));
    }
    for (const d of DISALLOW_PATHS) {
      expect(text).not.toContain(`${siteBase()}${d}`);
    }
  });

  it("states the entity and limits; founding amounts only, no rating or client", () => {
    expect(text).toContain("event management and");
    expect(text).toContain("not final-forever prices");
    expect(text).toContain("699");
    expect(text).toContain("nothing is locked today");
    expect(text).toContain("MCP is not publicly exposed");
    expect(text).not.toMatch(/\$\s?\d|per month|\/mo\b/);
    expect(text).not.toMatch(/\d(\.\d)?\s*(stars?|★)|\d+\s*(reviews?|clients?|customers?)/i);
  });

  it("the route serves exactly the leaf text as text/plain", async () => {
    const res = llmsGet();
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(await res.text()).toBe(text);
  });
});

describe("sitemap + structured data honesty", () => {
  it("sitemap: public only, reciprocal hreflang, no ignored or fake fields", () => {
    const entries = sitemap();
    expect(entries.map((e) => new URL(e.url).pathname)).toEqual(INDEXED_PUBLIC_PATHS.flatMap((path) => [`/ar${path === "/" ? "" : path}`, `/en${path === "/" ? "" : path}`]));
    for (const entry of entries) {
      const langs = entry.alternates?.languages as Record<string, string>;
      const path = new URL(entry.url).pathname.replace(/^\/(ar|en)/, "") || "/";
      expect(langs.en).toBe(langUrl(path, "en"));
      expect(langs.ar).toBe(langUrl(path, "ar"));
      expect(langs["x-default"]).toBe(langs.ar);
      expect(entry.priority).toBeUndefined();
      expect(entry.changeFrequency).toBeUndefined();
      expect(entry.lastModified).toBeUndefined();
    }
  });

  it("Organization now carries the same truthful description; still nothing invented", () => {
    const data = structuredData("en", getDict("en"), getDict("ar").brand);
    const graph = data["@graph"] as Record<string, unknown>[];
    const org = graph.find((n) => n["@type"] === "Organization")!;
    expect(org.description).toBe(getDict("en").metaDescription);
    expect(org.alternateName).toBe(getDict("ar").brand);
    const json = JSON.stringify(data);
    for (const banned of ["offers", "price", "aggregateRating", "sameAs", "potentialAction"]) {
      expect(json).not.toContain(banned);
    }
  });
});
