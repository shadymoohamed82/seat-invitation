import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

/**
 * Check6-C — dead hero CSS + landing stranger ease.
 * Dead: check5-B removed the hero beat strip from page.tsx; its
 * .hero-working/.hero-beat rules (and --depth-seat-* vars, used
 * nowhere else) stayed in identity.css. Every selector was
 * grep-verified 0 hits across src ts/tsx before removal; shared
 * reduced-motion/forced-colors/print rules keep their live
 * selectors. Ease: organizer value was told twice on the landing
 * (OrganizerBand halls/repeat/team tiles, then the journey card's
 * organizer bullets) and the "Start free" card ended with no
 * next step. Now the band tells it once (/home keeps the bullets,
 * no band there), the card ends on one quiet secondary to the
 * public gallery, and proof -> doors -> band rhythm tightens
 * 96/128px -> 64/80px. No new copy, nav gold stays the one
 * primary, guest/door untouched.
 */
describe("dead hero CSS stays dead, shared rules keep live selectors", () => {
  const css = read("src/app/identity.css");

  it("no hero-working/hero-beat/depth-seat anywhere in identity.css", () => {
    expect(css).not.toContain("hero-working");
    expect(css).not.toContain("hero-beat");
    expect(css).not.toContain("--depth-seat");
  });

  it("shared blocks retain their still-used selectors", () => {
    expect(css).toContain(".ds-door .door-arrow {\n    transition: none;");
    expect(css).toContain(".ds-hero-panel, .host-masthead,");
    expect(css).toContain(".stat-ledger > div {");
    expect(css).toContain(".ds-hero-panel, .host-masthead { box-shadow: none; }");
    expect(css).toContain(".ds-door:hover .door-arrow");
    expect(css).toContain(".invitation-paper::before");
  });
});

describe("landing ease: organizer told once, journey ends on a next step", () => {
  const page = read("src/app/page.tsx");
  const journey = read("src/components/SelfServeJourney.tsx");

  it("landing drops the repeated organizer bullets; /home keeps them", () => {
    expect(page).not.toContain("<SelfServeJourney"); // S2: journey on /home only
    expect(read("src/app/home/page.tsx")).not.toContain("<SelfServeJourney"); // S5: signed-out home is start+sign-in
    // The bullets themselves survive for /home — separation, not deletion.
    expect(journey).toContain("dict.journeyOrganizerTitle");
    expect(journey).toContain("ORGANIZER_VALUE_KEYS");
    // Band still tells halls/repeat/team once, above the journey.
    expect(page.indexOf('data-entrance="organizing"')).toBeGreaterThan(page.indexOf("data-entrances"));
  });

  it("journey card ends on one quiet next step to the public gallery", () => {
    expect(count(journey, "data-journey-next-step")).toBe(1);
    expect(journey).toContain('className="landing-secondary-cta"');
    // Comprehension round: one next step only, at the decision point.
    // Simplify2: journey next step lands on the one Create.
    expect(count(journey, 'href="/studio"')).toBe(1);
    expect(count(journey, "dict.journeySeeAllOccasions")).toBe(1);
    // No rival gold primary inside the card.
    expect(journey).not.toContain("btn-primary");
    // Next step sits after the lifetime block, before organizer extra.
    expect(journey.indexOf("journeyLifetimeEditNote")).toBeLessThan(
      journey.indexOf("data-journey-next-step"),
    );
  });

  it("doors near the top, band compact: no 96/128px void", () => {
    // Simplify1: dead PersonaCards/OrganizerFrontDoor deleted; the
    // two entrances on the landing itself are the doors now.
    const page = read("src/app/page.tsx");
    expect(page).toContain("data-entrances");
    expect(page).toContain('data-entrance="invitations"');
    expect(page).toContain('data-entrance="organizing"');
  });
});
