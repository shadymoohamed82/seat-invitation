/**
 * Agentic5-c Egyptian local SEO pins: engagement / katb kitab /
 * henna are real, discoverable pages (sitemap + robots allow,
 * reciprocal EN/AR hreflang, self-canonical), JSON-LD mirrors
 * only visible copy with nothing invented (no price / rating /
 * review / address / phone / city presence), copy holds EN/AR
 * purity and persona truth (confirmation-only, one link, sending
 * never automatic), each page keeps one gold step into its own
 * starter, and the i18n dictionaries stay at their exact caps.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import {
  alternatesFor,
  langUrl,
  solutionStructuredData,
  solutionsIndexStructuredData,
  LOCAL_SOLUTION_PATHS,
  PRIVATE_PATHS,
  INDEXED_PUBLIC_PATHS,
  PUBLIC_PATHS,
  SEARCH_CRAWLERS,
  TRAINING_CRAWLERS,
} from "@/lib/shared/seo";
import { SOLUTIONS, SOLUTIONS_CHROME } from "@/lib/shared/solutions";
import {
  EGYPT_OCCASIONS_INDEX,
  EGYPT_OCCASIONS_PATH,
  LOCAL_SOLUTIONS,
  LOCAL_SOLUTION_SLUGS,
} from "@/lib/shared/local-solutions";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const exists = (p: string) => fs.existsSync(path.join(process.cwd(), p));

describe("routes exist and are discoverable", () => {
  it("index + one route per occasion, slugs and seo paths agree", () => {
    expect(exists("src/app/solutions/egypt/page.tsx")).toBe(true);
    expect(exists("src/app/solutions/egypt/[occasion]/page.tsx")).toBe(true);
    expect(LOCAL_SOLUTION_SLUGS).toEqual(["engagement", "katb-kitab", "henna"]);
    expect([...LOCAL_SOLUTION_PATHS]).toEqual([
      EGYPT_OCCASIONS_PATH,
      ...LOCAL_SOLUTION_SLUGS.map((slug) => LOCAL_SOLUTIONS[slug].path),
    ]);
    for (const slug of LOCAL_SOLUTION_SLUGS) {
      expect(LOCAL_SOLUTIONS[slug].path).toBe(`/solutions/egypt/${slug}`);
      expect(PUBLIC_PATHS).toContain(LOCAL_SOLUTIONS[slug].path);
    }
    expect(PUBLIC_PATHS).toContain(EGYPT_OCCASIONS_PATH);
  });

  it("sitemap lists every local page with reciprocal hreflang", () => {
    const entries = sitemap();
    expect(entries.map((e) => new URL(e.url).pathname)).toEqual(INDEXED_PUBLIC_PATHS.flatMap((path) => [`/ar${path === "/" ? "" : path}`, `/en${path === "/" ? "" : path}`]));
    for (const p of LOCAL_SOLUTION_PATHS) {
      const entry = entries.find((e) => new URL(e.url).pathname === `/ar${p}`)!;
      const langs = entry.alternates?.languages as Record<string, string>;
      expect(langs.en).toBe(langUrl(p, "en"));
      expect(langs.ar).toBe(langUrl(p, "ar"));
      expect(langs["x-default"]).toBe(langs.ar);
      expect(entry.priority).toBeUndefined(); // priority/changeFrequency removed: engines ignore both
    }
  });

  it("canonical is self in the served language; hreflang sets match", () => {
    for (const p of LOCAL_SOLUTION_PATHS) {
      const en = alternatesFor(p, "en")!;
      const ar = alternatesFor(p, "ar")!;
      expect(en.canonical).toBe(langUrl(p, "en"));
      expect(ar.canonical).toBe(langUrl(p, "ar"));
      expect(en.languages).toEqual(ar.languages);
    }
  });

  it("robots allows local pages for every named crawler, private stays private", () => {
    const rules = robots().rules as {
      userAgent: string;
      allow?: string[];
      disallow?: string[];
    }[];
expect(rules.map((r) => r.userAgent)).toEqual([...SEARCH_CRAWLERS, ...TRAINING_CRAWLERS, "*"]);
    for (const rule of rules.filter((r) => !(TRAINING_CRAWLERS as readonly string[]).includes(r.userAgent))) {
      for (const p of LOCAL_SOLUTION_PATHS) expect(rule.allow).toContain(p);
      for (const p of PRIVATE_PATHS) {
        expect(rule.disallow).toContain(p);
        expect(rule.allow).not.toContain(p);
      }
    }
    for (const p of LOCAL_SOLUTION_PATHS) {
      for (const priv of PRIVATE_PATHS) expect(p.startsWith(priv)).toBe(false);
    }
  });

  it("pages declare alternates and emit ld+json with the nonce", () => {
    const page = read("src/app/solutions/egypt/[occasion]/page.tsx");
    expect(page).toContain("alternatesFor(solution.path, lang)");
    expect(page).toContain('type="application/ld+json"');
    expect(page).toContain("solutionStructuredData(");
    expect(page).toContain("notFound()");
    const index = read("src/app/solutions/egypt/page.tsx");
    expect(index).toContain("alternatesFor(EGYPT_OCCASIONS_PATH, lang)");
    expect(index).toContain("solutionsIndexStructuredData(");
    expect(index).not.toContain("btn-primary"); // choosing the night is the step
  });
});

describe("structured data — truthful, mirrors visible copy", () => {
  it("each occasion: WebPage + Service + FAQPage + BreadcrumbList, both languages", () => {
    for (const slug of LOCAL_SOLUTION_SLUGS) {
      for (const lang of ["en", "ar"] as const) {
        const copy = LOCAL_SOLUTIONS[slug].copy[lang];
        const data = solutionStructuredData(
          LOCAL_SOLUTIONS[slug].path,
          lang,
          copy,
          {
            home: SOLUTIONS_CHROME[lang].home,
            solutions: SOLUTIONS_CHROME[lang].solutions,
          },
          {
            name: SOLUTIONS_CHROME[lang].egyptOccasions,
            path: EGYPT_OCCASIONS_PATH,
          },
        );
        const graph = data["@graph"] as Record<string, any>[];
        expect(graph.map((n) => n["@type"])).toEqual([
          "WebPage", "Service", "FAQPage", "BreadcrumbList",
        ]);
        expect(graph[0].url).toBe(langUrl(LOCAL_SOLUTIONS[slug].path, lang));
        expect(graph[0].name).toBe(copy.title);
        expect(graph[0].description).toBe(copy.metaDescription);
        expect(graph[1].areaServed.name).toBe(lang === "ar" ? "مصر" : "Egypt");
        expect(graph[2].mainEntity.map((q: any) => q.name)).toEqual(
          copy.faq.map((f) => f.q),
        );
        expect(
          graph[2].mainEntity.map((q: any) => q.acceptedAnswer.text),
        ).toEqual(copy.faq.map((f) => f.a));
        const crumbs = graph[3].itemListElement;
        expect(crumbs.map((c: any) => c.position)).toEqual([1, 2, 3, 4]);
        expect(crumbs[2].item).toBe(langUrl(EGYPT_OCCASIONS_PATH, lang));
        expect(crumbs[3].name).toBe(copy.eyebrow);
        const flat = JSON.stringify(data);
        expect(flat).not.toMatch(
          /offers|price|aggregateRating|review|address|telephone|sameAs/i,
        );
      }
    }
  });

  it("index: WebPage + ItemList + 3-crumb BreadcrumbList, both languages", () => {
    for (const lang of ["en", "ar"] as const) {
      const data = solutionsIndexStructuredData(
        lang,
        EGYPT_OCCASIONS_INDEX[lang],
        {
          home: SOLUTIONS_CHROME[lang].home,
          solutions: SOLUTIONS_CHROME[lang].solutions,
        },
        LOCAL_SOLUTION_SLUGS.map((slug) => ({
          name: LOCAL_SOLUTIONS[slug].copy[lang].eyebrow,
          path: LOCAL_SOLUTIONS[slug].path,
        })),
        EGYPT_OCCASIONS_PATH,
      );
      const graph = data["@graph"] as Record<string, any>[];
      expect(graph.map((n) => n["@type"])).toEqual([
        "WebPage", "ItemList", "BreadcrumbList",
      ]);
      expect(graph[0].url).toBe(langUrl(EGYPT_OCCASIONS_PATH, lang));
      expect(graph[1].itemListElement).toHaveLength(3);
      expect(graph[2].itemListElement.map((c: any) => c.position)).toEqual([1, 2, 3]);
    }
  });

  it("copy claims no price, testimonial, client, contact or city presence", () => {
    const all = JSON.stringify({ LOCAL_SOLUTIONS, EGYPT_OCCASIONS_INDEX });
    expect(all).not.toMatch(/\$\s?\d|EGP|جنيه|free trial|testimonial|trusted by/i);
    expect(all).not.toMatch(/\+20|01[0-9]{9}|@gmail|street|شارع/i);
    // No office exists in any city — no city may be claimed.
    expect(all).not.toMatch(
      /Cairo|Alexandria|Giza|Mansoura|القاهرة|الإسكندرية|الجيزة|المنصورة/i,
    );
  });
});

describe("copy — purity, parity, persona truth", () => {
  const ARABIC = /[؀-ۿ]/;
  const LATIN = /[A-Za-z]/;

  function strings(value: unknown): string[] {
    if (typeof value === "string") return [value];
    if (Array.isArray(value)) return value.flatMap(strings);
    if (value && typeof value === "object") return Object.values(value).flatMap(strings);
    return [];
  }

  it("EN copy carries no Arabic; AR copy no Latin beyond the QR code format", () => {
    for (const slug of LOCAL_SOLUTION_SLUGS) {
      for (const s of strings(LOCAL_SOLUTIONS[slug].copy.en)) {
        expect(s, `en ${slug}`).not.toMatch(ARABIC);
      }
      for (const s of strings(LOCAL_SOLUTIONS[slug].copy.ar)) {
        expect(s.replace(/\bQR\b/g, ""), `ar ${slug}: ${s}`).not.toMatch(LATIN);
        expect(s, `ar ${slug}`).toMatch(ARABIC);
      }
    }
    for (const s of strings(EGYPT_OCCASIONS_INDEX.en)) expect(s).not.toMatch(ARABIC);
    for (const s of strings(EGYPT_OCCASIONS_INDEX.ar)) {
      expect(s.replace(/\bQR\b/g, "")).not.toMatch(LATIN);
    }
  });

  it("both languages first-class: same shape, real meta, Egypt named honestly", () => {
    for (const slug of LOCAL_SOLUTION_SLUGS) {
      const { en, ar } = LOCAL_SOLUTIONS[slug].copy;
      expect(ar.sections).toHaveLength(en.sections.length);
      expect(ar.steps).toHaveLength(en.steps.length);
      expect(ar.faq).toHaveLength(en.faq.length);
      for (const copy of [en, ar]) {
        expect(copy.metaTitle.length).toBeGreaterThan(20);
        expect(copy.metaDescription.length).toBeGreaterThan(80);
        expect(copy.metaDescription.length).toBeLessThan(220);
        expect(copy.sections).toHaveLength(3);
        expect(copy.steps).toHaveLength(3);
        expect(copy.faq.length).toBeGreaterThanOrEqual(3);
      }
      expect(en.metaDescription).toContain("Egypt");
      expect(ar.metaDescription).toContain("مصر");
      expect(en.localNote).toContain("Egypt");
      expect(ar.localNote).toContain("مصر");
    }
    const titles = LOCAL_SOLUTION_SLUGS.map((s) => LOCAL_SOLUTIONS[s].copy.en.metaTitle);
    expect(new Set(titles).size).toBe(titles.length);
    const arTitles = LOCAL_SOLUTION_SLUGS.map((s) => LOCAL_SOLUTIONS[s].copy.ar.metaTitle);
    expect(new Set(arTitles).size).toBe(arTitles.length);
  });

  it("persona-true: confirmation first, one link, sending never automatic", () => {
    for (const slug of LOCAL_SOLUTION_SLUGS) {
      const en = JSON.stringify(LOCAL_SOLUTIONS[slug].copy.en).toLowerCase();
      expect(en, slug).toContain("confirmation only");
      expect(en, slug).toContain("one link");
      expect(en).not.toContain("we send");
      expect(en).not.toContain("automatically sent");
      expect(en).toMatch(/yourself/);
      // Persona purity: no other world's vocabulary on a couple night.
      expect(en).not.toMatch(/conference|annual dinner|employees|attendees/);
    }
  });

  it("separate men's/women's halls answered where couples ask it", () => {
    for (const copy of [SOLUTIONS.weddings.copy, LOCAL_SOLUTIONS["katb-kitab"].copy]) {
      expect(copy.en.faq.some((f) => f.q.includes("separate"))).toBe(true);
      expect(copy.ar.faq.some((f) => f.q.includes("منفصلين"))).toBe(true);
      expect(copy.en.faq).toHaveLength(copy.ar.faq.length);
    }
  });
});

describe("one next step, own world, internal linking", () => {
  it("each CTA starts creation with its own starter; own sample and world", () => {
    for (const slug of LOCAL_SOLUTION_SLUGS) {
      const local = LOCAL_SOLUTIONS[slug];
      expect(local.ctaHref).toBe(`/events/new?template=builtin-${slug}`);
      expect(local.sample).toBe(slug);
      expect(local.world).toBe(slug);
      expect(local.persona).toBe(slug);
    }
  });

  it("shared view: one gold CTA, parent breadcrumb, footer links the Egypt index", () => {
    const view = read("src/app/solutions/SolutionView.tsx");
    expect(view.split("btn-primary").length - 1).toBe(1);
    expect(view).toContain("TemplateWorldPreview");
    expect(view).toContain('localizedHref("/solutions/egypt", lang)');
    expect(view).toContain("parent");
    expect(view.split("<h1").length - 1).toBe(1); // Detail30: view owns the one h1 (PublicHeader has none)
    expect(read("src/app/solutions/[slug]/page.tsx")).not.toContain("<h1");
  });

  it("i18n dictionaries untouched at their exact caps", () => {
    expect(read("src/lib/i18n/en.ts").split("\n").length - 1).toBeLessThanOrEqual(3589) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    expect(read("src/lib/i18n/ar.ts").split("\n").length - 1).toBeLessThanOrEqual(3420) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
  });
});
