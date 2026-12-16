import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

/**
 * Check5-B — one live-sample proof moment on the landing.
 * Before: the same sample was sold twice — a hero strip
 * (invitation/hall/card beats) and, far below the persona doors,
 * a full invitation artefact — both labelled "Live sample" with
 * the same "exactly as your guests would see it" line and the
 * same guest CTA. Waheed: emotion (arch) -> one distinct proof
 * -> choice (persona doors); choice diet, one next step.
 * The merged proof keeps the artefact's real identity (demo
 * venue registry theme, date masthead) at the hero position and
 * carries both quiet secondaries from check4-B: guest opens the
 * guest invitation, organizer opens the organizer view. The nav
 * gold stays the landing's only primary CTA. The 4-beat journey
 * strip below remains the sole how-it-works, so the proof drops
 * its beat row instead of repeating it.
 */
describe("landing: exactly one live-sample proof moment", () => {
  const page = read("src/app/page.tsx");

  it("one labelled sample section, one sample line, no hero strip", () => {
    expect(count(page, "data-live-demo-artefact")).toBe(1);
    expect(count(page, "aria-label={dict.landingLiveDemo}")).toBe(1);
    expect(count(page, "dict.landingLiveDemoWhat")).toBe(1);
    expect(page).not.toContain("hero-working");
    expect(page).not.toContain("hero-beat");
  });

  it("proof sits after the persona choice (slice B dedupe)", () => {
    // Slice B supersedes check5-B order: the demo is a company
    // dinner, so doors come first and the one proof follows the
    // stranger's own world choice (pages audit).
    const at = (s: string) => page.indexOf(s);
    expect(at("<OrganizerNav")).toBeLessThan(at("<PersonaCards"));
    expect(at("<PersonaCards")).toBeLessThan(at("data-live-demo-artefact"));
    expect(at("data-live-demo-artefact")).toBeLessThan(at("<OrganizerBand"));
  });

  it("guest CTA once to the guest invitation, organizer quiet beside it", () => {
    expect(count(page, "href={`/invite/general/${demo.id}`}")).toBe(1);
    expect(count(page, "data-demo-guest-cta")).toBe(1);
    expect(count(page, "dict.heroTryDemo")).toBe(1);
    expect(count(page, "href={`/events/${demo.id}`}")).toBe(1);
    expect(count(page, "data-demo-organizer-cta")).toBe(1);
    expect(count(page, "dict.demoTryOrganizer")).toBe(1);
    // Both are quiet labelled secondaries; no rival primary.
    expect(count(page, "landing-secondary-cta")).toBe(2);
    expect(count(page, "btn-gold")).toBe(0);
  });

  it("proof keeps the demo hall's own registry identity", () => {
    expect(page).toContain("demoVenue.theme.bg");
    expect(page).toContain("demoVenue.theme.ink");
    expect(page).toContain("dict.heroDemoWhat");
    expect(page).toContain("dict.cordiallyInvited");
  });
});
