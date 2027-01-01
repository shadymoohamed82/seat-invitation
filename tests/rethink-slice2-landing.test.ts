import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("src/app/page.tsx", "utf8");
const header = readFileSync("src/components/design/PublicHeader.tsx", "utf8"); // Detail30: one public header
const footer = page.slice(page.indexOf("data-utility-guest")); // Coherence36: utilities + one PublicFooter

/**
 * Rethink slice 2 — landing clarity (Shady approved 2026-12-20).
 * Five-second contract: the offer is the headline (invitation from
 * one link + guests/hall/seats/door when needed, one account);
 * top bar is identity + sign-in + theme + language only (Identity33:
 * theme's one placement is this header); guest and door are
 * explained quiet footer utilities, never public entrances;
 * two doors named by person, each in its own palette, one vivid step.
 */
describe("rethink slice2 landing clarity", () => {
  it("headline is the offer, EN and AR, not atmosphere", () => {
    // Design40: H1 = whole night; lede = invitation + operation.
    expect(page).toContain('promiseThin: "from invitation to door."');
    expect(page).toContain('promiseThin: "من الدعوة لحد الباب."');
    expect(page).toContain("Guests need no account and feel the night from the first tap.");
    expect(page).toContain("الضيوف من غير حساب، ويحسّوا بالليلة من أول دوسة.");
    expect(page).not.toContain("Your whole occasion, in one calm place.");
    expect(page).not.toContain("مناسبتك كلها، في مكان واحد هادي.");
  });

  it("top bar: identity + visible sign-in + theme + language only (Identity33)", () => {
    expect(header).toContain("dict.brand");
    expect(header).toContain("dict.landingHostSignIn");
    expect(header).toContain('localizedHref("/home", lang)');
    // One placement everywhere: exactly one toggle, in the
    // header; the landing page and its footer carry none.
    expect(header.split("<ThemeToggle").length - 1).toBe(1);
    expect(page).not.toContain("<ThemeToggle");
    expect(footer).not.toContain("<ThemeToggle");
    expect(header).toContain("<LanguageToggle");
    expect(header).not.toContain("/invite/recover");
    expect(header).not.toContain('href="/door"');
  });

  it("guest/door demoted to explained quiet footer utilities", () => {
    expect(footer).toContain("data-utility-guest");
    expect(footer).toContain("data-utility-door");
    expect(page).toContain("Got an invitation link and lost it?");
    expect(page).toContain("وصلك لينك دعوة وضاع منك؟");
    expect(page).toContain("Working the door tonight?");
    expect(page).toContain("شغال على الباب الليلة؟");
    expect(page).not.toContain("معايا دعوة");
    expect(page).not.toContain("I have an invitation");
  });

  it("three doors named by person, own palettes, one gold step total", () => {
    // Product41: invitations visible door, organizer core,
    // company/venue third — three persona doors, never mixed.
    expect(page).toContain("I'm celebrating");
    expect(page).toContain("أنا بحتفل");
    expect(page).toContain("I organize for others");
    expect(page).toContain("I'm a company or a venue");
    expect(page).toContain("أنا بنظّم لغيري");
    expect(page).toContain('data-palette="wedding"');
    expect(page).toContain('data-palette="organizer"');
    const landing = page + readFileSync("src/components/design/TwoFaceArtefact.tsx", "utf8");
    expect(landing.split("btn-primary").length - 1).toBe(1); // Design40 gold in artefact
    expect(page.split("data-entrance=").length - 1).toBe(3);
    expect(page).toContain('data-entrance="company-venue"');
    expect(page).toContain('data-palette="company"');
  });

  it("Solutions label dies; worlds linked by name", () => {
    expect(page).not.toContain("SOLUTIONS_CHROME");
    // Coherence36: Solutions is a named public door (header +
    // footer); the worlds live on /solutions by name.
    const chrome = header + readFileSync("src/components/design/PublicFooter.tsx", "utf8");
    expect(chrome).toContain('localizedHref("/solutions", lang)');
    const solutions = readFileSync("src/lib/shared/solutions.ts", "utf8");
    for (const slug of ["weddings", "companies", "conferences", "venues"])
      expect(solutions).toContain(slug);
    expect(solutions).toContain("الأفراح");
    expect(solutions).toContain("القاعات");
  });

  it("sample card stays in page language; routes preserved", () => {
    // Coherence36: hero sample is the catalogue entry in page
    // language; pricing/help/privacy ride the one footer.
    expect(page).toContain('catalogueEntry("wedding")');
    expect(page).toContain('sampleHrefFor("wedding", lang)');
    const footerSrc = readFileSync("src/components/design/PublicFooter.tsx", "utf8");
    for (const href of ['localizedHref("/pricing", lang)', 'localizedHref("/help", lang)', 'localizedHref("/privacy", lang)'])
      expect(footerSrc).toContain(href);
    for (const href of ['localizedHref("/studio", lang)', 'localizedHref("/home", lang)'])
      expect(page).toContain(href);
    expect(page).not.toContain("/invite/general/${demo.id}"); // Design40 demo door link deleted
    expect(page).toContain("/events/${demo.id}");
  });
});
