import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;
/** Body of the first rule for an exact selector. */
const rule = (css: string, sel: string) => {
  const i = css.indexOf(`${sel} {`);
  expect(i, sel).toBeGreaterThan(-1);
  return css.slice(i, css.indexOf("}", i));
};

/**
 * Check7-C — Christmas band interruption audit (Waheed gate).
 * Before: the band split organizer value from how-to-start, its
 * foil-fill CTA was a second gold primary bigger than the nav's
 * (the one-gold test only counted the btn-gold class name), its
 * heading outgrew every section title, its top gap was the
 * page's largest void, and a Weddings secondary repeated a door
 * already in the nav + persona cards while narrowing the
 * edition to weddings. After: edition closes the core story,
 * foil is the ~10% hairline/star/eyebrow accent (60-30-10),
 * one distinct element (the arch), one next step, choice diet,
 * emotion (scene/snow/candlelight) before mechanics (the note).
 * No new copy, no price/lock claims, bear absent and nameless.
 */
describe("christmas band is an edition, not an interruption", () => {
  const page = read("src/app/page.tsx");
  const band = read("src/components/design/ChristmasEdition.tsx");
  const css = read("src/app/identity.css");

  it("core story completes before the season invites", () => {
    const at = (n: string) => page.indexOf(n);
    expect(at("<PersonaCards")).toBeLessThan(at("<OrganizerBand"));
    expect(at("<OrganizerBand")).toBeLessThan(at("<SelfServeJourney"));
    expect(at("<SelfServeJourney")).toBeLessThan(at("<ChristmasEdition"));
    expect(at("<OccasionsDoor")).toBeLessThan(at("<ChristmasEdition")); // judged: season closes
    expect(count(page, "<ChristmasEdition")).toBe(1);
  });

  it("exactly one gold fill on the landing: the nav primary", () => {
    expect(count(page, "btn-gold")).toBe(1); // leap: gold in hero
    expect(page).toContain("data-landing-primary"); // leap: hero primary
    // The band + ribbon CTAs carry no foil/gold fill any more.
    for (const sel of [".xmas-cta", ".edition-ribbon-cta"]) {
      const body = rule(css, sel);
      expect(body).not.toContain("foil-gradient");
      expect(body).toContain("color: var(--xmas-ink)");
      expect(body).toContain("color-mix(in srgb, var(--foil-3) 55%");
    }
    expect(css).not.toContain(".xmas-cta::after"); // no sheen sweep
  });

  it("one next step: no duplicate weddings door in the band", () => {
    expect(count(band, "data-christmas-cta")).toBe(1);
    expect(band).not.toContain("personaWeddingsTitle");
    expect(band).not.toContain("xmas-secondary");
    expect(css).not.toContain("xmas-secondary"); // dead rules removed
    expect(band).toContain("/templates/sample/wedding?design=winter-arch");
  });

  it("band weight matches the page rhythm, title at section scale", () => {
    expect(rule(css, ".xmas-band")).toContain("margin-top: clamp(4rem, 10vw, 5rem)");
    expect(rule(css, ".xmas-title")).toContain("font-size: var(--ds-section)");
  });

  it("calm motion: fewer flakes, no scene push-in, reduced-motion stills it", () => {
    expect(band).toContain("Array.from({ length: 18 }");
    expect(css).not.toContain("xmas-push-in");
    expect(css).toContain(".xmas-snow { display: none; }");
  });

  it("stranger ease: existing dict copy only, no invented claims", () => {
    for (const key of ["christmasEyebrow", "christmasTitle", "christmasBody", "christmasCta", "christmasNote"]) {
      expect(band).toContain(`dict.${key}`);
      expect(read("src/lib/i18n/en.ts")).toContain(`${key}:`);
      expect(read("src/lib/i18n/ar.ts")).toContain(`${key}:`);
    }
    expect(band.toLowerCase()).not.toMatch(/price|discount|free|lock|qr/);
    expect(band).not.toContain("SeatMascot");
  });
});
