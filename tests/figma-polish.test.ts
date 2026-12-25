/**
 * Figma-polish round (base 7bf413d) — final polish + journey audit.
 * Pins: warm ivory/night chrome (no grey/white), gold-as-text
 * migration, bilingual error boundaries, viewport theme-color,
 * and the identity polish layer. Constants: flags untouched,
 * no automatic sending, guest/door no price/lock/jargon.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHROME_DARK, CHROME_LIGHT } from "@/lib/design-tokens";
import { contrastRatio } from "@/lib/types";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("figma polish — chrome joins the Arch-in-the-Night identity", () => {
  it("light chrome is ivory paper + ivory card, never grey/white", () => {
    expect(CHROME_LIGHT.bg).toBe("#FAF6EF");
    expect(CHROME_LIGHT.surface).toBe("#FFFDF8");
    expect(CHROME_LIGHT.ink).toBe("#2A1D13");
    expect(CHROME_LIGHT.ink3).toBe("#7A6748");
    expect(contrastRatio(CHROME_LIGHT.ink3, CHROME_LIGHT.bg)).toBeGreaterThanOrEqual(4.5);
  });
  it("dark chrome is the warm night scale, ivory ink", () => {
    expect(CHROME_DARK.bg).toBe("#171310");
    expect(CHROME_DARK.surface).toBe("#241D16");
    expect(CHROME_DARK.ink).toBe("#F5EEDD");
    expect(contrastRatio(CHROME_DARK.ink3, CHROME_DARK.overlay)).toBeGreaterThanOrEqual(4.5);
  });
  it("tokens.css mirrors the warm chrome in both modes (S9)", () => {
    const css = read("src/app/tokens.css");
    expect(css).toContain("--chrome-bg: #faf6ef");
    expect(css).toContain("--chrome-bg: #171310");
    expect(css).not.toContain("--chrome-bg: #faf9f7");
    expect(css).not.toContain("--chrome-surface: #ffffff");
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
  it("venue-surface gold text derives from the venue (eyebrowGold)", () => {
    expect(read("src/components/invite/ChangeStep.tsx")).toContain("eyebrowGold(theme)");
    expect(read("src/components/invite/ConfirmStep.tsx")).toContain("eyebrowGold(theme)");
    expect(read("src/components/invite/GuestAsk.tsx")).toContain("eyebrowGold(theme)");
    // S-B: SettingsGuestPreview deleted; editor preview is the
    // real guest renderer (eyebrowGold asserted above on it).
  });
  it("entry ticket eyebrow derives from the theme (eyebrowGold), no fixed gold", () => {
    const entry = read("src/components/invite/EntryCard.tsx");
    expect(entry).toContain("eyebrowGold(theme)");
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
    expect(err).toContain("var(--evergreen-12)");
    expect(err.replace(/\/\*[\s\S]*?\*\//g, "").toLowerCase()).not.toMatch(/price|subscription|lock/);
  });
  it("global error carries its own document and one language only", () => {
    const err = read("src/app/global-error.tsx");
    expect(err).toContain("seat-invitation-lang=ar");
    expect(err).toContain('dir={lang === "ar" ? "rtl" : "ltr"}');
    expect(err).toContain("#0d231a");
  });
  it("browser chrome theme-color follows ivory / evergreen night", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain("export const viewport");
    expect(layout).toContain('"#faf6ef"');
    expect(layout).toContain('"#0d231a"');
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
    // S9: one card radius = --card-radius (16px, was figma alias);
    // 44px primary = --cta-min-h on the single .btn-gold site.
    expect(identity).toContain("--card-radius: 16px");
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
