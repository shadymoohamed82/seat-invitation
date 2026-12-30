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
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  const landing = page + artefact; // Design40: hero CTA/artefact switch live in the component
  const at = (s: string) => page.indexOf(s);

  it("order: promise -> artefact -> two entrances -> trust -> footer (shape S2)", () => {
    const order = [
      "data-landing-hero",
      "data-live-demo-artefact",
      "data-entrances",
      "trustFooterHelp",
    ];
    for (const m of order) expect(at(m), m).toBeGreaterThan(-1);
    for (let i = 1; i < order.length; i++)
      expect(at(order[i - 1]), `${order[i - 1]} < ${order[i]}`).toBeLessThan(at(order[i]));
    for (const once of ["data-entrances", "data-live-demo-artefact"])
      expect(count(page, once), once).toBe(1);
    expect(count(landing, "data-demo-explained")).toBe(1); // Design40 caption in artefact
  });

  it("no gold nav before the choice; returning path is quiet wayfinding", () => {
    expect(page).not.toContain("<OrganizerNav");
    expect(count(landing, "btn-gold")).toBe(1); // Design40: one gold, hero CTA in artefact component
    // Slice 2: returning organizer signs in from the top bar;
    // guest/door utilities live explained in the footer.
    // Detail30: one PublicHeader owns brand+sign-in+language.
    const header = read("src/components/design/PublicHeader.tsx");
    expect(page).toContain("<PublicHeader");
    expect(header).toContain("data-public-signin");
    expect(header).toContain("dict.landingHostSignIn");
    expect(page).toContain('data-entrance="organizing"');
    expect(at("data-utility-guest")).toBeGreaterThan(at("data-entrances"));
    expect(page).toContain("Start organizing");
  });

  it("exactly one gold primary on the landing: the organizer band CTA", () => {
    // Simplify1: unmounted organizer band deleted; gold lives in hero.
    expect(count(landing, "btn-gold")).toBe(1);
    expect(count(landing, "data-landing-primary")).toBe(1);
    expect(page).toContain('data-entrance="organizing"');
  });

  it("organizer band is one compact strip, not five competing tiles", () => {
    // Simplify1: band deleted; returning organizer enters via the
    // organizing entrance step to /home, no tile wall anywhere.
    expect(page).not.toContain("/home#clients");
    expect(page).not.toContain("organizerTileClients");
    expect(page).toContain('data-entrance="organizing"');
    expect(page).toContain('localizedHref("/home", lang)');
  });

  it("hero is a slim emotion strip; doors are compact and near the top", () => {
    expect(page).toContain('data-live-demo-artefact'); // wedding sample artefact is the hero proof (2026-12-21)
    // Simplify1: PersonaCards deleted (unmounted); persona worlds
    // live in the templates gallery, entrances on the landing.
    expect(page).toContain("data-entrances");
    expect(read("src/app/templates/PersonaWorld.tsx")).toContain("data-persona-world");
  });

  it("how-it-works told once, one next step inside the journey card", () => {
    const journey = read("src/components/SelfServeJourney.tsx");
    // Simplify2: one Create, not the gallery door.
    expect(count(journey, 'href="/studio"')).toBe(1); // app surface: cookie language already
    expect(count(journey, "data-journey-next-step")).toBe(1);
    expect(page).not.toContain("<SelfServeJourney"); // S2: journey lives on /home, not landing
  });

  it("footer holds explained guest/door utilities; sign-in is top bar only", () => {
    for (const key of ["trustFooterHelp", "trustFooterPrivacy"])
      expect(page).toContain(`dict.${key}`);
    // Slice 2: guest (lost link) + door staff (tonight) demoted to
    // explained footer utilities; sign-in visible in the top bar.
    expect(page.slice(page.indexOf("<footer"))).toContain("data-utility-guest");
    expect(page.slice(page.indexOf("<footer"))).toContain("data-utility-door");
    expect(page.slice(page.indexOf("<footer"))).not.toContain("dict.landingHostSignIn");
    expect(page).not.toContain("dict.landingHostSignIn"); // Detail30: header component only
    expect(read("src/components/design/PublicHeader.tsx")).toContain("dict.landingHostSignIn");
    expect(page).not.toContain('href="/solutions"');
    expect(page).toContain("/solutions/weddings");
  });

  it("one proof with honest trust row kept", () => {
    expect(count(page, "data-proof-trust")).toBe(0); // Transform1: demo explained once
    expect(count(landing, "landing-secondary-cta")).toBe(0); // Design40: quiet text sample link, no pill
    expect(count(landing, "data-demo-guest-cta")).toBe(1);
  });
});
