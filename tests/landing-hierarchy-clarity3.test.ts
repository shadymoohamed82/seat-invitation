import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

/**
 * Clarity3 slice A — landing hierarchy (audit P1-8, Waheed):
 * emotion first (masthead), exactly ONE gold primary CTA on the
 * whole landing (organizer home in the nav), every competing
 * action demoted to a quiet labelled secondary, icons always
 * paired with a label at one stroke weight.
 */
describe("landing hierarchy — one gold CTA, labelled icons", () => {
  const page = read("src/app/page.tsx");
  const frontDoor = read("src/components/OrganizerFrontDoor.tsx");

  it("masthead (where am I) precedes the nav, doors stay after proof", () => {
    expect(page.indexOf("<HostHeader")).toBeGreaterThan(-1);
    expect(page.indexOf("<HostHeader")).toBeLessThan(page.indexOf("<OrganizerNav"));
    expect(page.indexOf("<OrganizerNav")).toBeLessThan(page.indexOf("<PersonaCards"));
  });

  it("exactly one gold CTA is reachable on the landing", () => {
    // page itself renders no gold; the nav's organizer home is the one.
    expect(count(page, "btn-gold")).toBe(0);
    expect(frontDoor).toContain('data-landing-primary');
    // OrganizerBand defaults to gold for /home but the landing
    // explicitly demotes it, so the page never shows a second gold.
    expect(page).toContain('<OrganizerBand dict={dict} cta="quiet" />');
    expect(frontDoor).toContain('cta = "gold"');
  });

  it("hero demo action is a quiet labelled secondary, not a rival gold", () => {
    expect(page).toContain("landing-secondary-cta");
    expect(page).toContain("dict.heroTryDemo");
  });

  it("nav + footer destinations are icon+label at one stroke weight", () => {
    expect(count(frontDoor, "strokeWidth={1.8}")).toBeGreaterThanOrEqual(1);
    expect(count(page, "strokeWidth={1.8}")).toBeGreaterThanOrEqual(5);
    expect(page).toContain("landing-footer-link");
    // icons decorative only; the visible label carries the meaning
    expect(count(page, 'aria-hidden="true"')).toBeGreaterThanOrEqual(5);
  });

  it("landing nav is one bar carrying only the gold CTA (slice B)", () => {
    expect(frontDoor).toContain("landing-nav");
    // Doors told once as PersonaCards; nav repeats none of them.
    expect(frontDoor).not.toContain("/templates?persona=");
    expect(frontDoor).not.toContain("wayfinding-link");
  });

  it("EN/AR purity: every landing label is dictionary copy in both", () => {
    const en = read("src/lib/i18n/en.ts");
    const ar = read("src/lib/i18n/ar.ts");
    for (const key of [
      "navOrganizerHome", "heroTryDemo", "landingLostLink",
      "landingHostSignIn", "landingDoorTeam", "trustFooterHelp",
      "trustFooterPrivacy",
    ]) {
      expect(en).toContain(`${key}:`);
      expect(ar).toContain(`${key}:`);
    }
  });
});
