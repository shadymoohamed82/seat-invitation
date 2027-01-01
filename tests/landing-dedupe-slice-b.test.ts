import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

/**
 * Slice B — landing repetition dedupe (pages audit). Before: the
 * core doors were told three times (nav links, persona cards,
 * quiet occasions index), the company demo stood before the
 * doors, and two how-it-works strips competed (SelfServeJourney
 * 5 steps + the 4-beat homeJourney strip). After, one story:
 * emotion (masthead + arch) -> doors once -> one proof ->
 * organizer value once -> one how -> Christmas edition (season
 * gate kept) -> quiet occasions collapsed -> footer. One gold
 * CTA (nav organizer home); persona worlds pure; no new copy,
 * so EN/AR purity and no invented claims hold by construction.
 */
describe("landing: one clear story", () => {
  const page = read("src/app/page.tsx");
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  const landing = page + artefact; // Design40: hero CTA/artefact switch live in the component
  const at = (s: string) => page.indexOf(s);

  it("order: emotion, doors once, one proof, organizer, one how, season, quiet", () => {
    // Slice 2: utilities moved to the explained footer.
    const order = [
      "<PublicHeader", // Detail30: sign-in lives in the one public header
      "data-landing-hero",
      "data-live-demo-artefact",
      "data-entrances",
      "data-utility-guest",
      "<PublicFooter", // Coherence36: one footer carries help/privacy
    ];
    expect(read("src/components/design/PublicFooter.tsx")).toContain("trustFooterHelp");
    for (const marker of order) expect(at(marker), marker).toBeGreaterThan(-1);
    for (let i = 1; i < order.length; i++) {
      expect(at(order[i - 1]), `${order[i - 1]} < ${order[i]}`).toBeLessThan(at(order[i]));
    }
    // Each told exactly once.
    for (const once of ["data-entrances", "data-live-demo-artefact"]) {
      expect(count(page, once), once).toBe(1);
    }
    expect(count(landing, "data-demo-explained")).toBe(1); // Design40 caption in artefact
  });

  it("doors once: nav carries no persona links, cards own the core four", () => {
    // Simplify1: dead door components deleted; the one telling is
    // the two entrances, persona worlds inside the gallery.
    expect(page).not.toContain("/templates?persona=");
    expect(page).toContain("data-entrances");
    expect(read("src/app/templates/page.tsx")).toContain("PERSONAS");
  });

  it("one how-it-works: SelfServeJourney only, 4-beat strip gone", () => {
    expect(page).not.toContain("homeJourney");
    expect(page).not.toContain("homeGuideTitle");
    expect(page).not.toContain("night-progress");
  });

  it("one gold CTA: band primary; no nav gold; proof secondaries quiet", () => {
    // Comprehension round: the gold nav before any explanation is
    // gone; the returning link is quiet, the band carries the one gold.
    expect(count(landing, "btn-primary")).toBe(1); // Design40: gold hero CTA in artefact
    expect(page).not.toContain("<OrganizerNav");
    expect(page).toContain('data-entrance="organizing"');
    expect(count(landing, "data-landing-primary")).toBe(1);
    // Simplify1: organizer band deleted; no second gold, no anchors.
    expect(page).not.toContain("/home#clients");
  });

  it("christmas season gate kept, edition after the core story", () => {
    const band = read("src/components/design/ChristmasEdition.tsx");
    expect(band).toContain("winterEditionInSeason()");
    expect(band).toContain("if (!winterEditionInSeason()) return null;");
    expect(page).not.toContain("<ChristmasEdition"); // S2: season edition off landing
  });

  it("no invented claims/prices introduced by the dedupe", () => {
    expect(page.toLowerCase()).not.toMatch(/discount|% off|\$\d|price:/);
  });
});
