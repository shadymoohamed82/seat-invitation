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
    // Product41 stronger: names larger still, RTL clamp named.
    expect(css).toContain("font-size: clamp(3.4rem, 16vw, 4.6rem)");
    expect(css).toContain("font-size: clamp(3rem, 14vw, 4.1rem)");
    expect(css).toContain("font-size: clamp(2.7rem, 13vw, 3.7rem)"); // Product41 Dusk, larger
    // Arabic names: Amiri bold, generous line-height, no spacing.
    expect(css).toContain("line-height: 1.38; letter-spacing: 0;");
    expect(css).toContain('.worldLinen .names, .worldWinter .names {');
    expect(css).toContain('font-family: "Amiri", serif; font-weight: 700;');
    expect(occCss).toContain(".nameScript { font-size: clamp(3.3rem, 15.5vw, 4.2rem); }");
    // Engagement Arabic voice lives in the world module now;
    // dead nameEngagement/nameGraduation classes deleted.
    expect(occCss).not.toContain("nameEngagement");
    expect(occCss).not.toContain("nameGraduation");
  });

  it("seal is a round gold medallion; square design variant survives", () => {
    expect(css).toMatch(/\.sealRing \{[^}]*transform: none; border-radius: 50%;/s);
    expect(css).toContain('[data-seal="square"] .sealRing');
    expect(sealed).toContain("styles.sealWax");
    // Delete-first: seal lives on sealed + closing only; the
    // open hero's distinct element is the names, no seal repeat.
    expect(wedding).not.toContain('data-part="hero-seal"');
    expect(masthead).toContain('data-part="hero-seal"');
    // Professional worlds never wear the wedding seal.
    expect(masthead).toContain("{!professional && (");
  });

  it("celebration atmosphere: arch halo only, sparkle layer deleted", () => {
    expect(sealed).toContain("styles.archGlow");
    expect(sealed).not.toContain("sparkles");
    expect(wedding).not.toContain("sparkles");
    expect(css).not.toContain(".sparkles");
    expect(css).toContain("drop-shadow(0 22px 38px");
  });

  it("bold date hierarchy and countdown tiles on open + masthead", () => {
    expect(wedding).toContain("styles.dateBold");
    expect(wedding).toContain("styles.venueLine");
    // Invite35: wedding countdown is the quiet line.
    expect(wedding).toContain("CeremonyCountdownTiles");
    expect(masthead).toContain("styles.dateBold");
    expect(masthead).toContain("styles.countdownTiles");
    expect(css).toContain(".countdownCell span"); // Product41 named cells
    expect(occCss).toMatch(/\.countCell \{[^}]*border-radius: 16px;/s);
    expect(occasion).toContain("font-extrabold tabular-nums");
  });

  it("one filled reply verb; sealed tap pill filled too", () => {
    expect(wedding).toContain("styles.replyVerb");
    expect(masthead).toContain("styles.replyVerb");
    expect(css).toMatch(/\.envelope \.tapPill,\s*\.replyVerb \{[^}]*background: var\(--ceremony-gold, var\(--w-accent\)\);[^}]*color: #2a1d13;/s); // Coherence44: gold verb inside the art
    expect(css).toContain(":global(html[dir=\"rtl\"]) .replyVerb { letter-spacing: 0; line-height: 1.5; }");
    expect(occasion).toContain("min-h-14");
  });

  it("named back navigation is a pill, labels unchanged", () => {
    const hall = read("src/components/invite/HallStep.tsx");
    const waiting = read("src/components/invite/WaitingForApproval.tsx");
    expect(hall).toContain("dict.backToInvitation");
    expect(hall).toMatch(/onClick=\{onBack\}[\s\S]{0,200}rounded-full border/);
    expect(waiting).toMatch(/onClick=\{onBackToMap\}[\s\S]{0,200}btn-secondary/);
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
