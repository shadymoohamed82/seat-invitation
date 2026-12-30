import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("src/app/page.tsx", "utf8");
const header = readFileSync("src/components/design/PublicHeader.tsx", "utf8"); // Detail30: one public header
const footer = page.slice(page.indexOf("<footer"));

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
    expect(page).toContain("One night, from the invitation to the door.");
    expect(page).toContain("ليلة واحدة، من الدعوة لحد الباب.");
    expect(page).toContain("Your guests feel the night from the first tap");
    expect(page).toContain("Your guests feel the night from the first tap"); // REC-1 P1-A emotion-first lede
    expect(page).toContain("ضيوفك يحسّوا بالليلة من أول دوسة");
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

  it("two doors named by person, own palettes, one gold step total", () => {
    expect(page).toContain("I'm celebrating");
    expect(page).toContain("أنا بحتفل");
    expect(page).toContain("I'm organizing for others");
    expect(page).toContain("أنا بنظّم لغيري");
    expect(page).toContain('data-palette="wedding"');
    expect(page).toContain('data-palette="organizer"');
    const landing = page + readFileSync("src/components/design/TwoFaceArtefact.tsx", "utf8");
    expect(landing.split("btn-gold").length - 1).toBe(1); // Design40 gold in artefact
    expect(page.split("data-entrance=").length - 1).toBe(2);
  });

  it("Solutions label dies; worlds linked by name", () => {
    expect(page).not.toContain("SOLUTIONS_CHROME");
    expect(page).not.toContain('href="/solutions"');
    for (const slug of ["weddings", "companies", "conferences", "venues"])
      expect(page).toContain(`/solutions/${slug}`);
    expect(page).toContain("الأفراح");
    expect(page).toContain("القاعات");
  });

  it("sample card stays in page language; routes preserved", () => {
    expect(page).toContain("dict.sampleNameWedding"); // wedding sample leads, in page language
    expect(page).toContain('localizedHref("/pricing", lang)');
    for (const href of ['localizedHref("/studio", lang)', 'localizedHref("/home", lang)', 'localizedHref("/help", lang)', 'localizedHref("/privacy", lang)'])
      expect(page).toContain(href);
    expect(page).not.toContain("/invite/general/${demo.id}"); // Design40 demo door link deleted
    expect(page).toContain("/events/${demo.id}");
  });
});
