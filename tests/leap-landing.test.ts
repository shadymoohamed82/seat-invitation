import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

/**
 * Leap landing (Shady 2026-12-17: exterior unchanged, angry).
 * First screen must instantly say what / who / next step with real
 * product proof beside the words — not a centred text wall with
 * the only gold CTA buried under the demo. Waheed: emotion first,
 * one distinct element (the live sample in its arch frame), one
 * gold next step in the hero, choice diet (three plain doors),
 * measured accent. Agent capability visible honestly: proposals
 * the organiser approves, never a fake live external assistant.
 */
describe("leap landing: first screen what/who/next with real proof", () => {
  const page = read("src/app/page.tsx");
  const at = (s: string) => page.indexOf(s);

  it("split hero: plain promise + arc + one gold next step, proof beside it", () => {
    expect(count(page, "data-landing-hero")).toBe(1);
    expect(count(page, "data-hero-proof")).toBe(1);
    // The one gold CTA lives in the hero now, exactly once on the
    // whole landing (page + organizer band combined).
    expect(count(page, "btn-gold")).toBe(1);
    expect(count(page, "data-landing-primary")).toBe(1);
    const front = read("src/components/OrganizerFrontDoor.tsx");
    expect(count(front, "btn-gold")).toBe(0);
    expect(at("data-landing-primary")).toBeLessThan(at("<PersonaCards"));
    // Plain what, both languages, one rendered at a time.
    expect(page).toContain("Your whole occasion, in one calm place.");
    expect(page).toContain("مناسبتك كلها، في مكان واحد هادي.");
    expect(count(page, "data-platform-arc")).toBe(1);
    expect(at("data-platform-arc")).toBeLessThan(at("<PersonaCards"));
  });

  it("real live sample is the hero proof, explained before its links", () => {
    expect(count(page, "data-live-demo-artefact")).toBe(1);
    expect(at("data-live-demo-artefact")).toBeLessThan(at("<PersonaCards"));
    expect(count(page, "data-demo-explained")).toBe(1);
    expect(at("data-demo-explained")).toBeLessThan(at("data-proof-frame"));
    expect(page).toContain("sample company dinner");
    expect(page).toContain("عشاء شركة تجريبي");
    expect(count(page, "data-demo-guest-cta")).toBe(1);
    expect(count(page, "data-demo-organizer-cta")).toBe(1);
    expect(count(page, "data-proof-trust")).toBe(1);
  });

  it("three plain doors are big tappable cards right after the hero", () => {
    expect(count(page, "data-who-row")).toBe(1);
    expect(at("data-who-row")).toBeGreaterThan(at("data-landing-hero"));
    expect(at("data-who-row")).toBeLessThan(at("<PersonaCards"));
    for (const key of ["data-door-organising", "data-door-guest", "data-door-team"])
      expect(count(page, key), key).toBe(1);
    expect(page).toContain('"/invite/recover"');
    expect(page).toContain('"/door"');
    expect(count(page, "data-returning-organizer")).toBe(1);
  });

  it("agent capability visible honestly: proposes, organiser approves", () => {
    expect(count(page, "data-agent-band")).toBe(1);
    expect(at("data-agent-band")).toBeGreaterThan(at("<PersonaCards"));
    expect(at("data-agent-band")).toBeLessThan(at("<OrganizerBand"));
    expect(page).toContain("proposes");
    expect(page).toContain("you approve");
    expect(page).toContain("بيقترح");
    expect(page).toContain("انت اللي بتوافق");
    // Never fake a live external assistant or automatic sending.
    for (const banned of ["ChatGPT", "chatgpt", "sends automatically", "auto-send"])
      expect(page).not.toContain(banned);
  });

  it("order: hero -> doors -> worlds -> agent -> organiser -> how -> occasions -> season", () => {
    const order = [
      "data-landing-hero", "data-who-row", "<PersonaCards", "data-agent-band",
      "<OrganizerBand", "<SelfServeJourney", "<OccasionsDoor", "<ChristmasEdition", "<footer",
    ];
    for (const m of order) expect(at(m), m).toBeGreaterThan(-1);
    for (let i = 1; i < order.length; i++)
      expect(at(order[i - 1]), `${order[i - 1]} < ${order[i]}`).toBeLessThan(at(order[i]));
  });

  it("constants: no invented proof, prices, scarcity; mascot nameless", () => {
    for (const banned of ["testimonial", "trusted by", "limited time", "only a few"])
      expect(page.toLowerCase()).not.toContain(banned);
    expect(page.toLowerCase()).not.toMatch(/discount|% off|\$\d|price:/);
    expect(page).toContain("dict.mascotWelcome");
    expect(page).toContain("showLifetime={false}");
  });
});
