/**
 * Wave 1 Slice 5 — accessibility labels quick wins (Wave 0 §5.5).
 *
 * Pins, so the defects cannot quietly return:
 * 1. Every dashboard <select> carries an explicit aria-label from
 *    the dictionary (EN+AR). Axe flagged 3 critical select-name
 *    nodes (swap ×2, rules guest picker); the other dashboard
 *    selects relied on implicit wrapping labels or a generic
 *    section title — all 9 now name themselves.
 * 2. Hall-map aria-labels sit on elements with a role
 *    (aria-prohibited-attr ×2 on the VIP crown spans; the venue
 *    feature zones carried the same defect).
 * 3. The gold eyebrow passes AA on its real backgrounds: the
 *    chrome token pair (--gold-eyebrow, gated by
 *    design-token-contrast.test.ts) and the venue-derived
 *    eyebrowGold() for every built-in venue, light and
 *    dark-derived — a fixed deep gold would vanish on the dark
 *    venues in light mode.
 *
 * Source-scan pins follow the design-token contrast test's
 * precedent (no DOM test setup in this repo); the rendered proof
 * is the axe re-run in the slice report.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, eyebrowGold, toDarkTheme } from "@/lib/types";
import { DEFAULT_VENUES } from "@/features/seating";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (rel: string) =>
  fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

const DASHBOARD_SELECT_FILES = [
  "src/components/dashboard/ApprovalQueue.tsx",
  "src/components/dashboard/BulkSeating.tsx",
  "src/components/dashboard/PrintSection.tsx",
  "src/components/dashboard/SeatingRuleAddForm.tsx",
  "src/components/dashboard/SwapSection.tsx",
  "src/components/dashboard/VipAssign.tsx",
];

describe("dashboard selects — every one has an accessible name", () => {
  it.each(DASHBOARD_SELECT_FILES)("%s", (file) => {
    const src = read(file);
    // Opening tags only: up to the line that closes the tag with
    // a lone ">". (A [^>]* scan would stop inside onChange arrows.)
    const selects = src.match(/<select\b[\s\S]*?\n\s*>/g) ?? [];
    expect(selects.length).toBeGreaterThan(0);
    for (const tag of selects) {
      expect(tag, `${file}: select without aria-label`).toMatch(
        /aria-label=\{dict\.\w+\}/,
      );
    }
  });

  it("the new label strings exist in both dictionaries", () => {
    for (const dict of [en, ar]) {
      expect(dict.swapFirstGuest.length).toBeGreaterThan(0);
      expect(dict.swapSecondGuest.length).toBeGreaterThan(0);
      expect(dict.swapFirstGuest).not.toBe(dict.swapSecondGuest);
      expect(dict.queueFilterTableLabel.length).toBeGreaterThan(0);
    }
    // Language purity: the AR names carry no Latin words.
    expect(ar.swapFirstGuest).not.toMatch(/[A-Za-z]/);
    expect(ar.swapSecondGuest).not.toMatch(/[A-Za-z]/);
    expect(ar.queueFilterTableLabel).not.toMatch(/[A-Za-z]/);
  });
});

describe("hall map — aria-label only where a role allows it", () => {
  it("VIP crown spans are role=img", () => {
    const src = read("src/components/seat-map/SeatMapTables.tsx");
    const crowns = src.match(/title=\{dict\.vipReserved\}[\s\S]{0,80}?aria-label=\{dict\.vipReserved\}/g) ?? [];
    expect(crowns).toHaveLength(2);
    for (const crown of crowns) expect(crown).toContain('role="img"');
  });

  it("venue feature zones are role=img", () => {
    const src = read("src/components/seat-map/SeatMapChrome.tsx");
    expect(src).toMatch(
      /title=\{featureLabel\(f\.label, dict\)\}\s+role="img"\s+aria-label=\{featureLabel\(f\.label, dict\)\}/,
    );
  });
});

describe("gold eyebrow — AA on every real background", () => {
  it("eyebrowGold passes ≥4.5:1 on every venue, light and dark-derived", () => {
    for (const venue of DEFAULT_VENUES) {
      for (const theme of [venue.theme, toDarkTheme(venue.theme)]) {
        const ratio = contrastRatio(eyebrowGold(theme), theme.bg);
        expect(
          ratio,
          `${venue.id} bg ${theme.bg}: eyebrow ${eyebrowGold(theme)} = ${ratio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("a dark venue keeps its own gold untouched (already passing)", () => {
    const metro = DEFAULT_VENUES.find((v) => v.theme.bg === "#14100D");
    expect(metro).toBeDefined();
    expect(eyebrowGold(metro!.theme)).toBe(metro!.theme.gold);
  });

  it("the chrome eyebrow uses the token class, never an inline gold hex", () => {
    const host = read("src/components/HostHeader.tsx");
    // Identity34: eyebrow rendering moved to the PageIntro owner;
    // the token-class pin follows it, HostHeader still passes it.
    expect(host).toContain("<PageIntro eyebrow={eyebrow}");
    expect(read("src/components/shared/page-intro.tsx")).toContain(
      'className="eyebrow eyebrow-gold"',
    );
    expect(host).not.toContain("#C9A227");
    const dash = read("src/components/dashboard/DashboardHeader.tsx");
    // Transform2: the masthead's repeated room eyebrow is deleted
    // outright (the rooms nav names the place) — no eyebrow, and
    // still never an inline gold hex on chrome.
    expect(dash).not.toContain("eyebrow");
    expect(dash).not.toContain("color: theme.gold");
    expect(dash).not.toContain("#C9A227");
  });
});
