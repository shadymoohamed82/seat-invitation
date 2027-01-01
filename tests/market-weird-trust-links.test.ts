/**
 * Market-facing weirdness (2026-12-17): a stranger ready to buy
 * must find trust (help/privacy) and an honest cost answer on the
 * surfaces where they decide — the template gallery and its live
 * samples had no help/privacy door at all, and /help never said
 * what starting costs (the refund principle implied paid events
 * with no cost answer above it). No invented claims, no dead
 * market links, and the launch checklist separates what only
 * Shady can decide from engineering.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

const MARKET_FILES = [
  "src/app/page.tsx",
  "src/app/solutions/page.tsx",
  "src/app/solutions/SolutionView.tsx",
  "src/app/solutions/egypt/page.tsx",
  "src/app/templates/page.tsx",
  "src/app/templates/sample/[key]/page.tsx",
  "src/app/help/page.tsx",
  "src/app/privacy/page.tsx",
  "src/components/trust/TrustChrome.tsx",
  // Simplify1: dead door components deleted from market surfaces.
  "src/components/SelfServeJourney.tsx",
  "src/lib/shared/solutions.ts",
  "src/lib/shared/local-solutions.ts",
  "src/lib/shared/persona-front-door.ts",
];

describe("trust doors where a stranger decides", () => {
  it("template gallery and live sample link help + privacy", () => {
    for (const p of [
      "src/app/templates/page.tsx",
      "src/app/templates/sample/[key]/page.tsx",
    ]) {
      // Gallery delegates to the ONE PublicFooter; the sample's
      // slim bar carries the same help/privacy doors below the art.
      if (p.includes("sample")) expect(read(p), p).toContain("data-sample-honesty");
      else expect(read(p), p).toContain("<PublicFooter");
      const src = read(p) + read("src/components/design/PublicFooter.tsx");
      expect(src, p).toContain('localizedHref("/help", lang)');
      expect(src, p).toContain('localizedHref("/privacy", lang)');
      expect(src, p).toContain("trustFooterHelp");
      expect(src, p).toContain("trustFooterPrivacy");
    }
  });

  it("help answers what starting costs + approved refund terms, honestly", () => {
    const src = read("src/app/help/page.tsx");
    expect(src).toContain("pricePreviewTitle");
    expect(src).toContain("journeyStepStartWhat");
    expect(src).toContain("RefundTerms");
  });
});

describe("no invented market claims", () => {
  it("solution copy claims no price, client, rating or scarcity", () => {
    for (const p of [
      "src/lib/shared/solutions.ts",
      "src/lib/shared/local-solutions.ts",
    ]) {
      const src = read(p);
      // Strip the header comment that names the truth rules.
      const body = src.slice(src.indexOf("*/") + 2);
      expect(body, p).not.toMatch(
        /\$\d|testimonial|trusted by|limited time|only \d+ (spots|left)|★|\b\d+\.\d\/5\b/i,
      );
    }
  });

  it("market surfaces carry no placeholder or lorem copy", () => {
    for (const p of MARKET_FILES) {
      expect(read(p), p).not.toMatch(/lorem ipsum|coming soon|under construction/i);
    }
  });
});

describe("market links resolve", () => {
  it("every static internal href names a real route", () => {
    const routes: string[] = [];
    const walk = (dir: string, prefix: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) {
          if (e.name === "api" || e.name.startsWith("_")) continue;
          walk(join(dir, e.name), `${prefix}/${e.name}`);
        } else if (e.name === "page.tsx") {
          routes.push(prefix || "/");
        }
      }
    };
    walk("src/app", "");
    const matches = (href: string) => {
      const path = href.split(/[?#]/)[0] || "/";
      return routes.some((r) => {
        const rp = r.split("/");
        const hp = path.split("/");
        return (
          rp.length === hp.length &&
          rp.every((seg, i) => seg.startsWith("[") || seg === hp[i])
        );
      });
    };
    const dead: string[] = [];
    for (const p of MARKET_FILES) {
      for (const m of read(p).matchAll(/["`](\/[^"`\s${]*)["`]/g)) {
        const href = m[1];
        if (href.startsWith("/og-") || href === "/") continue;
        if (!matches(href)) dead.push(`${href} in ${p}`);
      }
    }
    expect(dead).toEqual([]);
  });
});

describe("launch checklist", () => {
  it("docs/market-readiness.md separates done / we-finish / only-Shady", () => {
    expect(existsSync("docs/market-readiness.md")).toBe(true);
    const doc = read("docs/market-readiness.md");
    for (const needle of [
      "## Done",
      "## We finish",
      "## Only Shady",
      "pricing",
      "domain",
      "passkey",
      "R2",
      "support contact",
      "RSVP",
    ]) {
      expect(doc.toLowerCase(), needle).toContain(needle.toLowerCase());
    }
    // No invented proof in the checklist either.
    expect(doc).not.toMatch(/trusted by \d|★|\b\d+\.\d\/5\b/i);
  });
});
