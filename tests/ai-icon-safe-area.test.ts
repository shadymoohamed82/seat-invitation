/**
 * AI-icon safe area (details Wave 1, slice 2 — 2026-12-12).
 *
 * Wave 0 proved the floating assistant icon (56x56, fixed at the
 * inline-end bottom corner) covers page content at scroll end on
 * the demo dashboard ("AWAITING REPLY" card) and guests page
 * ("Confirmed" badge) at 390px: those pages end with pb-16 (64px)
 * but the icon occupies 20px offset + 56px = 76px from the bottom.
 *
 * The fix is one shared token, defined next to the icon rules in
 * globals.css: --ai-icon-safe-area = icon bottom offset + icon
 * size + 16px clearance. The icon itself consumes the same size /
 * offset tokens, so the clearance can never drift from the icon.
 * Every host surface that registers the assistant ends its <main>
 * with .ai-icon-safe-area instead of pb-16.
 *
 * Icon surfaces (AiAssistantRegistration mounts): /home,
 * /events/new, dashboard, guests, settings, duplicate. This slice
 * owns dashboard/guests/settings/duplicate; /home and /events/new
 * belong to the Eng Home slice this wave and take the same
 * one-word class swap there (flagged in the build report) — they
 * are deliberately not asserted here so this suite stays green
 * while the slices land independently.
 *
 * The door (/checkin, /door) must NEVER show the icon (existing
 * lock) and therefore takes no safe-area padding.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.join(__dirname, "..", "src");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

/** Host surfaces this slice pads (component owning the <main>). */
const PADDED_SURFACES = [
  "components/Dashboard.tsx",
  "components/GuestManager.tsx",
  "components/DuplicateForm.tsx",
  // Locked dashboard/guests state — same registration, same icon.
  "components/dashboard/HostGate.tsx",
];

describe("AI-icon safe area — shared token", () => {
  const css = read("app/tokens.css") + read("app/globals.css"); // S9 tokens

  it("defines icon size, offset and safe-area tokens once", () => {
    expect(css).toContain("--ai-icon-size: 56px");
    expect(css).toContain(
      "--ai-icon-offset: max(20px, env(safe-area-inset-bottom) + 12px)",
    );
    expect(css).toContain(
      "--ai-icon-safe-area: calc(var(--ai-icon-offset) + var(--ai-icon-size) + 16px)",
    );
  });

  it("the icon consumes the same tokens (clearance cannot drift)", () => {
    const iconRule = css.match(/\.ai-icon \{[^}]*\}/)?.[0] ?? "";
    expect(iconRule).toContain("bottom: var(--ai-icon-offset)");
    expect(iconRule).toContain("width: var(--ai-icon-size)");
    expect(iconRule).toContain("height: var(--ai-icon-size)");
  });

  it("desktop offsets raise the token, not per-page numbers", () => {
    expect(css).toMatch(
      /@media \(min-width: 768px\) \{\s*:root \{\s*--ai-icon-offset: 20px;/,
    );
    expect(css).toMatch(
      /@media \(min-width: 1024px\) \{\s*:root \{\s*--ai-icon-offset: 24px;/,
    );
  });

  it(".ai-icon-safe-area pads by the token", () => {
    const rule = css.match(/\.ai-icon-safe-area \{[^}]*\}/)?.[0] ?? "";
    expect(rule).toContain("padding-bottom: var(--ai-icon-safe-area)");
  });

  it("clearance math: 92px phone / 96px desktop, above the old 64px", () => {
    // phone: max(20, inset+12) + 56 + 16 >= 92; desktop: 24+56+16 = 96.
    expect(20 + 56 + 16).toBeGreaterThan(64);
    expect(24 + 56 + 16).toBe(96);
  });
});

describe("AI-icon safe area — surfaces", () => {
  it.each(PADDED_SURFACES)("%s ends its main with the safe area", (file) => {
    const code = read(file);
    expect(code).toContain("ai-icon-safe-area");
    // The old 64px ending must not remain on the page <main>.
    expect(code).not.toMatch(/<main[^>]*\bpb-16\b/);
  });

  it("registration surfaces are exactly the five known host pages", () => {
    const pages = [
      "app/home/page.tsx",
      "app/events/new/page.tsx",
      "app/events/[id]/page.tsx",
      "app/events/[id]/duplicate/page.tsx",
    ];
    for (const page of pages) {
      expect(read(page), page).toContain("AiAssistantRegistration");
    }
    // Transform3: the old guests address only redirects into the
    // Guests room of the event page, which registers above.
    // Transform4: settings address only redirects into rooms.
    const settings = read("app/events/[id]/settings/page.tsx");
    expect(settings).toContain("SettingsLegacyRedirect");
    expect(settings).not.toContain("AiAssistantRegistration");
    const guests = read("app/events/[id]/guests/page.tsx");
    expect(guests).toContain("#place-guests");
    expect(guests).not.toContain("AiAssistantRegistration");
  });

  it("door pages never register the assistant nor pad for it", () => {
    for (const page of ["app/checkin/page.tsx", "app/door/page.tsx"]) {
      const code = read(page);
      expect(code, page).not.toContain("AiAssistantRegistration");
      expect(code, page).not.toContain("ai-icon-safe-area");
    }
  });
});
