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
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  const landing = page + artefact; // Design40: hero CTA/artefact switch live in the component
  // Simplify1: OrganizerFrontDoor deleted; landing page is the surface.
  const frontDoor = page;

  it("masthead (what) precedes quiet returning link, then doors (who)", () => {
    expect(page.indexOf("data-landing-hero")).toBeGreaterThan(-1);
    // Slice 2: sign-in in top bar; guest utility explained in footer.
    expect(page.indexOf("data-landing-signin")).toBeLessThan(page.indexOf("data-landing-hero"));
    expect(page.indexOf("data-utility-guest")).toBeGreaterThan(page.indexOf("data-proof-trust"));
    expect(page.indexOf("data-landing-hero")).toBeLessThan(page.indexOf("data-entrances"));
    expect(page).not.toContain("<OrganizerNav");
  });

  it("exactly one gold CTA is reachable on the landing", () => {
    // Leap: the hero start step is the one gold; band is quiet.
    expect(count(landing, "btn-primary")).toBe(1);
    expect(count(landing, "data-landing-primary")).toBe(1);
    expect(count(landing, "btn-primary")).toBe(1); // simplify1: no band gold
    expect(page).toContain('data-entrance="organizing"');
  });

  it("hero demo action is a quiet labelled secondary, not a rival gold", () => {
    // Final-A choice diet: no duplicate sample text link — the
    // artefact (tap the seal) is the one sample way, sample copy
    // rides its accessible name in page.
    expect(landing).not.toContain("landing-secondary-cta");
    expect(artefact).not.toContain("data-demo-guest-cta");
    expect(page).toContain("data-demo-guest-cta");
    expect(page).toContain("See a sample night");
    expect(page).toContain("شوف ليلة تجريبية");
  });

  it("nav + footer destinations are icon+label at one stroke weight", () => {
    // Simplify1: band icon pin gone with the band.
    expect(count(page, "strokeWidth={1.8}")).toBeGreaterThanOrEqual(2); // Coherence36: footer icons live in PublicFooter // Design40: sample-link eye icon deleted with pill
    expect(page).toContain("<PublicFooter dict={dict} lang={lang} />"); // one footer grammar
    // icons decorative only; the visible label carries the meaning
    expect(count(page, 'aria-hidden="true"')).toBeGreaterThanOrEqual(3);
  });

  it("no landing nav bar competes with the doors (comprehension)", () => {
    expect(frontDoor).not.toContain("landing-nav");
    expect(frontDoor).not.toContain("OrganizerNav");
    expect(frontDoor).not.toContain("/home#");
    // Doors told once as entrances; nav repeats none of them.
    expect(frontDoor).not.toContain("/templates?persona=");
    expect(frontDoor).not.toContain("wayfinding-link");
  });

  it("EN/AR purity: every landing label is dictionary copy in both", () => {
    const en = read("src/lib/i18n/en.ts");
    const ar = read("src/lib/i18n/ar.ts");
    for (const key of [
      "navOrganizerHome", "heroTryDemo", "landingLostLink",
      "landingHostSignIn", "trustFooterHelp",
      "trustFooterPrivacy",
    ]) {
      expect(en).toContain(`${key}:`);
      expect(ar).toContain(`${key}:`);
    }
  });
});
