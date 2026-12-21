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
 * The merged proof (2026-12-21 demo journey) leads with the
 * wedding sample artefact at the hero position: guest opens the
 * sample wedding, organiser quiet link opens the demo dashboard,
 * Meridian demoted to a quiet line. The nav
 * gold stays the landing's only primary CTA. The 4-beat journey
 * strip below remains the sole how-it-works, so the proof drops
 * its beat row instead of repeating it.
 */
describe("landing: exactly one live-sample proof moment", () => {
  const page = read("src/app/page.tsx");

  it("one labelled sample section, one sample line, no hero strip", () => {
    expect(count(page, "data-live-demo-artefact")).toBe(1);
    expect(count(page, "aria-label={dict.landingLiveDemo}")).toBe(1);
    expect(count(page, "data-demo-explained")).toBe(1); // leap: sample explained in hero
    expect(page).not.toContain("hero-working");
    expect(page).not.toContain("hero-beat");
  });

  it("proof is the hero distinct element (leap supersedes slice B order)", () => {
    const at = (s: string) => page.indexOf(s);
    expect(at("data-landing-hero")).toBeLessThan(at("data-live-demo-artefact"));
    expect(at("data-live-demo-artefact")).toBeLessThan(at("data-entrances"));
  });

  it("guest CTA once to the guest invitation, organizer quiet beside it", () => {
    expect(count(page, "href={`/invite/general/${demo.id}`}")).toBe(1);
    expect(count(page, "data-demo-guest-cta")).toBe(1);
    expect(count(page, "dict.heroTryDemo")).toBe(2); // CTA + artefact link label
    expect(count(page, "href={`/events/${demo.id}`}")).toBe(1);
    expect(count(page, "data-demo-organizer-cta")).toBe(0); // Meridian demoted to a quiet text line (2026-12-21)
    expect(count(page, "dict.demoTryOrganizer")).toBe(1);
    // Both are quiet labelled secondaries; no rival primary.
    expect(count(page, "landing-secondary-cta")).toBe(1); // Meridian quiet line, not a CTA
    expect(count(page, "btn-gold")).toBe(1); // leap: the one gold is the hero start step
  });

  it("proof keeps the demo hall theme; names are the wedding sample", () => {
    expect(page).toContain("dict.sampleNameWedding");
    expect(page).toContain("/templates/sample/wedding");
    expect(page).toContain("proofTheme.bg");
    expect(page).toContain("proofTheme.ink");
    // Crowding diet 2026-12-19: explained once above the artefact;
    // the second explanation under it is gone (see crowding-diet).
    expect(page).not.toContain("dict.heroDemoWhat");
    expect(page).toContain("dict.cordiallyInvited");
  });
});
