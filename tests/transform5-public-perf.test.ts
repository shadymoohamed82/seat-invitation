/**
 * Transform5 performance slice — public pages + landing demo cache.
 *
 * Root cause (ADR docs/adr-public-pages-static-csp.md): public
 * pages cannot be static/ISR today without weakening CSP — the
 * root layout reads cookies()+headers() (language + per-request
 * CSP nonce), and a nonce by definition cannot be prerendered.
 * This slice ships the safe subset and pins it:
 *  1. No redundant `force-dynamic` on the owned public pages
 *     (they stay dynamic via cookie/nonce, honestly — but the
 *     directive also disabled the Data Cache, and removing it is
 *     the prerequisite for any future static split).
 *  2. The landing demo card reads a minimal projection through
 *     unstable_cache (300 s, tagged) instead of two DB queries
 *     per stranger.
 *  3. CSP is NOT weakened: middleware still mints a fresh nonce
 *     per request, script-src stays nonce + strict-dynamic with
 *     no 'unsafe-inline'/'unsafe-eval'.
 *  4. hreflang/canonical shape is unchanged.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import { alternatesFor } from "@/lib/shared/seo";

const read = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), rel), "utf8");

const PUBLIC_PAGES = [
  "src/app/page.tsx",
  "src/app/help/page.tsx",
  "src/app/privacy/page.tsx",
  "src/app/solutions/page.tsx",
  "src/app/solutions/[slug]/page.tsx",
  "src/app/solutions/egypt/page.tsx",
  "src/app/solutions/egypt/[occasion]/page.tsx",
  "src/app/templates/page.tsx",
];

describe("Transform5 public-page performance (safe subset)", () => {
  it("owned public pages carry no force-dynamic directive", () => {
    for (const page of PUBLIC_PAGES) {
      // No rendering-mode directive at all: neither force-dynamic
      // (disables Data Cache) nor force-static (would serve the
      // default language to everyone). Comments may name them.
      expect(read(page), page).not.toMatch(/export const dynamic\s*=/);
    }
  });

  it("landing demo card is a cached minimal projection, not per-request DB", () => {
    const landing = read("src/app/page.tsx");
    expect(landing).toContain("unstable_cache");
    expect(landing).toContain("revalidate: 300");
    expect(landing).toContain('"landing-demo"');
    // The two DB reads live inside the cached loader only — one
    // call site each, never in the page body per request.
    expect(landing.match(/Promise\.all\(\[listVisibleEvents\(null\), listVenues\(\)\]\)/g)).toHaveLength(1); // Product41 one cached call site
    expect(landing).toContain("unstable_cache(");
  });

  it("middleware CSP stays nonce + strict-dynamic, fresh per request", () => {
    const policyOf = () =>
      middleware(new NextRequest("https://example.test/help")).headers.get(
        "content-security-policy",
      ) ?? "";
    const first = policyOf();
    const second = policyOf();
    const scriptSrc = first
      .split("; ")
      .find((d) => d.startsWith("script-src "));
    expect(scriptSrc).toMatch(
      /^script-src 'self' 'nonce-[A-Za-z0-9+/=_-]+' 'strict-dynamic'$/,
    );
    expect(first).not.toContain("'unsafe-inline'; script-src");
    expect(scriptSrc).not.toContain("unsafe-inline");
    expect(scriptSrc).not.toContain("unsafe-eval");
    // Fresh nonce per request — never a shared/cached nonce.
    expect(first).not.toBe(second);
  });

  it("hreflang/canonical are prefixed public URLs (Transform6)", () => {
    for (const p of ["/", "/help", "/privacy", "/solutions", "/templates"]) {
      const en = alternatesFor(p, "en");
      const ar = alternatesFor(p, "ar");
      expect(en?.languages).toEqual(ar?.languages);
      expect(String(ar?.canonical)).toContain("/ar");
      expect(String(en?.canonical)).not.toContain("lang=");
    }
  });

  it("ADR records the nonce-vs-hash decision and the static blocker", () => {
    const adr = read("docs/adr-public-pages-static-csp.md");
    expect(adr).toContain("unsafe-inline");
    expect(adr.toLowerCase()).toContain("root layout");
    expect(adr.toLowerCase()).toContain("hash");
    expect(adr.toLowerCase()).toContain("sri");
  });
});
