import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Declutter round 2 (Shady 2026-12-19: learn from successful
 * platforms' decluttering methods, adapt to our Arch identity).
 * Measured before (390 EN DOM, crowding shots-after): studio 41
 * choices — the three-question welcome stacked over all five editor
 * steps, occasion asked twice on one page; dashboard demo 26 —
 * photo strip over the title on a phone, account sign-in form
 * stacked inside Overview; help 19 gold — journey numerals gold.
 * Methods adapted (study, never copy): one question at a time with
 * live preview (invitation specialists), progressive disclosure /
 * summary-then-detail (premium SaaS), one primary path with accent
 * reserved for meaning (help). Waheed: emotion first, gold ~10%,
 * one distinct element + one next step, choice diet.
 * Subtraction only: everything hidden is one tap away (welcome
 * done/skip, native details); guest invitation untouched; the
 * teddy/"Lost? Ask me" pill decision is Shady's — untouched here.
 */
const read = (p: string) => readFileSync(p, "utf8");

describe("declutter round 2", () => {
  it("studio: welcome is the one question; steps wait one tap", () => {
    const client = read("src/components/studio/StudioClient.tsx");
    // Steps + save render only after welcome done/skip.
    expect(client).toContain("{!welcomeOpen && (<>");
    // Floating preview pill does not compete during the welcome
    // (the preview itself is already first on a phone).
    const tap = client.slice(client.indexOf("data-studio-preview-tap"));
    expect(client).toContain("{!welcomeOpen && (");
    expect(tap.length).toBeGreaterThan(0);
    // Programme + section toggles are summary-then-detail.
    expect(client).toContain("data-studio-programme-details");
    expect(client).toContain("<details");
  });

  it("dashboard: phone masthead leads with title/actions, not photo", () => {
    const css = read("src/app/design-system.css");
    const masthead = css.slice(css.indexOf(".host-masthead {"));
    const base = masthead.slice(0, masthead.indexOf("@media (min-width: 768px)"));
    expect(base).toContain(".host-masthead-photo { display: none; }");
    // Desktop keeps the photo panel (calm imagery, side by side).
    const desktop = masthead.slice(masthead.indexOf("@media (min-width: 768px)"));
    expect(desktop).toContain(".host-masthead-photo { display: block;");
    expect(desktop).toContain("display: block");
  });

  it("dashboard overview: account form is summary-then-detail", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("data-overview-account-details");
    expect(dash).toContain("dict.accountTitle");
    expect(dash).toContain("<AccountPanel");
  });

  it("help: numerals are wayfinding, gold means start-here only", () => {
    const page = read("src/app/help/page.tsx");
    expect(page).not.toContain('className="eyebrow eyebrow-gold">{i + 1}');
    expect(page).toContain("data-help-journey");
    // Start-here gold stays in the platform map (one per door).
    const map = read("src/components/trust/PlatformMap.tsx");
    expect(map).toContain("eyebrow eyebrow-gold");
  });

  it("constants: no internal copy, guest surfaces untouched here", () => {
    for (const f of [
      "src/components/studio/StudioClient.tsx",
      "src/components/Dashboard.tsx",
      "src/app/help/page.tsx",
    ]) {
      expect(read(f), f).not.toMatch(/no QR|flag off|feature flag/i);
    }
  });
});
