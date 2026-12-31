import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Design32 Lane B — bold invitation (approved proposal board 04,
 * 2026-12-30: Layla & Omar / ليلى وعمر, sealed arch, gold seal,
 * light/dark, AR/EN). Pins: names largest in one calligraphic
 * voice per language, Arabic never letter-spaced, round gold
 * medallion seal, celebration sparkles + arch halo, bold date
 * hierarchy, countdown tiles, ONE filled reply verb, named back
 * pills, preview = published (sample renders the same ceremony),
 * and persona-true absence (sealed card carries no QR/countdown
 * ghost; professional masthead wears no wedding seal).
 */
const read = (p: string) => readFileSync(p, "utf8");
const sealed = read("src/components/invite/WeddingSealedEnvelope.tsx");
const wedding = read("src/components/invite/WeddingCeremony.tsx");
const masthead = read("src/components/invite/InvitationMasthead.tsx");
const occasion = read("src/components/invite/OccasionCeremony.tsx");
const css = read("src/components/invite/wedding-ceremony.module.css");
const occCss = read("src/components/invite/occasion-ceremony.module.css");

describe("design32 bold invitation", () => {
  it("names are the largest element, calligraphic per language", () => {
    // Invite35 world voices: names largest, exact clamps.
    expect(css).toContain("font-size: clamp(2.6rem, 12.5vw, 3.5rem)");
    expect(css).toContain("font-size: clamp(2.3rem, 11vw, 3.1rem)"); // Dusk
    // Arabic names: Amiri bold, generous line-height, no spacing.
    expect(css).toContain("line-height: 1.38; letter-spacing: 0;");
    expect(css).toContain('.worldLinen .names, .worldWinter .names {');
    expect(css).toContain('font-family: "Amiri", serif; font-weight: 700;');
    expect(occCss).toContain(".nameScript { font-size: clamp(3.3rem, 15.5vw, 4.2rem); }");
    // Engagement Arabic stays light — its own world, not the wedding's.
    expect(occCss).toMatch(/html\[dir="rtl"\] \.nameEngagement \{\s*font-family: "Amiri", serif; font-weight: 400;/);
  });

  it("seal is a round gold medallion; square design variant survives", () => {
    expect(css).toMatch(/\.sealRing \{[^}]*transform: none; border-radius: 50%;/s);
    expect(css).toContain('[data-seal="square"] .sealRing');
    expect(sealed).toContain("styles.sealWax");
    // Open hero + masthead keep the seal (sealed→open continuity).
    expect(wedding).toContain('data-part="hero-seal"');
    expect(masthead).toContain('data-part="hero-seal"');
    // Professional worlds never wear the wedding seal.
    expect(masthead).toContain("{!professional && (");
  });

  it("celebration atmosphere: sparkle field + arch halo, still by default", () => {
    expect(sealed).toContain("styles.sparkles");
    expect(sealed).toContain("styles.archGlow");
    expect(wedding).toContain("styles.sparkles");
    expect(css).toContain(".sparkles");
    expect(css).toContain("drop-shadow(0 22px 38px");
    // No infinite decoration animation was added with the sparkles.
    expect(css).not.toMatch(/\.sparkles \{[^}]*animation/s);
  });

  it("bold date hierarchy and countdown tiles on open + masthead", () => {
    expect(wedding).toContain("styles.dateBold");
    expect(wedding).toContain("styles.venueLine");
    // Invite35: wedding countdown is the quiet line.
    expect(wedding).toContain("CeremonyCountdownLine");
    expect(masthead).toContain("styles.dateBold");
    expect(masthead).toContain("styles.countdownTiles");
    expect(css).toContain(".countdownTiles > div > span");
    expect(occCss).toMatch(/\.countCell \{[^}]*border-radius: 16px;/s);
    expect(occasion).toContain("font-extrabold tabular-nums");
  });

  it("one filled reply verb; sealed tap pill filled too", () => {
    expect(wedding).toContain("styles.replyVerb");
    expect(masthead).toContain("styles.replyVerb");
    expect(css).toMatch(/\.envelope \.tapPill,\s*\.replyVerb \{[^}]*background: var\(--vivid\);[^}]*color: var\(--vivid-ink\);/s); // Identity34: lime action, gold seal-only
    expect(css).toContain(":global(html[dir=\"rtl\"]) .replyVerb { letter-spacing: 0; line-height: 1.5; }");
    expect(occasion).toContain("min-h-14");
  });

  it("named back navigation is a pill, labels unchanged", () => {
    const hall = read("src/components/invite/HallStep.tsx");
    const waiting = read("src/components/invite/WaitingForApproval.tsx");
    expect(hall).toContain("dict.backToInvitation");
    expect(hall).toMatch(/onClick=\{onBack\}[\s\S]{0,200}rounded-full border/);
    expect(waiting).toMatch(/onClick=\{onBackToMap\}[\s\S]{0,200}chrome-btn-secondary/);
  });

  it("persona-true absence: sealed card has no QR/countdown ghost", () => {
    expect(sealed).not.toMatch(/qr|Qr|QR|countdown|Countdown/);
    // Off sections stay data-gated in the open ceremony.
    expect(wedding).toContain('sections.includes("programme")');
    expect(wedding).toContain('sections.includes("countdown")');
  });

  it("preview = published: samples render the same ceremony components", () => {
    expect(read("src/components/invite/WeddingSampleCeremony.tsx"))
      .toContain('from "./WeddingCeremony"');
    expect(read("src/components/invite/GuestViewSample.tsx"))
      .toContain('from "./WeddingCeremony"');
    expect(read("src/components/invite/OccasionSampleCeremony.tsx"))
      .toContain('from "./OccasionCeremony"');
  });
});
