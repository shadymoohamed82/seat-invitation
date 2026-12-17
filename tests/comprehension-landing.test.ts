import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

/**
 * Comprehension landing (Shady 2026-12-17: "entering, I understand
 * nothing — who goes where, what do I do"). Five-second contract:
 * WHAT (masthead tagline+sub) -> WHO (persona doors, compact, in
 * first viewport reach) -> returning organizer quiet wayfinding
 * beside the doors, never a rival gold before the choice ->
 * one live proof -> organizer band as the ONE gold primary ->
 * how it works once -> Christmas edition -> quiet occasions ->
 * calm footer. No section told twice.
 */
describe("landing comprehension: what, who, next, returning", () => {
  const page = read("src/app/page.tsx");
  const at = (s: string) => page.indexOf(s);

  it("order: what -> who -> proof -> organizer -> how -> season -> occasions -> footer", () => {
    const order = [
      "data-landing-hero",
      "data-live-demo-artefact",
      "data-who-row",
      "<PersonaCards",
      "<OrganizerBand",
      "<SelfServeJourney",
      "<OccasionsDoor",
      "<ChristmasEdition",
      "trustFooterHelp",
    ];
    for (const m of order) expect(at(m), m).toBeGreaterThan(-1);
    for (let i = 1; i < order.length; i++)
      expect(at(order[i - 1]), `${order[i - 1]} < ${order[i]}`).toBeLessThan(at(order[i]));
    for (const once of ["<PersonaCards", "data-live-demo-artefact", "<OrganizerBand", "<SelfServeJourney", "<ChristmasEdition", "<OccasionsDoor"])
      expect(count(page, once), once).toBe(1);
  });

  it("no gold nav before the choice; returning path is quiet wayfinding", () => {
    expect(page).not.toContain("<OrganizerNav");
    expect(count(page, "btn-gold")).toBe(1); // leap: one gold, in the hero
    // Quiet returning link sits with the masthead, labelled in dict copy.
    expect(page).toContain("data-returning-organizer");
    expect(at("data-returning-organizer")).toBeLessThan(at("<PersonaCards"));
    expect(page).toContain("dict.navOrganizerHome");
  });

  it("exactly one gold primary on the landing: the organizer band CTA", () => {
    const front = read("src/components/OrganizerFrontDoor.tsx");
    expect(count(front, "btn-gold")).toBe(0);
    expect(count(page, "data-landing-primary")).toBe(1);
    expect(page).toContain("<OrganizerBand dict={dict} />");
  });

  it("organizer band is one compact strip, not five competing tiles", () => {
    const front = read("src/components/OrganizerFrontDoor.tsx");
    expect(front).not.toContain("/home#clients");
    expect(front).not.toContain("organizerTileClients");
    expect(front).toContain("dict.organizerBandWhat");
    expect(front).toContain("dict.organizerBandCta");
  });

  it("hero is a slim emotion strip; doors are compact and near the top", () => {
    expect(page).toContain('data-hero-strip');
    const cards = read("src/components/PersonaCards.tsx");
    expect(cards).toContain('className="mt-14 sm:mt-20"');
    expect(cards).toContain("line-clamp-3");
    expect(cards).toContain("PERSONAS.map");
    expect(cards).toContain("data-persona-door={persona.id}");
  });

  it("how-it-works told once, one next step inside the journey card", () => {
    const journey = read("src/components/SelfServeJourney.tsx");
    expect(count(journey, 'href="/templates"')).toBe(1);
    expect(count(journey, "data-journey-next-step")).toBe(1);
    expect(page).toContain("<SelfServeJourney dict={dict} showOrganizer={false} showLifetime={false} />");
  });

  it("footer is calm doors only, no duplicate host sign-in", () => {
    for (const key of ["trustFooterHelp", "trustFooterPrivacy"])
      expect(page).toContain(`dict.${key}`);
    // Leap: guest/door doors are big cards in the who row, not the footer.
    expect(page.indexOf("data-door-guest")).toBeLessThan(page.indexOf("<PersonaCards"));
    expect(page.slice(page.indexOf("<footer"))).not.toContain("data-door-guest");
    expect(page).not.toContain("dict.landingHostSignIn");
    expect(page).toContain('href="/solutions"');
  });

  it("one proof with honest trust row kept", () => {
    expect(count(page, "data-proof-trust")).toBe(1);
    expect(count(page, "landing-secondary-cta")).toBe(2);
  });
});
