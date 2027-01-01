/**
 * Agentic3-c solution pages pins: each persona world is a real,
 * discoverable page (sitemap + robots allow, reciprocal EN/AR
 * hreflang, self-canonical), its JSON-LD mirrors only visible
 * copy with nothing invented (no price/rating/review/address),
 * private surfaces stay disallowed, copy holds EN/AR purity
 * under the same rule the dictionary suite enforces, and each
 * page keeps one gold next step into its own world.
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
  PRIVATE_PATHS,
  INDEXED_PUBLIC_PATHS,
  PUBLIC_PATHS,
  SEARCH_CRAWLERS,
  TRAINING_CRAWLERS,
  SOLUTION_PATHS,
} from "@/lib/shared/seo";
import {
  SOLUTIONS,
  SOLUTIONS_CHROME,
  SOLUTIONS_INDEX,
  SOLUTION_SLUGS,
} from "@/lib/shared/solutions";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const exists = (p: string) => fs.existsSync(path.join(process.cwd(), p));

describe("routes exist and are discoverable", () => {
  it("index + one route per world, slugs and seo paths agree", () => {
    expect(exists("src/app/solutions/page.tsx")).toBe(true);
    expect(exists("src/app/solutions/[slug]/page.tsx")).toBe(true);
    expect(SOLUTION_SLUGS).toEqual(["weddings", "companies", "conferences", "venues"]);
    expect([...SOLUTION_PATHS]).toEqual([
      "/solutions",
      ...SOLUTION_SLUGS.map((slug) => SOLUTIONS[slug].path),
    ]);
    for (const slug of SOLUTION_SLUGS) {
      expect(SOLUTIONS[slug].path).toBe(`/solutions/${slug}`);
      expect(PUBLIC_PATHS).toContain(SOLUTIONS[slug].path);
    }
  });

  it("sitemap lists every solution page with reciprocal hreflang", () => {
    const entries = sitemap();
    expect(entries.map((e) => new URL(e.url).pathname)).toEqual(INDEXED_PUBLIC_PATHS.flatMap((path) => [`/ar${path === "/" ? "" : path}`, `/en${path === "/" ? "" : path}`]));
    for (const p of SOLUTION_PATHS) {
      const entry = entries.find((e) => new URL(e.url).pathname === `/ar${p}`)!;
      const langs = entry.alternates?.languages as Record<string, string>;
      expect(langs.en).toBe(langUrl(p, "en"));
      expect(langs.ar).toBe(langUrl(p, "ar"));
      expect(langs["x-default"]).toBe(langs.ar);
      expect(entry.priority).toBeUndefined(); // priority/changeFrequency removed: engines ignore both
    }
  });

  it("canonical is self in the served language; hreflang sets match", () => {
    for (const p of SOLUTION_PATHS) {
      const en = alternatesFor(p, "en")!;
      const ar = alternatesFor(p, "ar")!;
      expect(en.canonical).toBe(langUrl(p, "en"));
      expect(ar.canonical).toBe(langUrl(p, "ar"));
      expect(en.languages).toEqual(ar.languages);
    }
  });

  it("robots allows solutions for every named crawler, private stays private", () => {
    const rules = robots().rules as { userAgent: string; allow?: string[]; disallow?: string[] }[];
    expect(rules.map((r) => r.userAgent)).toEqual([...SEARCH_CRAWLERS, ...TRAINING_CRAWLERS, "*"]);
    for (const rule of rules.filter((r) => !(TRAINING_CRAWLERS as readonly string[]).includes(r.userAgent))) {
      for (const p of SOLUTION_PATHS) expect(rule.allow).toContain(p);
      for (const p of PRIVATE_PATHS) {
        expect(rule.disallow).toContain(p);
        expect(rule.allow).not.toContain(p);
      }
    }
    // No solution path is shadowed by a private disallow prefix.
    for (const p of SOLUTION_PATHS) {
      for (const priv of PRIVATE_PATHS) expect(p.startsWith(priv)).toBe(false);
    }
  });

  it("pages declare alternates and emit ld+json with the nonce", () => {
    const slug = read("src/app/solutions/[slug]/page.tsx");
    expect(slug).toContain("alternatesFor(solution.path, lang)");
    expect(slug).toContain('type="application/ld+json"');
    expect(slug).toContain("solutionStructuredData(solution.path, lang");
    expect(slug).toContain("notFound()");
    const index = read("src/app/solutions/page.tsx");
    expect(index).toContain('alternatesFor("/solutions", lang)');
    expect(index).toContain("solutionsIndexStructuredData(");
  });
});

describe("structured data — truthful, mirrors visible copy", () => {
  it("each world: WebPage + Service + FAQPage + BreadcrumbList, both languages", () => {
    for (const slug of SOLUTION_SLUGS) {
      for (const lang of ["en", "ar"] as const) {
        const copy = SOLUTIONS[slug].copy[lang];
        const data = solutionStructuredData(SOLUTIONS[slug].path, lang, copy, {
          home: SOLUTIONS_CHROME[lang].home,
          solutions: SOLUTIONS_CHROME[lang].solutions,
        });
        const graph = data["@graph"] as Record<string, any>[];
        expect(graph.map((n) => n["@type"])).toEqual([
          "WebPage", "Service", "FAQPage", "BreadcrumbList",
        ]);
        expect(graph[0].url).toBe(langUrl(SOLUTIONS[slug].path, lang));
        expect(graph[0].name).toBe(copy.title);
        expect(graph[0].description).toBe(copy.metaDescription);
        expect(graph[1].provider).toEqual({
          "@id": "https://seat-invitation.vercel.app/#organization",
        });
        expect(graph[1].areaServed.name).toBe(lang === "ar" ? "مصر" : "Egypt");
        // FAQ schema is the visible FAQ, verbatim.
        expect(graph[2].mainEntity.map((q: any) => q.name)).toEqual(copy.faq.map((f) => f.q));
        expect(graph[2].mainEntity.map((q: any) => q.acceptedAnswer.text)).toEqual(
          copy.faq.map((f) => f.a),
        );
        expect(graph[3].itemListElement.map((c: any) => c.position)).toEqual([1, 2, 3]);
        expect(graph[3].itemListElement[2].item).toBe(langUrl(SOLUTIONS[slug].path, lang));
      }
    }
  });

  it("no invented price, rating, review, address, phone or profile anywhere", () => {
    const banned = [
      "offers", "price", "aggregateRating", "ratingValue", "review",
      "sameAs", "address", "telephone", "PostalAddress", "LocalBusiness",
    ];
    for (const slug of SOLUTION_SLUGS) {
      for (const lang of ["en", "ar"] as const) {
        const json = JSON.stringify(
          solutionStructuredData(SOLUTIONS[slug].path, lang, SOLUTIONS[slug].copy[lang], {
            home: SOLUTIONS_CHROME[lang].home,
            solutions: SOLUTIONS_CHROME[lang].solutions,
          }),
        );
        for (const word of banned) expect(json, `${slug}/${lang}`).not.toContain(word);
      }
    }
    const indexJson = JSON.stringify(
      solutionsIndexStructuredData(
        "en",
        SOLUTIONS_INDEX.en,
        { home: "Home", solutions: "Solutions" },
        SOLUTION_SLUGS.map((slug) => ({
          name: SOLUTIONS[slug].copy.en.eyebrow,
          path: SOLUTIONS[slug].path,
        })),
      ),
    );
    for (const word of banned) expect(indexJson).not.toContain(word);
    expect(indexJson).toContain("ItemList");
  });

  it("copy claims no price, testimonial, client count or fake contact", () => {
    const all = JSON.stringify({ SOLUTIONS, SOLUTIONS_INDEX, SOLUTIONS_CHROME });
    expect(all).not.toMatch(/\$\s?\d|EGP|جنيه|free trial|testimonial|trusted by/i);
    expect(all).not.toMatch(/\+20|01[0-9]{9}|@gmail|street|شارع/i);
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
    for (const slug of SOLUTION_SLUGS) {
      for (const s of strings(SOLUTIONS[slug].copy.en)) {
        expect(s, `en ${slug}`).not.toMatch(ARABIC);
      }
      for (const s of strings(SOLUTIONS[slug].copy.ar)) {
        expect(s.replace(/\bQR\b/g, ""), `ar ${slug}: ${s}`).not.toMatch(LATIN);
        expect(s, `ar ${slug}`).toMatch(ARABIC);
      }
    }
    for (const s of strings(SOLUTIONS_INDEX.en)) expect(s).not.toMatch(ARABIC);
    for (const s of strings(SOLUTIONS_INDEX.ar)) {
      expect(s.replace(/\bQR\b/g, "")).not.toMatch(LATIN);
    }
    for (const s of strings(SOLUTIONS_CHROME.en)) expect(s).not.toMatch(ARABIC);
    for (const s of strings(SOLUTIONS_CHROME.ar)) expect(s).not.toMatch(LATIN);
  });

  it("both languages are first-class: same shape, real meta, Egypt named honestly", () => {
    for (const slug of SOLUTION_SLUGS) {
      const { en, ar } = SOLUTIONS[slug].copy;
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
    // Distinct titles/descriptions per world — no renamed template.
    const titles = SOLUTION_SLUGS.map((s) => SOLUTIONS[s].copy.en.metaTitle);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("persona-true: wedding default is confirmation, sending is never automatic", () => {
    const wedding = JSON.stringify(SOLUTIONS.weddings.copy.en).toLowerCase();
    expect(wedding).toContain("confirmation only");
    expect(wedding).toContain("one link");
    for (const slug of SOLUTION_SLUGS) {
      const en = JSON.stringify(SOLUTIONS[slug].copy.en).toLowerCase();
      expect(en).not.toContain("we send");
      expect(en).not.toContain("automatically sent");
      expect(en).toMatch(/yourself|themselves/);
    }
  });
});

describe("one next step, own world, internal linking", () => {
  it("each CTA leads into its own persona door; venues into my halls", () => {
    expect(SOLUTIONS.weddings.ctaHref).toBe("/templates?persona=weddings");
    expect(SOLUTIONS.companies.ctaHref).toBe("/templates?persona=companies");
    expect(SOLUTIONS.conferences.ctaHref).toBe("/templates?persona=conferences");
    expect(SOLUTIONS.venues.ctaHref).toBe("/home#my-halls");
    expect(SOLUTIONS.venues.persona).toBe("halls");
  });

  it("view: one vivid CTA, own photo band, labelled landmarks, h2/h3 order", () => {
    const view = read("src/app/solutions/SolutionView.tsx");
    // Design40: btn-primary alias deleted, true name btn-primary.
    expect(view.split("btn-primary").length - 1).toBe(1);
    expect(view.match(/btn-primary/g)).toHaveLength(1); // one vivid CTA
    expect(view).toContain("TemplateWorldPreview"); // Coherence36 catalogue depiction
    expect(view).toContain("<main");
    expect(view).toContain("aria-label={labels.solutions}");
    expect(view).toContain("aria-label={labels.otherWorlds}");
    expect(view).toContain("<h2");
    expect(view).toContain("<h3");
    expect(view.split("<h1").length - 1).toBe(1); // Detail30: public masthead owns the one h1
    const index = read("src/app/solutions/page.tsx");
    expect(index).not.toContain("btn-primary"); // choosing a world is the step
    expect(index).not.toContain("btn-primary");
    expect(index).toContain("<main");
  });

  it("landing + templates link quietly, landing keeps exactly one vivid step", () => {
    const landing = read("src/app/page.tsx") + read("src/components/design/TwoFaceArtefact.tsx"); // Design40: gold CTA in artefact component
    // Coherence36: one header nav (templates/solutions/pricing)
    // on every public page; worlds live on /solutions + entrances.
    expect(read("src/components/design/PublicHeader.tsx")).toContain('"/solutions"');
    expect(landing).toContain("sys-link"); // Design40 tertiary link
    expect(landing.split("btn-primary").length - 1).toBe(1); // artefact primary, design/ owner renames at union
    const templates = read("src/app/templates/page.tsx");
    // S3: solutions wall left the gallery; one quiet organizing entrance.
    expect(templates).toContain('data-organizing-entrance');
    expect(templates).toContain("sys-link"); // Design40 tertiary link
  });
});
