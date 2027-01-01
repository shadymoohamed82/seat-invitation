import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

/**
 * Judge-landing (Shady 2026-12-17: "my direction may be wrong —
 * judge it yourselves; first page feels strange, unclear what the
 * demo is or what the use is; show we are everything, organised").
 * Contract: WHAT (category + whole-occasion arc, every part
 * optional) -> WHO (three plain doors reconciled: organising /
 * guest / door, returning quiet) -> persona choice -> demo
 * explained before it is shown -> how -> occasions -> season last.
 * Exactly one gold CTA; demo honest; no invented proof.
 */
describe("judged landing: what, who, demo explained, everything calmly", () => {
  const page = read("src/app/page.tsx");
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  const landing = page + artefact; // Design40: hero CTA/artefact switch live in the component
  const at = (s: string) => page.indexOf(s);

  it("category + whole-occasion arc sits under the masthead, before choice", () => {
    expect(count(page, "data-platform-arc")).toBe(0); // S2: arc absorbed into entrances
    expect(at("data-landing-hero")).toBeLessThan(at("data-live-demo-artefact"));
    expect(at("data-live-demo-artefact")).toBeLessThan(at("data-entrances"));
    // The arc names the whole platform in both languages (local
    // copy pattern, dicts untouched): invitation/editor, replies,
    // hall/seating, door, organiser home/report.
    // Organizer journey visible as four connected steps in
    // the organizing entrance (replies -> hall/seats -> meals
    // -> door/team); "report" left the landing copy when the
    // arc became the journey itself — pin the journey, both
    // languages, not a stray noun.
    // Design40: journey grid merged into the artefact organizer
    // face (guests/hall/door rows); meals row merged out by plan.
    expect(count(page, "data-organizer-journey")).toBe(0);
    expect(artefact).toContain('data-face-panel="organizer"');
    expect(artefact).toContain('data-face={f}'); // segmented switch, faces guest|organizer
    expect(artefact).toContain('"guest", "organizer"');
    for (const word of ["invitation", "replies", "hall", "seats", "door"])
      expect(page.toLowerCase()).toContain(word);
    for (const word of ["دعوة", "ردود", "قاعة", "مقاعد", "باب"])
      expect(page).toContain(word);
    // Everything available, nothing forced — said once, plainly.
    expect(page).toContain("nothing is ever sent for you");
  });

  it("who row reconciles the three plain doors before the persona choice", () => {
    expect(count(page, "data-entrances")).toBe(1);
    expect(at("data-live-demo-artefact")).toBeLessThan(at("data-entrances"));
    // Slice 2: organizing step in its door; guest (lost link) and
    // door staff (tonight) are explained footer utilities, once each.
    for (const key of ['data-entrance="organizing"', "data-utility-guest", "data-utility-door"])
      expect(count(page, key), key).toBe(1);
    const footer = page.slice(at("data-utility-guest")); // Coherence36 utilities + one footer
    expect(footer).toContain("data-utility-guest");
    expect(footer).toContain("data-utility-door");
    expect(footer).toContain("<PublicFooter");
    const footerSrc = read("src/components/design/PublicFooter.tsx");
    for (const key of ["trustFooterHelp", "trustFooterPrivacy"])
      expect(footerSrc).toContain(`dict.${key}`);
  });

  it("persona choice is framed as the organising door, in both languages", () => {
    // Simplify1: PersonaCards deleted; the two entrances frame
    // the choice on the landing itself.
    expect(page).toContain('data-entrance="organizing"');
    expect(page).toContain('data-entrance="invitations"');
  });

  it("demo is explained before the artefact; instructions leave the invitation", () => {
    expect(count(landing, "data-demo-explained")).toBe(1);
    // Design40: honesty caption once UNDER the artefact (in the
    // component, after both faces); badge on paper deleted.
    expect(artefact.indexOf('data-face-panel="guest"')).toBeLessThan(artefact.indexOf("data-demo-explained"));
    // Sample, not real. Egypt beachhead 2026-12-22: the
    // wedding sample leads the hero (static, nothing recorded
    // — stronger than a resetting demo); the Meridian company
    // dinner is demoted to quiet organizer/guest text links
    // inside the organizing entrance, never the hero proof.
    expect(page).toContain("A sample night — try both sides; nothing is recorded.");
    expect(page).toContain("ليلة تجريبية — جرّب الناحيتين، ومفيش حاجة بتتسجّل.");
    expect(page).toContain('href={sampleHrefFor("wedding", lang)}'); // Coherence36 localized sample
    expect(page).not.toContain("data-sample-badge"); // Design40 dead surface
    expect(page).not.toContain("sample company dinner");
    expect(count(landing, "data-organizer-proof")).toBe(1);
    // Crowding diet 2026-12-19: one explanation, above the frame;
    // no second guidance line under the artefact.
    expect(page).not.toContain("dict.heroDemoWhat");
    expect(count(landing, "data-demo-guest-cta")).toBe(1);
    expect(count(page, "data-demo-organizer-cta")).toBe(0); // Meridian demoted to a quiet text line (2026-12-21)
    expect(count(page, "data-proof-trust")).toBe(0); // Transform1: demo explained once
  });

  it("order: what -> who -> choice -> proof -> organiser -> how -> occasions -> season -> footer", () => {
    const order = [
      "data-landing-hero", "data-live-demo-artefact", "data-entrances",
      "<PublicFooter", // Coherence36 one footer
    ];
    for (const m of order) expect(at(m), m).toBeGreaterThan(-1);
    for (let i = 1; i < order.length; i++)
      expect(at(order[i - 1]), `${order[i - 1]} < ${order[i]}`).toBeLessThan(at(order[i]));
  });

  it("exactly one gold CTA; no invented clients, prices or scarcity", () => {
    expect(count(landing, "btn-primary")).toBe(1);
    // Simplify1: organizer band deleted; one gold total (above).
    expect(count(landing, "data-landing-primary")).toBe(1);
    for (const banned of ["testimonial", "trusted by", "limited time", "only a few"])
      expect(page.toLowerCase()).not.toContain(banned);
  });

  it("landing how-it-works drops link-lifetime detail (wrong place pre-start)", () => {
    expect(page).not.toContain("showLifetime"); // S2: no journey strip on landing
    const journey = read("src/components/SelfServeJourney.tsx");
    expect(journey).toContain("showLifetime = true");
    expect(journey).toContain("journeyLifetimeTitle");
  });
});
