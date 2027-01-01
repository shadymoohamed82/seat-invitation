/**
 * Figma-polish round (base 7bf413d) — final polish + journey audit.
 * Pins superseded by Identity33 (approved boards 2026-12-30):
 * cloud light / deep-night dark chrome, vivid lime the one
 * action, gold-as-text migration inside invitation worlds,
 * bilingual error boundaries, viewport theme-color, one card
 * radius. Constants: flags untouched, no automatic sending,
 * guest/door no price/lock/jargon.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHROME_DARK, CHROME_LIGHT } from "@/lib/design-tokens";
import { contrastRatio } from "@/lib/types";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("figma polish — chrome joins the one Identity33 system", () => {
  it("light chrome is cloud ground + white cloud surface, deep-sky ink", () => {
    expect(CHROME_LIGHT.bg).toBe("#EEF6FF");
    expect(CHROME_LIGHT.surface).toBe("#FFFFFF");
    expect(CHROME_LIGHT.ink).toBe("#06263F");
    expect(CHROME_LIGHT.ink3).toBe("#47657C");
    expect(CHROME_LIGHT.accentSolid).toBe("#C8F542");
    expect(CHROME_LIGHT.onAccent).toBe("#0A1A05");
    expect(contrastRatio(CHROME_LIGHT.ink, CHROME_LIGHT.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(CHROME_LIGHT.ink3, CHROME_LIGHT.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(CHROME_LIGHT.ink3, CHROME_LIGHT.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(CHROME_LIGHT.onAccent, CHROME_LIGHT.accentSolid)).toBeGreaterThanOrEqual(4.5);
  });
  it("dark chrome is the deep-night scale, cloud ink, vivid action", () => {
    expect(CHROME_DARK.bg).toBe("#0B1740");
    expect(CHROME_DARK.surface).toBe("#101D42");
    expect(CHROME_DARK.ink).toBe("#EEF3FF");
    expect(CHROME_DARK.ink3).toBe("#A9BDE6");
    expect(CHROME_DARK.accentSolid).toBe("#C8F542");
    expect(CHROME_DARK.onAccent).toBe("#0A1A05");
    expect(contrastRatio(CHROME_DARK.ink, CHROME_DARK.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(CHROME_DARK.ink3, CHROME_DARK.overlay)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(CHROME_DARK.accent, CHROME_DARK.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(CHROME_DARK.onAccent, CHROME_DARK.accentSolid)).toBeGreaterThanOrEqual(4.5);
  });
  it("tokens.css mirrors the cloud/night chrome in both modes (S9)", () => {
    const css = read("src/app/tokens.css");
    expect(css).toContain("--chrome-bg: #eef6ff");
    expect(css).toContain("--chrome-bg: #0b1740");
    expect(css).toContain("--chrome-surface: #ffffff");
    expect(css).toContain("--chrome-surface: #101d42");
    expect(css).toContain("--chrome-accent-solid: #c8f542");
    expect(css).not.toContain("--chrome-bg: #faf6ef");
    expect(css).not.toContain("--chrome-bg: #171310");
  });
});

describe("figma polish — gold is never failing text on light", () => {
  it("door VIP / already-in lines use the eyebrow gold pair", () => {
    const door = read("src/components/door/door-scan-sections.tsx");
    expect(door).not.toContain('color: "#C9A227"');
    expect(door).toContain("var(--gold-eyebrow)");
  });
  it("monograms use accent-strong; event card carries no gold text at all", () => {
    for (const p of [
      "src/app/home/HomeProfile.tsx",
      "src/app/home/profile/ProfileIdentitySections.tsx",
    ]) {
      expect(read(p), p).not.toContain('color: "#C9A227"');
      expect(read(p), p).toContain("var(--chrome-accent-strong)");
    }
    // Design transformation B deleted the giant gold date numeral
    // from every card — stronger than recolouring it: the date is
    // one quiet ink line, gold survives only as border/chip fill,
    // never as text that can fail contrast on light.
    const card = read("src/app/home/EventCard.tsx");
    expect(card).not.toContain('color: "#C9A227"');
    expect(card).not.toContain('color: "var(--brand-gold)"');
    expect(card).not.toContain("var(--chrome-accent-strong)");
    expect(card).toContain('className="chrome-ink-2 mt-1 text-sm leading-relaxed"');
    expect(card).toContain("formatPartyPeople");
  });
  it("door-setup done check is ink on gold, never white on gold", () => {
    const checklist = read("src/components/dashboard/DoorSetupChecklist.tsx");
    // designdepth2 tokenised the raw ink hex; the pin follows the token
    // and proves it still resolves to the same ink, not white.
    expect(checklist).toContain('step.done ? "var(--ink-on-gold)"');
    expect(checklist).not.toContain('step.done ? "#fff"');
    expect(checklist).not.toContain("#2a1d13");
    expect(read("src/app/tokens.css")).toContain("--ink-on-gold: #2a1d13");
  });
  it("working-step eyebrows ride the muted pair, never gold text (Invite35 chrome)", () => {
    // WorldClass39: ChangeStep title is a real h2 (no eyebrow at
    // all); ConfirmStep eyebrow stays on the muted pair.
    const change = read("src/components/invite/ChangeStep.tsx");
    expect(change).toContain("<h2");
    expect(change).not.toContain("eyebrowGold");
    const confirm = read("src/components/invite/ConfirmStep.tsx");
    expect(confirm).toContain('className="eyebrow text-center" style={{ color: theme.muted }}');
    expect(confirm).not.toContain("eyebrowGold");
    const ask = read("src/components/invite/GuestAsk.tsx");
    expect(ask).toContain("chrome-ink-2");
    expect(ask).not.toContain("eyebrowGold");
    // S-B: SettingsGuestPreview deleted; editor preview is the
    // real guest renderer (eyebrowGold asserted above on it).
  });
  it("entry ticket eyebrow rides the muted pair, no gold text (Invite35 chrome)", () => {
    const entry = read("src/components/invite/EntryCard.tsx");
    expect(entry).toContain('className="eyebrow" style={{ color: theme.muted }}');
    expect(entry).not.toContain("eyebrowGold");
    expect(entry.toLowerCase()).not.toContain("#6e5613");
  });
});

describe("figma polish — no guest/door dead end on error", () => {
  it("route error boundary is bilingual, arch, retry + home, no jargon", () => {
    const err = read("src/app/error.tsx");
    expect(err).toContain("useLang");
    expect(err).toContain("dict.errorTitle");
    expect(err).toContain("dict.tryAgain");
    expect(err).toContain("var(--arch-radius)");
    // Identity33 cloud/night card, what + remedy, vivid retry —
    // no evergreen/xmas third identity on the error surface.
    expect(err).toContain("var(--chrome-surface)");
    expect(err).toContain("var(--chrome-ink)");
    expect(err).toContain("dict.errorWhy");
    expect(err).toContain("dict.errorNext");
    expect(err).toContain("btn-gold");
    expect(err).not.toContain("evergreen");
    expect(err).not.toContain("xmas");
    expect(err.replace(/\/\*[\s\S]*?\*\//g, "").toLowerCase()).not.toMatch(/price|subscription|lock/);
  });
  it("global error carries its own document and one language only", () => {
    const err = read("src/app/global-error.tsx");
    expect(err).toContain("seat-invitation-lang=ar");
    expect(err).toContain('dir={lang === "ar" ? "rtl" : "ltr"}');
    expect(err).toContain('dark ? "#0b1740" : "#eef6ff"');
    expect(err).toContain('"#c8f542"');
    expect(err).not.toContain("#0d231a");
    expect(err).not.toContain("#153222");
  });
  it("browser chrome theme-color follows cloud / deep night", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain("export const viewport");
    expect(layout).toContain('"#eef6ff"');
    expect(layout).toContain('"#0b1740"');
    expect(layout).not.toContain("#faf6ef");
    expect(layout).not.toContain("#0d231a");
    expect(layout).toContain('viewportFit: "cover"');
  });
});

describe("figma polish — identity layer consistency", () => {
  const identity = read("src/app/tokens.css") + read("src/app/identity.css") + read("src/app/globals.css"); // S9
  it("Figma aliases resolve through identity tokens", () => {
    expect(identity).toContain("--figma-ivory: var(--chrome-bg)");
    expect(identity).toContain("--figma-evergreen: var(--evergreen-12)");
    expect(identity).toContain("--figma-radius-arch: var(--arch-radius)");
  });
  it("one card radius, 44px primary target", () => {
    // Identity33: one card radius = --card-radius 26px; the
    // Figma alias resolves through it (one source, no second
    // radius). 44px primary = --cta-min-h on .btn-gold.
    expect(identity).toContain("--card-radius: 26px");
    expect(identity).toContain("--figma-radius-card: var(--card-radius)");
    expect(identity).not.toContain("--card-radius: 16px");
    expect(identity).toContain("border-radius: var(--card-radius)");
    expect(identity).toContain("--cta-min-h: 2.75rem");
    expect(identity).toContain("min-height: var(--cta-min-h)");
  });
  it("phone fields are 16px (no iOS focus zoom), tap flash off", () => {
    expect(identity).toContain("input, select, textarea { font-size: 16px; }");
    expect(identity).toContain("-webkit-tap-highlight-color: transparent");
  });
  it("forced-colors keeps a visible focus ring", () => {
    expect(identity).toContain("@media (forced-colors: active)");
    expect(identity).toContain("outline: 2px solid Highlight");
  });
});
