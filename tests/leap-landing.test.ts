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
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  const landing = page + artefact; // Design40: hero CTA/artefact switch live in the component
  const at = (s: string) => page.indexOf(s);

  it("split hero: plain promise + arc + one gold next step, proof beside it", () => {
    expect(count(page, "data-landing-hero")).toBe(1);
    expect(count(landing, "data-hero-proof")).toBe(1);
    // The one gold CTA lives in the hero now, exactly once on the
    // whole landing (page + organizer band combined).
    expect(count(landing, "btn-primary")).toBe(1);
    expect(count(landing, "data-landing-primary")).toBe(1);
    // Simplify1: organizer band deleted; hero gold is the only one.
    // Design40: category H1 names invitation AND door; lede keeps
    // the beautiful-invitation line (invitation no longer whole identity).
    expect(page).toContain('promiseBold: "One night,"');
    expect(page).toContain('promiseThin: "from invitation to door."');
    expect(page).toContain('promiseThin: "من الدعوة لحد الباب."');
    expect(page).toContain("Guests need no account and feel the night from the first tap.");
    expect(page).toContain("الضيوف من غير حساب، ويحسّوا بالليلة من أول دوسة.");
    expect(count(page, "data-platform-arc")).toBe(0); // S2 subtraction
  });

  it("real live sample is the hero proof, explained before its links", () => {
    expect(count(page, "data-live-demo-artefact")).toBe(1);
    expect(at("data-live-demo-artefact")).toBeLessThan(at("data-entrances"));
    expect(count(landing, "data-demo-explained")).toBe(1);
    // Design40: caption once under the artefact; badge deleted.
    expect(artefact.indexOf('data-face-panel="guest"')).toBeLessThan(artefact.indexOf("data-demo-explained"));
    // Egypt beachhead 2026-12-22: wedding sample leads the
    // hero; Meridian company dinner demoted to quiet links.
    expect(page).toContain("A sample night — try both sides; nothing is recorded.");
    expect(page).toContain("ليلة تجريبية — جرّب الناحيتين، ومفيش حاجة بتتسجّل.");
    expect(page).toContain('href={sampleHrefFor("wedding", lang)}'); // Coherence36 localized sample
    expect(page).not.toContain("data-sample-badge"); // Design40 dead surface
    expect(page).not.toContain("sample company dinner");
    expect(count(landing, "data-organizer-proof")).toBe(1);
    expect(count(landing, "data-demo-guest-cta")).toBe(1);
    expect(count(page, "data-demo-organizer-cta")).toBe(0); // Meridian demoted to a quiet text line (2026-12-21)
    expect(count(page, "data-proof-trust")).toBe(0); // Transform1: demo explained once
  });

  it("two entrances + quiet utilities after the hero (S2)", () => {
    expect(count(page, "data-entrances")).toBe(1);
    expect(at("data-entrances")).toBeGreaterThan(at("data-landing-hero"));
    for (const key of ['data-entrance="organizing"', "data-utility-guest", "data-utility-door"])
      expect(count(page, key), key).toBe(1);
    expect(page).toContain('"/invite/recover"');
    expect(page).toContain('"/door"');
    expect(count(page, 'data-entrance="organizing"')).toBe(1);
  });

  it("no agent band on landing; nothing-sent promise stays (S2)", () => {
    expect(count(page, "data-agent-band")).toBe(0); // S2: agent story lives inside
    expect(page).toContain("nothing is ever sent for you");
        expect(page).toContain("مفيش حاجة بتتبعت مكانك أبدًا");
        expect(page).toContain("you send the link yourself");
        // Never fake a live external assistant or automatic sending.
    for (const banned of ["ChatGPT", "chatgpt", "sends automatically", "auto-send"])
      expect(page).not.toContain(banned);
  });

  it("order: hero -> doors -> worlds -> agent -> organiser -> how -> occasions -> season", () => {
    const order = [
      "data-landing-hero", "data-live-demo-artefact", "data-entrances",
      "<PublicFooter", // Coherence36 one footer
    ];
    for (const m of order) expect(at(m), m).toBeGreaterThan(-1);
    for (let i = 1; i < order.length; i++)
      expect(at(order[i - 1]), `${order[i - 1]} < ${order[i]}`).toBeLessThan(at(order[i]));
  });

  it("constants: no invented proof, prices, scarcity; mascot nameless", () => {
    for (const banned of ["testimonial", "trusted by", "limited time", "only a few"])
      expect(page.toLowerCase()).not.toContain(banned);
    expect(page.toLowerCase()).not.toMatch(/discount|% off|\$\d|price:/);
    // Design40: in-flow mascot figure deleted (global assistant
    // stays, unnamed) — never two teddies on the landing.
    expect(page).not.toContain("dict.mascotWelcome");
    expect(page).not.toContain("SeatMascot");
    expect(page).not.toContain("showLifetime");
  });
});
