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
  const at = (s: string) => page.indexOf(s);

  it("order: emotion, doors once, one proof, organizer, one how, season, quiet", () => {
    const order = [
      "data-returning-organizer",
      "data-landing-hero",
      "data-live-demo-artefact",
      "data-who-row",
      "<PersonaCards",
      "data-agent-band",
      "<OrganizerBand",
      "<SelfServeJourney",
      "<OccasionsDoor",
      "<ChristmasEdition",
      "trustFooterHelp",
    ];
    for (const marker of order) expect(at(marker), marker).toBeGreaterThan(-1);
    for (let i = 1; i < order.length; i++) {
      expect(at(order[i - 1]), `${order[i - 1]} < ${order[i]}`).toBeLessThan(at(order[i]));
    }
    // Each told exactly once.
    for (const once of ["<PersonaCards", "data-live-demo-artefact", "<OrganizerBand", "<SelfServeJourney", "<ChristmasEdition", "<OccasionsDoor"]) {
      expect(count(page, once), once).toBe(1);
    }
  });

  it("doors once: nav carries no persona links, cards own the core four", () => {
    const frontDoor = read("src/components/OrganizerFrontDoor.tsx");
    expect(frontDoor).not.toContain("/templates?persona=");
    expect(page).not.toContain("/templates?persona=");
    // The one telling: PersonaCards over the shared PERSONAS list.
    expect(read("src/components/PersonaCards.tsx")).toContain("PERSONAS.map");
    // Quiet occasions never re-sell a core door (wedding filtered).
    expect(read("src/components/OccasionsDoor.tsx")).toContain("QUIET_OCCASION_KEYS");
  });

  it("one how-it-works: SelfServeJourney only, 4-beat strip gone", () => {
    expect(page).not.toContain("homeJourney");
    expect(page).not.toContain("homeGuideTitle");
    expect(page).not.toContain("night-progress");
  });

  it("one gold CTA: band primary; no nav gold; proof secondaries quiet", () => {
    // Comprehension round: the gold nav before any explanation is
    // gone; the returning link is quiet, the band carries the one gold.
    expect(count(page, "btn-gold")).toBe(1); // leap: gold in hero
    expect(page).not.toContain("<OrganizerNav");
    expect(page).toContain("<OrganizerBand dict={dict} />");
    const frontDoor = read("src/components/OrganizerFrontDoor.tsx");
    expect(count(page, "data-landing-primary")).toBe(1);
    expect(count(frontDoor, "btn-gold")).toBe(0);
    expect(frontDoor).not.toContain("/home#");
  });

  it("christmas season gate kept, edition after the core story", () => {
    const band = read("src/components/design/ChristmasEdition.tsx");
    expect(band).toContain("winterEditionInSeason()");
    expect(band).toContain("if (!winterEditionInSeason()) return null;");
    expect(at("<SelfServeJourney")).toBeLessThan(at("<ChristmasEdition"));
  });

  it("no invented claims/prices introduced by the dedupe", () => {
    expect(page.toLowerCase()).not.toMatch(/discount|% off|\$\d|price:/);
  });
});
