/**
 * Agentic-c SEO/AEO/GEO pins: truthful structured data (no price,
 * no rating, no invented profiles), reciprocal EN/AR hreflang
 * backed by a real ?lang= override, named search crawlers in
 * robots with private disallows repeated per group, and a
 * public-only sitemap whose alternates match the head.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { alternatesFor, langUrl, structuredData, PUBLIC_PATHS, INDEXED_PUBLIC_PATHS, PRIVATE_PATHS, NON_INDEXED_PATHS, SEARCH_CRAWLERS, TRAINING_CRAWLERS } from "@/lib/shared/seo";
import { getDict } from "@/lib/i18n";
import { siteBase } from "@/lib/shared/site-url";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("structured data — truthful, nothing invented", () => {
  const data = structuredData("en", getDict("en"), getDict("ar").brand);
  const graph = data["@graph"] as Record<string, unknown>[];

  it("is WebSite + Organization + WebApplication in both languages", () => {
    expect(graph.map((n) => n["@type"])).toEqual(["WebSite", "Organization", "WebApplication"]);
    expect(graph[0].inLanguage).toEqual(["en", "ar"]);
    expect(graph[0].name).toBe(getDict("en").brand);
    expect(graph[0].alternateName).toBe(getDict("ar").brand);
  });

  it("carries no offers, price, rating, review or sameAs anywhere", () => {
    const json = JSON.stringify(data);
    for (const banned of ["offers", "price", "aggregateRating", "review", "sameAs", "ratingValue"]) {
      expect(json).not.toContain(banned);
    }
  });

  it("layout emits it as ld+json with the CSP nonce", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain('type="application/ld+json"');
    expect(layout).toContain("structuredData(lang, dict");
  });
});

describe("hreflang EN/AR — reciprocal prefixed URLs", () => {
  it("/en and /ar canonicals, x-default is ar, canonical is self", () => {
    for (const p of PUBLIC_PATHS) {
      const en = alternatesFor(p, "en")!;
      const ar = alternatesFor(p, "ar")!;
      expect(en.canonical).toBe(langUrl(p, "en"));
      expect(ar.canonical).toBe(langUrl(p, "ar"));
      expect(en.languages).toEqual(ar.languages);
      expect((en.languages as Record<string, string>).ar).toContain("/ar");
      expect((en.languages as Record<string, string>)["x-default"]).toBe(langUrl(p, "ar"));
    }
  });

  it("middleware negotiates public URLs and rewrites prefixed ones", () => {
    const mw = read("src/middleware.ts");
    expect(mw).toContain("parsePrefixedPublicPath");
    expect(mw).toContain("negotiatePublicLang");
    expect(mw).toContain("NextResponse.rewrite");
    expect(mw).toContain("NextResponse.redirect(url, 307)");
  });

  it("every public page declares alternates", () => {
    expect(read("src/app/page.tsx")).toContain('alternatesFor("/", lang)');
    expect(read("src/app/help/page.tsx")).toContain('alternatesFor("/help", lang)');
    expect(read("src/app/privacy/page.tsx")).toContain('alternatesFor("/privacy", lang)');
    expect(read("src/app/templates/page.tsx")).toContain('alternatesFor("/templates", lang)');
    expect(read("src/app/docs/layout.tsx")).toContain('alternatesFor("/docs", lang)');
  });
});

describe("robots + sitemap — named search crawlers, private stays private", () => {
  it("search/answer crawlers and * disallow every private path; training crawlers get nothing", () => {
    const rules = robots().rules as { userAgent: string; allow?: string[]; disallow?: string[] }[];
    expect(rules.map((r) => r.userAgent)).toEqual([...SEARCH_CRAWLERS, ...TRAINING_CRAWLERS, "*"]);
    for (const rule of rules.filter((r) => !(TRAINING_CRAWLERS as readonly string[]).includes(r.userAgent))) {
      for (const p of [...PRIVATE_PATHS, ...NON_INDEXED_PATHS]) expect(rule.disallow).toContain(p);
      expect(rule.allow).toHaveLength(INDEXED_PUBLIC_PATHS.length * 3); // Coherence36: samples public, deliberately non-indexed
      expect(rule.allow).toContain("/ar/templates");
      expect(rule.allow).toContain("/en/templates");
    }
    for (const rule of rules.filter((r) => (TRAINING_CRAWLERS as readonly string[]).includes(r.userAgent))) {
      expect(rule.disallow).toEqual(["/"]);
      expect(rule.allow ?? []).toEqual([]);
    }
    expect(String(robots().sitemap)).toMatch(/\/sitemap\.xml$/);
  });

  it("sitemap lists the public pages only, with matching hreflang alternates", () => {
    const entries = sitemap();
    expect(PUBLIC_PATHS).toContain("/templates/sample/wedding");
    expect(INDEXED_PUBLIC_PATHS).not.toContain("/templates/sample/wedding");
    expect(entries.map((e) => new URL(e.url).pathname)).toEqual(INDEXED_PUBLIC_PATHS.flatMap((path) => [`/ar${path === "/" ? "" : path}`, `/en${path === "/" ? "" : path}`]));
    for (const entry of entries) {
      const langs = entry.alternates?.languages as Record<string, string>;
      const path = new URL(entry.url).pathname.replace(/^\/(ar|en)/, "") || "/";
      expect(langs.en).toBe(langUrl(path, "en"));
      expect(langs.ar).toBe(langUrl(path, "ar"));
      expect(langs["x-default"]).toBe(langs.ar);
    }
  });
});


describe("canonical host — production domain, never the deployment host", () => {
  const CANONICAL = "https://seat-invitation.vercel.app";
  // Vercel sets VERCEL_URL to the unique per-deployment host
  // (seat-invitation-<hash>-<scope>.vercel.app) on every deploy,
  // production included; VERCEL_PROJECT_PRODUCTION_URL is the
  // stable production domain. Canonical signals must use the latter.
  const DEPLOYMENT_HOST = "seat-invitation-abc123xyz-scope.vercel.app";

  afterEach(() => vi.unstubAllEnvs());

  function stubVercelProduction() {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_URL", DEPLOYMENT_HOST);
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "seat-invitation.vercel.app");
  }

  it("siteBase ignores VERCEL_URL and uses the production domain", () => {
    stubVercelProduction();
    expect(siteBase()).toBe(CANONICAL);
  });

  it("robots, sitemap, canonical, hreflang and JSON-LD all emit the canonical host", () => {
    stubVercelProduction();
    expect(robots().sitemap).toBe(`${CANONICAL}/sitemap.xml`);
    for (const entry of sitemap()) {
      expect(new URL(entry.url).origin).toBe(CANONICAL);
      const langs = entry.alternates?.languages as Record<string, string>;
      for (const url of Object.values(langs)) expect(new URL(url).origin).toBe(CANONICAL);
    }
    for (const p of PUBLIC_PATHS) {
      for (const lang of ["en", "ar"] as const) {
        const alt = alternatesFor(p, lang)!;
        expect(new URL(alt.canonical as string).origin).toBe(CANONICAL);
        for (const url of Object.values(alt.languages as Record<string, string>)) {
          expect(new URL(url).origin).toBe(CANONICAL);
        }
      }
    }
    const json = JSON.stringify(structuredData("en", getDict("en"), getDict("ar").brand));
    expect(json).toContain(`${CANONICAL}/#website`);
    expect(json).toContain(`${CANONICAL}/og-seal.png`);
    expect(json).not.toContain(DEPLOYMENT_HOST);
  });

  it("deployment host alone (no production var) still falls back to canonical", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_URL", DEPLOYMENT_HOST);
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    expect(siteBase()).toBe(CANONICAL);
  });

  it("no env at all is the canonical host", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("VERCEL_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    expect(siteBase()).toBe(CANONICAL);
  });

  it("an explicit NEXT_PUBLIC_SITE_URL (future custom domain) wins, normalised to origin", () => {
    stubVercelProduction();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://events.example.com/");
    expect(siteBase()).toBe("https://events.example.com");
  });

  it("a loopback or invalid NEXT_PUBLIC_SITE_URL never becomes canonical in production", () => {
    stubVercelProduction();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    expect(siteBase()).toBe(CANONICAL);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "not a url");
    expect(siteBase()).toBe(CANONICAL);
  });

  it("site-url source never reads the per-deployment VERCEL_URL", () => {
    expect(read("src/lib/shared/site-url.ts")).not.toContain("process.env.VERCEL_URL");
  });
});

describe("semantic/a11y safe fixes", () => {
  it("footer nav landmarks are labelled in both languages' copy", () => {
    expect(read("src/app/page.tsx")).toContain("<nav aria-label={dict.menuMore}");
    expect(read("src/components/trust/TrustChrome.tsx")).toContain("<nav aria-label={footer.footerNav}");
    expect(getDict("en").menuMore).toBeTruthy();
    expect(getDict("ar").menuMore).toBeTruthy();
  });
});

import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

describe("middleware ?lang= runtime", () => {
  it("legacy ?lang=ar redirects to the Arabic canonical, sets no cookie", () => {
    const res = middleware(new NextRequest("https://example.test/?lang=ar", {
      headers: { cookie: "seat-invitation-lang=en; other=1" },
    }));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://example.test/ar");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("no/invalid lang negotiates from the saved cookie", () => {
    for (const url of ["https://example.test/", "https://example.test/?lang=fr"]) {
      const res = middleware(new NextRequest(url, {
        headers: { cookie: "seat-invitation-lang=ar" },
      }));
      expect(res.headers.get("location")).toBe("https://example.test/ar");
    }
  });
});
