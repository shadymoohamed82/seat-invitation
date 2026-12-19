import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Declutter round 3 (Shady 2026-12-19: focus on OUR crowding;
 * successful-platform methods study-never-copy, Arch identity).
 * Before (390 EN DOM): templates?persona=weddings 26 choices /
 * 577 words / H5834 — masthead prose + photo + persona panel
 * (who+ritual+3 rows+opt-ins) before any invitation card;
 * door edition mark between header and the work card;
 * dashboard Overview readiness+journey+exceptions+stats+meals
 * stacked, three competing "what next" systems, freeze gold;
 * signed-in empty home: search palette over zero occasions +
 * legacy-claim form card full height; help password/API full
 * cards beside map+journeys+price+refunds.
 * Methods: gallery previews carry the choice (prose summary-
 * then-detail), dashboard status->exceptions->one next step
 * (exceptions first, assistant summary-then-detail), door is a
 * scoped operational tool (work leads, edition quiet at foot),
 * search only over something, rare detail one tap away.
 * Waheed: emotion first, gold ~10% one next, choice diet, calm.
 * Subtraction/disclosure only, existing words only; guest
 * invitation untouched; teddy/"Lost? Ask me" pill UNDECIDED —
 * untouched here.
 */
const read = (p: string) => readFileSync(p, "utf8");

describe("declutter round 3", () => {
  it("templates persona: journey rows are summary-then-detail", () => {
    const panel = read("src/app/templates/PersonaWorld.tsx");
    expect(panel).toContain("data-persona-journey-details");
    expect(panel).toContain("journey.shortJourney");
    // Who + ritual + preview stay visible (emotion first);
    // rows + opt-ins wait one tap, nothing deleted.
    expect(panel.indexOf("journey.ritual")).toBeLessThan(
      panel.indexOf("data-persona-journey-details"),
    );
    expect(panel.indexOf("data-persona-journey-details")).toBeLessThan(
      panel.indexOf("journey.optIns"),
    );
    expect(panel).toContain("journey.previewLabel");
  });

  it("door: work leads, edition mark quiet at the foot", () => {
    const door = read("src/features/door/door-picker.tsx");
    expect(door).toContain("<EditionMark dict={dict} />");
    expect(door.indexOf("dict.checkinPickEvent")).toBeLessThan(
      door.indexOf("<EditionMark"),
    );
  });

  it("dashboard overview: exceptions first, assistant disclosed", () => {
    const dash = read("src/components/Dashboard.tsx");
    const overview = dash.slice(
      dash.indexOf('placeProps("overview")'),
      dash.indexOf('placeProps("guests")'),
    );
    expect(overview.indexOf("<ExceptionInbox")).toBeLessThan(
      overview.indexOf("<EventReadiness"),
    );
    expect(overview.indexOf("<ExceptionInbox")).toBeLessThan(
      overview.indexOf("<AiJourneyStrip"),
    );
    const strip = read("src/components/ai-journey/AiJourneyStrip.tsx");
    expect(strip).toContain("data-ai-journey-details");
    expect(strip).toContain("openPanel");
  });

  it("dashboard: freeze action is quiet, gold is the one next", () => {
    const freeze = read("src/components/dashboard/CateringFreeze.tsx");
    expect(freeze).not.toContain("var(--ink-on-gold)");
    expect(freeze).toContain("dict.calmFreezeNow");
  });

  it("signed-in home: no search over nothing, claim disclosed", () => {
    const home = read("src/app/home/page.tsx");
    const signedIn = home.slice(home.indexOf("SignedInHome"));
    expect(signedIn).toContain("data-home-claim-details");
    expect(signedIn.indexOf("data-home-claim-details")).toBeLessThan(
      signedIn.indexOf("<ClaimLegacyEvent"),
    );
    // Palette renders only when occasions exist to search.
    const palette = signedIn.slice(
      Math.max(0, signedIn.indexOf("<HomeCommandPalette") - 200),
      signedIn.indexOf("<HomeCommandPalette"),
    );
    expect(palette).toMatch(/length > 0|hasOccasions/);
  });

  it("help: password + API are summary-then-detail", () => {
    const help = read("src/app/help/page.tsx");
    expect(help).toContain("data-help-password-details");
    expect(help).toContain("data-help-api-details");
    // Price + refunds stay full cards (buyer questions).
    expect(help).toContain("pricePreviewTitle");
    expect(help).toContain('id="refunds"');
  });

  it("constants: no internal copy on touched surfaces", () => {
    for (const f of [
      "src/app/templates/PersonaWorld.tsx",
      "src/features/door/door-picker.tsx",
      "src/components/Dashboard.tsx",
      "src/app/home/page.tsx",
      "src/app/help/page.tsx",
    ]) {
      expect(read(f), f).not.toMatch(/no QR|flag off|feature flag/i);
    }
  });
});
