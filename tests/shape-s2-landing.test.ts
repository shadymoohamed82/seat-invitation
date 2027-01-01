import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("src/app/page.tsx", "utf8");
const landing = page + readFileSync("src/components/design/TwoFaceArtefact.tsx", "utf8"); // Design40 hero CTA/switch in artefact

describe("shape S2 landing subtraction", () => {
  it("one promise, one gold step to the studio, one distinct artefact", () => {
    // Slice 2: headline is the offer, not atmosphere.
    expect(page).toContain("One night, from the invitation to the door."); // Design40 category H1
    expect(page).toContain("Guests feel the night from the first tap. You hold it calmly"); // Rebuild38 lede: emotion + control
    expect(page).toContain("ضيوفك يحسّوا بالليلة من أول دوسة، وإنت ماسكها بهدوء");
    expect(landing.split("btn-primary").length - 1).toBe(1);
    expect(page).toContain('localizedHref("/studio", lang)');
    expect(landing).toContain("data-landing-primary");
    expect(page.split("data-proof-frame").length - 1).toBe(1);
    expect(page).toContain("data-live-demo-artefact");
  });

  it("stacked doors, arc, agent band and occasion walls are gone", () => {
    for (const gone of [
      "data-platform-arc", "data-who-row", "PersonaCards", "data-agent-band",
      "OrganizerBand", "SelfServeJourney", "OccasionsDoor", "ChristmasEdition",
      "data-earning-doors", "Who are you tonight?",
    ]) expect(page, gone).not.toContain(gone);
  });

  it("exactly two entrances: invitations launch-4, organizing proof-first", () => {
    expect(page.split("data-entrance=").length - 1).toBe(2);
    expect(page).toContain('data-entrance="invitations"');
    expect(page).toContain('data-entrance="organizing"');
    // Launch-4 named exactly, EN + AR, in steps and the door.
    expect(page).toContain("Wedding, engagement, birthday, graduation — or a night you organize for others.");
    expect(page).toContain("Wedding, engagement, birthday or graduation — your names and photos, one link for everyone.");
    expect(page).toContain("فرح أو خطوبة أو عيد ميلاد أو تخرج — أو ليلة بتنظّمها لغيرك.");
    expect(page).toContain("فرح أو خطوبة أو عيد ميلاد أو تخرج — أسمائكم وصوركم، ولينك واحد للكل.");
    // Organizing entrance carries no wedding imagery component.
    expect(page).not.toContain("PersonaPhoto persona=\"wedding\"");
  });

  it("demo explained once, no repeating trust row (Transform1)", () => {
    expect(page).not.toContain("landingProof");
    // Static wedding sample: explained once as nothing
    // recorded; the resetting Meridian demo explains itself
    // at its own banner, not repeated on the landing.
    expect(landing.split("data-demo-explained").length - 1).toBe(1);
    expect(page).toContain("A sample night — try both sides; nothing is recorded.");
    expect(readFileSync("src/lib/i18n/en.ts", "utf8"))
      .toContain("Anything you change here resets every day.");
    expect(page.toLowerCase()).not.toMatch(/discount|% off|testimonial/);
  });

  it("quiet utilities and footer remain; SEO alternates preserved", () => {
    expect(page).toContain('"/invite/recover"');
    expect(page).toContain('"/door"');
    expect(page).toContain("data-utility-guest");
    expect(page).toContain("data-utility-door");
    // Coherence36: help/privacy/solutions via one header+footer.
    expect(page).toContain("<PublicFooter");
    expect(readFileSync("src/components/design/PublicHeader.tsx", "utf8")).toContain('"/solutions"');
    expect(page).toContain("alternatesFor");
  });

  it("EN copy has no Arabic, AR copy has no Latin words", () => {
    const en = page.slice(page.indexOf("en: {"), page.indexOf("ar: {"));
    const ar = page.slice(page.indexOf("ar: {"), page.indexOf("} as const"));
    expect(en).not.toMatch(/[\u0600-\u06FF]/);
    const arStrings = [...ar.matchAll(/"([^"]*)"/g)].map((m) => m[1]).join(" ");
    expect(arStrings).not.toMatch(/[A-Za-z]{2,}/);
  });
});
