/**
 * Transform6 — public language URLs. The URL owns language on the
 * public face (/ar/…, /en/…); negotiation only chooses a first
 * landing; internal links carry language explicitly because the
 * site sends Referrer-Policy: no-referrer (host credentials travel
 * in URLs), so no Referer ever arrives. Guest/door/app URLs are
 * never rewritten. Arabic is the default (Shady, 2026-12-21).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  localizedHref,
  negotiatePublicLang,
  parsePrefixedPublicPath,
  prefixedPublicPath,
} from "@/lib/shared/public-lang";
import { alternatesFor, langUrl } from "@/lib/shared/seo";
import { ar } from "@/lib/i18n/ar";
import { en } from "@/lib/i18n/en";

describe("transform6 public language URLs", () => {
  it("prefixes only public paths; app/guest/door stay unprefixed", () => {
    expect(prefixedPublicPath("/", "ar")).toBe("/ar");
    expect(prefixedPublicPath("/templates", "en")).toBe("/en/templates");
    expect(prefixedPublicPath("/studio", "ar")).toBeNull();
    expect(prefixedPublicPath("/invite/secret", "ar")).toBeNull();
  });

  it("parses prefixed public paths and rejects everything else", () => {
    expect(parsePrefixedPublicPath("/ar")).toEqual({ lang: "ar", path: "/" });
    expect(parsePrefixedPublicPath("/en/help")).toEqual({ lang: "en", path: "/help" });
    expect(parsePrefixedPublicPath("/ar/studio")).toBeNull();
    expect(parsePrefixedPublicPath("/en/invite/secret")).toBeNull();
    expect(parsePrefixedPublicPath("/xx/templates")).toBeNull();
  });

  it("negotiates cookie, then Accept-Language, then Arabic — never Referer", () => {
    expect(negotiatePublicLang({ cookie: "en", acceptLanguage: "ar" })).toBe("en");
    expect(negotiatePublicLang({ acceptLanguage: "en-US,en;q=0.9,ar;q=0.8" })).toBe("en");
    expect(negotiatePublicLang({ acceptLanguage: "fr-FR,fr;q=0.9" })).toBe("ar");
    expect(negotiatePublicLang({})).toBe("ar");
    expect(negotiatePublicLang({ acceptLanguage: "en;q=0,ar;q=0.5" })).toBe("ar");
  });

  it("carries language explicitly in internal links (shared-link journey)", () => {
    expect(localizedHref("/help", "ar")).toBe("/ar/help");
    expect(localizedHref("/help#journeys", "en")).toBe("/en/help#journeys");
    expect(localizedHref("/templates?persona=weddings", "ar")).toBe("/ar/templates?persona=weddings");
    expect(localizedHref("/", "ar")).toBe("/ar");
    expect(localizedHref("/studio", "ar")).toBe("/studio?lang=ar");
    expect(localizedHref("/home#my-halls", "en")).toBe("/home?lang=en#my-halls");
    expect(localizedHref("/invite/secret", "ar")).toBe("/invite/secret");
    expect(localizedHref("/door", "ar")).toBe("/door");
    const mw = readFileSync("src/middleware.ts", "utf8").toLowerCase();
    expect(mw).not.toContain("referer");
    expect(readFileSync("next.config.ts", "utf8")).toContain("no-referrer");
    for (const f of [
      "src/app/page.tsx",
      "src/app/templates/page.tsx",
      "src/app/solutions/SolutionView.tsx",
      "src/components/trust/TrustChrome.tsx",
    ]) {
      const src = readFileSync(f, "utf8");
      expect(src, f).toContain("localizedHref");
      expect(src, f).not.toMatch(/href="\/(help|privacy|templates|solutions)"/);
    }
  });

  it("canonical is the prefixed URL itself; hreflang reciprocal; x-default Arabic", () => {
    expect(langUrl("/templates", "ar")).toMatch(/\/ar\/templates$/);
    expect(langUrl("/", "en")).toMatch(/\/en$/);
    const alt = alternatesFor("/templates", "ar");
    expect(String(alt?.canonical)).toMatch(/\/ar\/templates$/);
    const langs = (alt?.languages ?? {}) as Record<string, string>;
    expect(langs.ar).toMatch(/\/ar\/templates$/);
    expect(langs.en).toMatch(/\/en\/templates$/);
    expect(langs["x-default"]).toMatch(/\/ar\/templates$/);
  });

  it("meta description leads with organizer core, pure per language (REC-1 P1-A)", () => {
    expect(en.metaDescription.startsWith("For celebrations and the people who run them")).toBe(true);
    expect(ar.metaDescription.startsWith("للمناسبات واللي بيديروها")).toBe(true);
    expect(ar.metaDescription).not.toMatch(/[A-Za-z]{4,}/);
    // Title/tagline too: same promise as the landing H1.
    expect(en.tagline).toBe("One night, from the invitation to the door.");
    expect(ar.tagline).toBe("ليلة واحدة، من الدعوة لحد الباب.");
  });

  it("middleware rewrites prefixed, redirects unprefixed, never touches guest/door", () => {
    const mw = readFileSync("src/middleware.ts", "utf8");
    expect(mw).toContain("parsePrefixedPublicPath");
    expect(mw).toContain("NextResponse.redirect");
    expect(mw).toContain("307");
    expect(mw).toContain("no-store");
    expect(mw).toContain("Vary");
    expect(mw).not.toContain("cookies.set");
  });

  it("language toggle navigates to the twin prefixed URL on public pages", () => {
    const src = readFileSync("src/components/LanguageProvider.tsx", "utf8");
    expect(src).toContain("parsePrefixedPublicPath");
    expect(src).toContain("router.push");
  });

  it("sitemap lists both language URLs per public path, robots allows them", () => {
    const sm = readFileSync("src/app/sitemap.ts", "utf8");
    expect(sm).toContain("langUrl");
    expect(sm).toContain("\"ar\"");
    expect(sm).toContain("\"en\"");
    const rb = readFileSync("src/app/robots.ts", "utf8");
    expect(rb).toContain("prefixedPublicPath");
  });

  it("CSP hash spike instrument exists and live CSP stays nonce-based", () => {
    const mw = readFileSync("src/middleware.ts", "utf8");
    expect(mw).toContain("generateNonce");
    expect(mw).not.toContain("sha256-");
    expect(readFileSync("scripts/csp-hash-manifest.ts", "utf8")).toContain("hashManifestForHtml");
  });

  it("spike verdict recorded honestly; docs carry no stale referer negotiation", () => {
    const adr = readFileSync("docs/adr-public-pages-static-csp.md", "utf8");
    expect(adr).toContain("Spike verdict (2026-12-21");
    expect(adr).toContain("manifest `{}`");
    expect(adr.toLowerCase()).not.toContain("referer prefix");
    expect(readFileSync("CHANGELOG.md", "utf8").toLowerCase()).not.toContain(
      "referer prefix",
    );
  });
});
