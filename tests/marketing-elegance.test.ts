/**
 * Marketing elegance pins (system-review slice C): the public
 * face sells the whole platform truthfully in seconds —
 * sitemap/robots/llms carry public routes only (the new
 * /agent organizer surface stays private, never marketed as a
 * public page), JSON-LD invents no price/rating/review/client,
 * the Christmas Edition is discoverable in season through
 * metadata and a quiet note without narrowing the platform,
 * and the solutions index doors every world including Egypt.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import {
  DISALLOW_PATHS,
  INDEXED_PUBLIC_PATHS,
  PUBLIC_PATHS,
  llmsTxt,
  publicShareMetadata,
  solutionStructuredData,
  structuredData,
  withSeasonalMeta,
} from "@/lib/shared/seo";
import { getDict } from "@/lib/i18n";
import { SOLUTIONS, SOLUTIONS_CHROME } from "@/lib/shared/solutions";

const read = (p: string) => readFileSync(p, "utf8");
const IN_SEASON = new Date(2026, 11, 17); // 17 Dec
const OUT_SEASON = new Date(2026, 5, 17); // 17 Jun

describe("sitemap + robots — public only, no private leak", () => {
  it("sitemap is exactly the public face; /agent and samples absent", () => {
    const paths = sitemap().map((e) => new URL(e.url).pathname);
    // Transform6 (CI #454): one entry per language URL, Arabic
    // first — exactly the public face in both languages, nothing
    // unprefixed, nothing private under either prefix.
    expect(paths).toEqual(
      INDEXED_PUBLIC_PATHS.flatMap((path) => [
        `/ar${path === "/" ? "" : path}`,
        `/en${path === "/" ? "" : path}`,
      ]),
    );
    for (const p of paths) {
      expect(p).toMatch(/^\/(ar|en)(\/|$)/);
      expect(p.replace(/^\/(ar|en)/, "")).not.toMatch(
        /^\/(agent|invite|door|checkin|events|home|operator|team|halls|api)/,
      );
      expect(p).not.toContain("/sample");
    }
    expect(paths).toContain("/ar/solutions/egypt/henna");
    expect(paths).toContain("/en/solutions/egypt/henna");
  });

  it("every crawler group disallows /agent; canonical host is the live one", () => {
    expect(DISALLOW_PATHS).toContain("/agent");
    for (const e of sitemap()) {
      expect(e.url.startsWith("https://seat-invitation.vercel.app")).toBe(true);
    }
    expect(robots().sitemap).toBe(
      "https://seat-invitation.vercel.app/sitemap.xml",
    );
  });
});

describe("llms.txt — assistant + season, truthfully, no private URL", () => {
  const text = llmsTxt();
  it("names the assistant as private, approval-bound, never sending", () => {
    expect(text).toContain("Organizer assistant");
    expect(text).toContain("nothing applies until the organizer");
    expect(text).toContain("It never sends anything");
    expect(text).not.toContain("seat-invitation.vercel.app/agent");
  });
  it("names the Christmas Edition as seasonal, not the product", () => {
    expect(text).toContain("Christmas Edition (Winter Arch)");
    expect(text).toContain("mid-November to");
    expect(text).toContain("not a separate");
    expect(text).not.toMatch(/\$ ?\d|per month|limited|hurry/i); // EGP founding amounts allowed since 2026-12-22, never final-forever
  });
});

describe("seasonal metadata — in season only, both languages pure", () => {
  it("appends the edition in season; byte-identical out of season", () => {
    const base = SOLUTIONS.weddings.copy.en.metaDescription;
    expect(withSeasonalMeta(base, "en", OUT_SEASON)).toBe(base);
    const seasonal = withSeasonalMeta(base, "en", IN_SEASON);
    expect(seasonal.startsWith(base)).toBe(true);
    expect(seasonal).toContain("Christmas Edition");
    expect(seasonal).not.toMatch(/[؀-ۿ]/); // EN purity
  });
  it("Arabic seasonal line carries no Latin beyond allowed brands", () => {
    const base = SOLUTIONS.companies.copy.ar.metaDescription;
    const seasonal = withSeasonalMeta(base, "ar", IN_SEASON);
    expect(seasonal).toContain("إصدار الكريسماس");
    expect(seasonal.slice(base.length)).not.toMatch(/[A-Za-z]/);
    expect(withSeasonalMeta(base, "ar", OUT_SEASON)).toBe(base);
  });
  it("only index/weddings/companies metadata is seasonal", () => {
    expect(read("src/app/solutions/page.tsx")).toContain("withSeasonalMeta");
    const slug = read("src/app/solutions/[slug]/page.tsx");
    expect(slug).toContain('slug === "weddings" || slug === "companies"');
    expect(read("src/app/solutions/egypt/page.tsx"))
      .not.toContain("withSeasonalMeta");
  });
});

describe("structured data — nothing invented", () => {
  it("root + solution graphs carry no price/rating/review/offer", () => {
    const root = JSON.stringify(
      structuredData("en", getDict("en"), getDict("ar").brand),
    );
    const sol = JSON.stringify(
      solutionStructuredData(
        "/solutions/weddings", "en", SOLUTIONS.weddings.copy.en,
        { home: SOLUTIONS_CHROME.en.home, solutions: SOLUTIONS_CHROME.en.solutions },
      ),
    );
    for (const json of [root, sol]) {
      for (const banned of [
        "offers", "price", "aggregateRating", "review", "sameAs",
      ]) {
        expect(json).not.toContain(`"${banned}"`);
      }
    }
  });
});

describe("solutions coherence — every door, one gold step", () => {
  it("index doors Egypt as a card and lists it in the ItemList", () => {
    const page = read("src/app/solutions/page.tsx");
    expect(page).toContain("EGYPT_OCCASIONS_INDEX[lang].title");
    expect(page).toContain("path: EGYPT_OCCASIONS_PATH");
    expect(page).toContain('current="index"');
    expect(page).not.toContain("btn-primary"); // choosing is the step
  });
  it("seasonal note is quiet, in-season, weddings/companies only", () => {
    const view = read("src/app/solutions/SolutionView.tsx");
    expect(view).toContain("winterEditionInSeason()");
    expect(view).toContain(
      'solution.slug === "weddings" || solution.slug === "companies"',
    );
    const note = view.slice(view.indexOf("SeasonalEditionNote"));
    expect(note.slice(0, note.indexOf("export default")))
      .not.toContain("btn-primary");
    // The one gold CTA of the world page is untouched.
    expect(view.match(/btn-primary/g)).toHaveLength(1);
  });
  it("footer never links the page it sits on", () => {
    const view = read("src/app/solutions/SolutionView.tsx");
    expect(view).toContain('current !== "egypt"');
    expect(read("src/app/solutions/egypt/page.tsx"))
      .toContain('current="egypt"');
  });
  it("egypt cards offer the real invitation, like the index cards", () => {
    const page = read("src/app/solutions/egypt/page.tsx");
    expect(page).toContain("sampleHrefFor(LOCAL_SOLUTIONS[slug].sample, lang)");
    expect(page).toContain("previewLabel");
  });
  it("every public solution page declares title/description/OG/canonical", () => {
    for (const f of [
      "src/app/solutions/page.tsx",
      "src/app/solutions/[slug]/page.tsx",
      "src/app/solutions/egypt/page.tsx",
      "src/app/solutions/egypt/[occasion]/page.tsx",
    ]) {
      const src = read(f);
      // Market-prep 2026-12-22: OG/Twitter come from the one
      // publicShareMetadata helper (a page-level partial
      // openGraph silently dropped the seal image) — every
      // page spreads it; its card is pinned below by value.
      for (const key of [
        "generateMetadata", "title", "description",
        "alternatesFor", "...publicShareMetadata(",
      ]) {
        expect(src, `${f} missing ${key}`).toContain(key);
      }
    }
    const card = publicShareMetadata("en", "Brand", "Title", "Desc");
    expect(card.openGraph).toMatchObject({
      title: "Title", description: "Desc",
      images: [{ url: "/og-seal.png", width: 1200, height: 630 }],
    });
    expect(card.twitter).toMatchObject({
      card: "summary_large_image", images: ["/og-seal.png"],
    });
  });
});
