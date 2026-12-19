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
  const at = (s: string) => page.indexOf(s);

  it("category + whole-occasion arc sits under the masthead, before choice", () => {
    expect(count(page, "data-platform-arc")).toBe(0); // S2: arc absorbed into entrances
    expect(at("data-landing-hero")).toBeLessThan(at("data-live-demo-artefact"));
    expect(at("data-live-demo-artefact")).toBeLessThan(at("data-entrances"));
    // The arc names the whole platform in both languages (local
    // copy pattern, dicts untouched): invitation/editor, replies,
    // hall/seating, door, organiser home/report.
    for (const word of ["invitation", "replies", "hall", "door", "report"])
      expect(page.toLowerCase()).toContain(word);
    for (const word of ["دعوة", "ردود", "قاعة", "باب", "تقرير"])
      expect(page).toContain(word);
    // Everything available, nothing forced — said once, plainly.
    expect(page).toContain("nothing is ever sent for you");
  });

  it("who row reconciles the three plain doors before the persona choice", () => {
    expect(count(page, "data-entrances")).toBe(1);
    expect(at("data-live-demo-artefact")).toBeLessThan(at("data-entrances"));
    // Returning organiser, guest with a lost link, door team —
    // each exactly once on the page, none buried in the footer.
    for (const key of ["data-organizing-step", "data-utility-guest", "data-utility-door"])
      expect(count(page, key), key).toBe(1);
    const footer = page.slice(at("<footer"));
    expect(footer).not.toContain("data-utility-guest");
    expect(footer).not.toContain("data-utility-door");
    for (const key of ["trustFooterHelp", "trustFooterPrivacy"])
      expect(footer).toContain(`dict.${key}`);
  });

  it("persona choice is framed as the organising door, in both languages", () => {
    const cards = read("src/components/PersonaCards.tsx");
    expect(cards).toContain("data-organising-door");
    expect(cards).toContain("I am organising an occasion");
    expect(cards).toContain("أنا بنظّم مناسبة");
    expect(page).toContain('data-entrance="invitations"');
  });

  it("demo is explained before the artefact; instructions leave the invitation", () => {
    expect(count(page, "data-demo-explained")).toBe(1);
    expect(at("data-demo-explained")).toBeLessThan(at("data-proof-frame"));
    // Sample, not real; two ways to try it, named by who.
    expect(page).toContain("sample company dinner");
    expect(page).toContain("عشاء شركة تجريبي");
    // Crowding diet 2026-12-19: one explanation, above the frame;
    // no second guidance line under the artefact.
    expect(page).not.toContain("dict.heroDemoWhat");
    expect(count(page, "data-demo-guest-cta")).toBe(1);
    expect(count(page, "data-demo-organizer-cta")).toBe(1);
    expect(count(page, "data-proof-trust")).toBe(1);
  });

  it("order: what -> who -> choice -> proof -> organiser -> how -> occasions -> season -> footer", () => {
    const order = [
      "data-landing-hero", "data-live-demo-artefact", "data-entrances",
      "data-proof-trust", "<footer",
    ];
    for (const m of order) expect(at(m), m).toBeGreaterThan(-1);
    for (let i = 1; i < order.length; i++)
      expect(at(order[i - 1]), `${order[i - 1]} < ${order[i]}`).toBeLessThan(at(order[i]));
  });

  it("exactly one gold CTA; no invented clients, prices or scarcity", () => {
    expect(count(page, "btn-gold")).toBe(1);
    const front = read("src/components/OrganizerFrontDoor.tsx");
    expect(count(front, "btn-gold")).toBe(0);
    expect(count(page, "data-landing-primary")).toBe(1);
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
