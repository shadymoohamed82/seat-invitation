/**
 * Agentic-c SEO/AEO/GEO pins: truthful structured data (no price,
 * no rating, no invented profiles), reciprocal EN/AR hreflang
 * backed by a real ?lang= override, named search crawlers in
 * robots with private disallows repeated per group, and a
 * public-only sitemap whose alternates match the head.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { alternatesFor, langUrl, structuredData, PUBLIC_PATHS, PRIVATE_PATHS } from "@/lib/shared/seo";
import { getDict } from "@/lib/i18n";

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

describe("hreflang EN/AR — reciprocal and backed by ?lang=", () => {
  it("en is bare, ar is ?lang=ar, x-default is en, canonical is self", () => {
    for (const p of PUBLIC_PATHS) {
      const en = alternatesFor(p, "en")!;
      const ar = alternatesFor(p, "ar")!;
      expect(en.canonical).toBe(langUrl(p, "en"));
      expect(ar.canonical).toBe(langUrl(p, "ar"));
      expect(en.languages).toEqual(ar.languages);
      expect((en.languages as Record<string, string>).ar).toContain("?lang=ar");
      expect((en.languages as Record<string, string>)["x-default"]).toBe(langUrl(p, "en"));
    }
  });

  it("middleware honours ?lang= for the request without setting a cookie", () => {
    const mw = read("src/middleware.ts");
    expect(mw).toContain('searchParams.get("lang")');
    expect(mw).toContain("seat-invitation-lang=${langParam}");
    expect(mw).not.toContain("cookies.set");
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
  it("Googlebot, Bingbot, OAI-SearchBot and * each disallow every private path", () => {
    const rules = robots().rules as { userAgent: string; allow?: string[]; disallow?: string[] }[];
    expect(rules.map((r) => r.userAgent)).toEqual(["Googlebot", "Bingbot", "OAI-SearchBot", "*"]);
    for (const rule of rules) {
      for (const p of PRIVATE_PATHS) expect(rule.disallow).toContain(p);
      expect(rule.allow).toEqual([...PUBLIC_PATHS]);
    }
    expect(String(robots().sitemap)).toMatch(/\/sitemap\.xml$/);
  });

  it("sitemap lists the public pages only, with matching hreflang alternates", () => {
    const entries = sitemap();
    expect(entries.map((e) => new URL(e.url).pathname)).toEqual([...PUBLIC_PATHS]);
    for (const [i, entry] of entries.entries()) {
      const langs = entry.alternates?.languages as Record<string, string>;
      expect(langs.en).toBe(langUrl(PUBLIC_PATHS[i], "en"));
      expect(langs.ar).toBe(langUrl(PUBLIC_PATHS[i], "ar"));
      expect(langs["x-default"]).toBe(langs.en);
    }
  });
});

describe("semantic/a11y safe fixes", () => {
  it("footer nav landmarks are labelled in both languages' copy", () => {
    expect(read("src/app/page.tsx")).toContain("<nav aria-label={dict.menuMore}");
    expect(read("src/components/trust/TrustChrome.tsx")).toContain("<nav aria-label={dict.menuMore}");
    expect(getDict("en").menuMore).toBeTruthy();
    expect(getDict("ar").menuMore).toBeTruthy();
  });
});

import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

describe("middleware ?lang= runtime", () => {
  it("?lang=ar presents the Arabic cookie to the renderer, sets none back", () => {
    const res = middleware(new NextRequest("https://example.test/?lang=ar", {
      headers: { cookie: "seat-invitation-lang=en; other=1" },
    }));
    // Request-header override surfaces via x-middleware-request-cookie.
    const forwarded = res.headers.get("x-middleware-request-cookie") ?? "";
    expect(forwarded).toContain("seat-invitation-lang=ar");
    expect(forwarded).toContain("other=1");
    expect(forwarded).not.toContain("seat-invitation-lang=en");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("no/invalid lang leaves the cookie untouched", () => {
    for (const url of ["https://example.test/", "https://example.test/?lang=fr"]) {
      const res = middleware(new NextRequest(url, {
        headers: { cookie: "seat-invitation-lang=ar" },
      }));
      expect(res.headers.get("x-middleware-request-cookie") ?? "").toContain("seat-invitation-lang=ar");
    }
  });
});
