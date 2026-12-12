/**
 * Step 1 (integration round) — "Template tap applies in place".
 *
 * Pure coverage for the D6 decision (a template applies the hall
 * EXACTLY AS SAVED) and a source pin for the step-jump removal:
 *
 * - snapshotLayoutMatchesLiveVenue: true only when the snapshot
 *   layout is the live venue's layout table for table (the hall was
 *   never reshaped); false for a moved / added / removed / resized
 *   table or a changed seat count. The normalisation (accessible:
 *   false == absent, order-free by label) is pinned too — the
 *   snapshot writer omits accessible:false while the venue row
 *   stores it explicitly.
 * - applyTemplate (useNewEventForm.ts) contains no setStep call:
 *   applying a template fills the form in place and never moves the
 *   wizard. The hook itself is not renderable in this repo's test
 *   env (no DOM setup for the form), so the pin reads the source —
 *   the same pattern as tests/new-event-split.test.ts. The live
 *   behaviour (tap stays on step 1, banner names the template) is
 *   proven by the browser check, and the picker half by
 *   tests/template-picker-apply.test.ts.
 *
 * These tests fail before the fix: the old applyTemplate called
 * pickVenue (the live venue) for every built-in hall and jumped the
 * wizard with setStep(2) / setStep("review").
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { liveVenueLayout, snapshotLayoutMatchesLiveVenue } from "@/lib/shared/new-event-derived";
import { DEMO_LAYOUT, LEGACY_CINEMA_LAYOUT } from "@/features/seating";
import type { TableSpec } from "@/lib/types";
import type { Venue, VenueTheme } from "@/lib/types";

const THEME: VenueTheme = {
  bg: "#FAF6EF",
  surface: "#FFFDF8",
  ink: "#3B2A1E",
  muted: "#6B543F",
  gold: "#C9A227",
  goldDeep: "#B08D3C",
  burgundy: "#6D1A2D",
};

function venue(over: Partial<Venue> = {}): Venue {
  return {
    id: "grand-hall",
    name: "The Grand Hall",
    city: "Cairo",
    capacity: 120,
    layout: "round",
    hallType: null,
    features: null,
    photo: null,
    tagline: "",
    theme: THEME,
    layoutJson: null,
    isCustom: false,
    ...over,
  };
}

describe("liveVenueLayout", () => {
  it("a round venue resolves to the canonical round layout", () => {
    expect(liveVenueLayout(venue())).toEqual(DEMO_LAYOUT);
  });

  it("a stored layoutJson wins over the shape layout", () => {
    const generated: TableSpec[] = [
      { label: "T-01", kind: "round", x: 50, y: 50, vip: false, seats: 8 },
    ];
    expect(liveVenueLayout(venue({ layoutJson: generated }))).toEqual(generated);
  });

  it("a stored cinema venue resolves to the legacy rows", () => {
    expect(liveVenueLayout(venue({ layout: "cinema" }))).toEqual(
      LEGACY_CINEMA_LAYOUT,
    );
  });
});

describe("snapshotLayoutMatchesLiveVenue", () => {
  it("an unmodified snapshot matches the live round hall", () => {
    expect(snapshotLayoutMatchesLiveVenue(DEMO_LAYOUT, venue())).toBe(true);
  });

  it("a moved table does NOT match — the hall was reshaped", () => {
    const reshaped = DEMO_LAYOUT.map((t, i) =>
      i === 0 ? { ...t, x: t.x + 5 } : t,
    );
    expect(snapshotLayoutMatchesLiveVenue(reshaped, venue())).toBe(false);
  });

  it("an added table does NOT match", () => {
    const reshaped: TableSpec[] = [
      ...DEMO_LAYOUT,
      { label: "T-11", kind: "round", x: 50, y: 90, vip: false, seats: 6 },
    ];
    expect(snapshotLayoutMatchesLiveVenue(reshaped, venue())).toBe(false);
  });

  it("a removed table does NOT match", () => {
    expect(
      snapshotLayoutMatchesLiveVenue(DEMO_LAYOUT.slice(1), venue()),
    ).toBe(false);
  });

  it("a changed seat count does NOT match", () => {
    const reshaped = DEMO_LAYOUT.map((t, i) =>
      i === 0 ? { ...t, seats: t.seats - 2 } : t,
    );
    expect(snapshotLayoutMatchesLiveVenue(reshaped, venue())).toBe(false);
  });

  it("a VIP flip does NOT match", () => {
    const reshaped = DEMO_LAYOUT.map((t, i) =>
      i === 2 ? { ...t, vip: true } : t,
    );
    expect(snapshotLayoutMatchesLiveVenue(reshaped, venue())).toBe(false);
  });

  it("reordered tables still match — a reorder is the same hall", () => {
    expect(
      snapshotLayoutMatchesLiveVenue([...DEMO_LAYOUT].reverse(), venue()),
    ).toBe(true);
  });

  it("accessible:false on the live side matches an absent flag on the snapshot side", () => {
    // The venue row stores accessible:false explicitly (the
    // generators do); the snapshot writer omits it. Same hall.
    const live = venue({
      layoutJson: DEMO_LAYOUT.map((t, i) =>
        i === 0 ? { ...t, accessible: false } : t,
      ),
    });
    expect(snapshotLayoutMatchesLiveVenue(DEMO_LAYOUT, live)).toBe(true);
  });

  it("accessible:true on one side only does NOT match", () => {
    const reshaped = DEMO_LAYOUT.map((t, i) =>
      i === 0 ? { ...t, accessible: true } : t,
    );
    expect(snapshotLayoutMatchesLiveVenue(reshaped, venue())).toBe(false);
  });

  it("a generated hall-type layout matches its stored layoutJson", () => {
    const generated: TableSpec[] = [
      { label: "T-01", kind: "long", x: 50, y: 17, vip: true, seats: 12, hPct: 12, orient: "h", displayName: "Head Table" },
      { label: "T-02", kind: "round", x: 30, y: 50, vip: false, seats: 10 },
      { label: "T-03", kind: "round", x: 70, y: 50, vip: false, seats: 10, accessible: true },
    ];
    const gala = venue({ id: "gala-hall", hallType: "gala", layoutJson: generated });
    expect(snapshotLayoutMatchesLiveVenue(generated, gala)).toBe(true);
    expect(
      snapshotLayoutMatchesLiveVenue(
        generated.map((t) => (t.label === "T-02" ? { ...t, y: 55 } : t)),
        gala,
      ),
    ).toBe(false);
  });

  it("a stored cinema snapshot matches the legacy rows", () => {
    const cinema = venue({ layout: "cinema" });
    expect(
      snapshotLayoutMatchesLiveVenue(LEGACY_CINEMA_LAYOUT, cinema),
    ).toBe(true);
  });
});

describe("createSelectSeq — last-write-wins", () => {
  it("only the newest sequence is current", async () => {
    const { createSelectSeq } = await import("@/components/TemplatePicker");
    const seq = createSelectSeq();
    const first = seq.next();
    const second = seq.next();
    expect(seq.isCurrent(first)).toBe(false);
    expect(seq.isCurrent(second)).toBe(true);
  });

  it("a slow first select is stale once a second select starts", async () => {
    const { createSelectSeq } = await import("@/components/TemplatePicker");
    const seq = createSelectSeq();
    const preselect = seq.next();
    // The pre-select fetch is still in flight when the row tap
    // starts its select — the tap's number is newer, so the
    // pre-select's resolution must be dropped.
    const tap = seq.next();
    expect(seq.isCurrent(preselect)).toBe(false);
    expect(seq.isCurrent(tap)).toBe(true);
    // A third select retires the tap too.
    const third = seq.next();
    expect(seq.isCurrent(tap)).toBe(false);
    expect(seq.isCurrent(third)).toBe(true);
  });
});

describe("TemplatePicker — select consults the sequence guard (source pin)", () => {
  function pickerSource(): string {
    return fs.readFileSync(
      path.resolve(__dirname, "../src/components/TemplatePicker.tsx"),
      "utf8",
    );
  }

  it("select takes the next number and applies only while current", () => {
    const src = pickerSource();
    expect(src).toContain("selectSeqRef.current.next()");
    expect(src).toContain("selectSeqRef.current.isCurrent(seq)");
  });

  it("fetchOne reports state only while its sequence is current", () => {
    const src = pickerSource();
    expect(src).toContain("selectSeqRef.current.isCurrent(seq)");
    expect(src).toContain("templatesNeedsSignIn");
  });
});

describe("applyTemplate — no wizard jump (source pin)", () => {
  function applyTemplateSource(): string {
    const src = fs.readFileSync(
      // Row 5 slice 5G: applyTemplate lives in the template-actions
      // factory; the pin follows the code.
      path.resolve(
        __dirname,
        "../src/components/new-event/new-event-template-actions.ts",
      ),
      "utf8",
    );
    const start = src.indexOf("function applyTemplate(");
    const end = src.indexOf("function clearTemplate()", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    return src.slice(start, end);
  }

  it("applyTemplate never calls setStep — the host stays on step 1", () => {
    expect(applyTemplateSource()).not.toContain("setStep(");
  });

  it("applyTemplate decides live-vs-snapshot through the D6 matcher", () => {
    const body = applyTemplateSource();
    expect(body).toContain("snapshotLayoutMatchesLiveVenue");
    expect(body).toContain("pickVenue(venue)");
  });
});
