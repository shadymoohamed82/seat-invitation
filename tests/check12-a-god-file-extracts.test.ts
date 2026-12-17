/**
 * Check12 slice A — god-file extractions, behaviour preserved.
 *
 * InviteFlow.tsx → invite/story-progress.ts (story bar mapping),
 * useDashboard.ts → dashboard/apply-suggestion-notice.ts (per-seat
 * notice), useNewEventForm.ts → new-event/new-event-preview.ts
 * (venue-preview derivations). Verbatim moves + re-exports where a
 * public surface existed: re-exported symbols are the very same
 * functions (identity, not copies), so no caller changed.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as invite from "@/components/InviteFlow";
import * as story from "@/components/invite/story-progress";
import * as dash from "@/components/dashboard/useDashboard";
import * as notice from "@/components/dashboard/apply-suggestion-notice";
import { deriveNewEventPreview } from "@/components/new-event/new-event-preview";
import { DEFAULT_EVENT_THEME, type Venue } from "@/lib/types";

function lines(rel: string): number {
  const text = readFileSync(join(process.cwd(), rel), "utf8");
  return text.endsWith("\n") ? text.split("\n").length - 1 : text.split("\n").length;
}

describe("extracted files leave the ratchet (≤600, caps deleted)", () => {
  it("all three originals and their siblings are ≤600 lines", () => {
    for (const rel of [
      "src/components/InviteFlow.tsx",
      "src/components/invite/story-progress.ts",
      "src/components/dashboard/useDashboard.ts",
      "src/components/dashboard/apply-suggestion-notice.ts",
      "src/components/new-event/useNewEventForm.ts",
      "src/components/new-event/new-event-preview.ts",
    ]) {
      expect(lines(rel), rel).toBeLessThanOrEqual(600);
    }
  });

  it("ratchet names none of the three (2 legacy caps remain after agentic8 slice D, none raised)", () => {
    const ratchet = readFileSync(
      join(process.cwd(), "tests/eng-file-size-ratchet.test.ts"),
      "utf8",
    );
    expect(ratchet).not.toContain('"src/components/InviteFlow.tsx"');
    expect(ratchet).not.toContain('"src/components/dashboard/useDashboard.ts"');
    expect(ratchet).not.toContain('"src/components/new-event/useNewEventForm.ts"');
    const caps = ratchet.match(/"src\/[^"]+": \d+,/g) ?? [];
    expect(caps).toHaveLength(2);
  });
});

describe("story-progress (extracted from InviteFlow.tsx)", () => {
  it("re-exports are identical functions", () => {
    expect(invite.storyStepIndex).toBe(story.storyStepIndex);
    expect(invite.storySegments).toBe(story.storySegments);
  });

  it("step mapping + segments unchanged", () => {
    expect(story.storyStepIndex("invite")).toBe(0);
    expect(story.storyStepIndex("change-map")).toBe(1);
    expect(story.storyStepIndex("change-meal")).toBe(2);
    expect(story.storyStepIndex("card")).toBe(3);
    expect(story.storySegments("confirm")).toEqual([
      "filled",
      "filled",
      "half",
      "empty",
    ]);
    // No-hall guest: three frames, no ghost hall segment.
    expect(story.storySegments("confirm", ["invite", "confirm", "card"])).toEqual([
      "filled",
      "half",
      "empty",
    ]);
  });
});

describe("apply-suggestion-notice (extracted from useDashboard.ts)", () => {
  it("re-export is the identical function", () => {
    expect(dash.applySuggestionNotice).toBe(notice.applySuggestionNotice);
  });
});

describe("new-event-preview (extracted from useNewEventForm.ts)", () => {
  const venue = (id: string, layout: string, hallType: string | null) =>
    ({ id, layout, hallType, theme: DEFAULT_EVENT_THEME }) as unknown as Venue;
  const venues = [
    venue("banquet-hall", "round", "banquet"),
    venue("grand-hall", "round", null),
    venue("gala-hall", "round", "gala"),
    venue("retired-hall", "round", "cinema"),
  ];

  it("selected / shape / canonical round default unchanged", () => {
    const p = deriveNewEventPreview({
      venues,
      venueId: "gala-hall",
      dict: {} as never,
      lang: "en",
      dark: false,
    });
    expect(p.selected?.id).toBe("gala-hall");
    expect(p.shape).toBe("round");
    // Canonical Grand Hall wins over database order.
    expect(p.roundDefault?.id).toBe("grand-hall");
    // Retired hall types are never offered; picker order holds.
    expect(p.hallTypeVenues.map((v) => v.id)).toEqual([
      "gala-hall",
      "banquet-hall",
    ]);
    expect(p.orderedVenues(venues)).toHaveLength(venues.length);
  });

  it("previewTheme is identity in light, dark-derived in dark", () => {
    const light = deriveNewEventPreview({
      venues,
      venueId: "grand-hall",
      dict: {} as never,
      lang: "en",
      dark: false,
    });
    expect(light.previewTheme(DEFAULT_EVENT_THEME)).toBe(DEFAULT_EVENT_THEME);
    const dark = deriveNewEventPreview({
      venues,
      venueId: "grand-hall",
      dict: {} as never,
      lang: "en",
      dark: true,
    });
    expect(dark.previewTheme(DEFAULT_EVENT_THEME).ink).toBe(
      DEFAULT_EVENT_THEME.bg,
    );
  });

  it("unknown venue id: no selection, round shape fallback", () => {
    const p = deriveNewEventPreview({
      venues,
      venueId: "missing",
      dict: {} as never,
      lang: "en",
      dark: false,
    });
    expect(p.selected).toBeUndefined();
    expect(p.shape).toBe("round");
  });
});
