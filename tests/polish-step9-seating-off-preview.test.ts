/**
 * Step 9 polish (item 8) — the seating-off venue map preview.
 *
 * EVIDENCE: a seating-off template fill keeps the hall (venueId set)
 * and is born with ZERO tables (server fans out none), but Step 2
 * still showed the venue's full table map — and, in the hall-type
 * branch, the counts line ("120 seats · 10 tables"). The host sees
 * seats that will never exist.
 *
 * DECISION (hide, in both places the map is the EVENT's preview):
 * when the applied template carried seatingOff, Step 2 shows no
 * table map anywhere — the venue cards keep name / city / capacity /
 * theme (the LOOK the host is still picking), and one seating-off
 * line (dict.seatingOffWhat, already bilingual) names the state at
 * the top. The hall-type branch also drops its counts line (it
 * counts tables that will not exist). The review screen does the
 * same for a custom hall: no twin map, no seat/table counts, the
 * seating-off line instead. The Step 1 picker banner already names
 * the state; Step 2 and review no longer contradict it.
 *
 * SCOPE NOTE: the generic grid's and custom theme cards' maps are
 * hidden too — not just the selected card's. seatingOff survives a
 * venue switch (pickVenue never clears the carried flag), so every
 * card's map would show tables the event will not have. The cards
 * remain fully pickable: the choice is the hall's look, and the
 * look is still visible in each card's theme.
 *
 * Harness: static markup (m7 pattern) — no effects run, so no
 * jsdom is needed. "T-01" is the map's fingerprint: it renders
 * only when a SeatMap draws tables.
 */
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";import { dicts } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import StepLook from "@/components/new-event/StepLook";
import StepReview from "@/components/new-event/StepReview";
import { DEFAULT_VENUES } from "@/features/seating";
import { generateLayout } from "@/features/seating";
import type { NewEventFormState } from "@/components/new-event/useNewEventForm";
import type { TableWithSeats } from "@/lib/types";

// Vitest/esbuild compiles JSX with the classic runtime while Next
// uses the automatic one — components import no React, so expose it
// globally for this render test only (m7 pattern).
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => {} }),
  usePathname: () => "/events/new",
  useSearchParams: () => new URLSearchParams(),
}));

const GRAND_HALL = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!;
const GALA_HALL = DEFAULT_VENUES.find((v) => v.id === "gala-hall")!;
const METROPOLITAN = DEFAULT_VENUES.find((v) => v.id === "metropolitan-ballroom")!;

const SPEC = {
  roundTables: 8,
  seatsPerRound: 8,
  longTables: 0,
  seatsPerLong: 20,
  vipTables: 0,
  danceFloor: true,
};

function previewTables(): TableWithSeats[] {
  const { tables } = generateLayout(SPEC);
  return tables.map((t) => ({
    ...t,
    id: `t-${t.label}`,
    eventId: "evt-preview",
    seats: Array.from({ length: t.seats }, (_, i) => ({
      id: `t-${t.label}-s${i + 1}`,
      tableId: `t-${t.label}`,
      eventId: "evt-preview",
      label: String(i + 1),
      status: "FREE" as const,
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
    })),
  })) as TableWithSeats[];
}

function slimTables(): Record<string, TableWithSeats[]> {
  const full = previewTables();
  const slim = full.map((t) => ({ ...t, seats: [], seatCount: t.seats.length }));
  return {
    "grand-hall": slim as unknown as TableWithSeats[],
    "gala-hall": slim as unknown as TableWithSeats[],
  };
}

function lookForm(overrides: Record<string, unknown> = {}) {
  const form = {
    dict: dicts.en,
    lang: "en",
    venues: [GRAND_HALL, METROPOLITAN, GALA_HALL],
    setStep: vi.fn(),
    customActive: false,
    selected: GRAND_HALL,
    shape: "round",
    venueId: "grand-hall",
    linkMode: "private",
    customPreview: previewTables(),
    customTheme: GRAND_HALL.theme,
    setCustomTheme: vi.fn(),
    orderedVenues: (list: unknown[]) => list,
    themeLine: () => "",
    pickVenue: vi.fn(),
    previewTheme: (t: unknown) => t,
    noHall: false,
    seatingOff: false,
    ...overrides,
  };
  return form as unknown as NewEventFormState;
}

function reviewForm(overrides: Record<string, unknown> = {}) {
  const tables = previewTables();
  const form = {
    dict: dicts.en,
    lang: "en",
    setStep: vi.fn(),
    parsed: null,
    description: "",
    customPhoto: null,
    customVenueName: "My Garden Hall",
    customPreview: tables,
    previewTheme: (t: unknown) => t,
    customTheme: GRAND_HALL.theme,
    customSeats: 64,
    customLayout: generateLayout(SPEC).tables,
    setCustomLayout: vi.fn(),
    customNotes: [],
    danceFloorFix: null,
    applyDanceFloorFix: vi.fn(),
    finishMapEdit: vi.fn(),
    vision: null,
    spec: SPEC,
    changeSpec: vi.fn(),
    specError: null,
    error: null,
    setError: vi.fn(),
    editingMap: false,
    setEditingMap: vi.fn(),
    dark: false,
    seatingOff: false,
    ...overrides,
  };
  return form as unknown as NewEventFormState;
}

function renderHtml(child: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, {
      initialLang: "en",
      initialDict: dicts.en,
      children: child,
    }),
  );
}

describe("Step 9 item 8 — seating-off hides the table map on Step 2", () => {
  it("hall-type branch, seating on: the map and counts show", () => {
    const html = renderHtml(
      React.createElement(StepLook, {
        form: lookForm({ selected: GALA_HALL, venueId: "gala-hall" }),
        layouts: slimTables(),
      }),
    );
    expect(html).toContain("T-01");
    expect(html).toContain("120 seats");
  });

  it("hall-type branch, seating off: no map, no counts — the seating-off line instead", () => {
    const html = renderHtml(
      React.createElement(StepLook, {
        form: lookForm({
          selected: GALA_HALL,
          venueId: "gala-hall",
          seatingOff: true,
        }),
        layouts: slimTables(),
      }),
    );
    expect(html).not.toContain("T-01");
    expect(html).not.toContain("120 seats");
    expect(html).toContain(dicts.en.seatingOffWhat.replace(/'/g, "&#x27;")); // React-escaped apostrophe
  });

  it("generic branch, seating off: no map on any card, one seating-off line", () => {
    const html = renderHtml(
      React.createElement(StepLook, {
        form: lookForm({ seatingOff: true }),
        layouts: slimTables(),
      }),
    );
    expect(html).not.toContain("T-01");
    expect(html).toContain(dicts.en.seatingOffWhat.replace(/'/g, "&#x27;")); // React-escaped apostrophe
    // The choice survives: the generic halls are still named and
    // pickable. Worlds purity: Charity Gala is a hall-type hall
    // with its own branch (covered above) — it must NOT leak into
    // the generic grid beside the round halls.
    expect(html).toContain("The Grand Hall");
    expect(html).toContain("Metropolitan Ballroom");
    expect(html).not.toContain("Charity Gala");
  });

  it("generic branch, seating on: the maps show", () => {
    const html = renderHtml(
      React.createElement(StepLook, {
        form: lookForm(),
        layouts: slimTables(),
      }),
    );
    expect(html).toContain("T-01");
  });
});

describe("Step 9 item 8 — seating-off hides the twin on the custom review", () => {
  it("seating on: the twin map and the seat/table counts show", () => {
    const html = renderHtml(
      React.createElement(StepReview, { form: reviewForm() }),
    );
    expect(html).toContain("T-01");
    expect(html).toContain("64 seats");
  });

  it("seating off: no twin, no counts — the seating-off line instead", () => {
    const html = renderHtml(
      React.createElement(StepReview, { form: reviewForm({ seatingOff: true }) }),
    );
    expect(html).not.toContain("T-01");
    expect(html).not.toContain("64 seats");
    expect(html).toContain(dicts.en.seatingOffWhat.replace(/'/g, "&#x27;")); // React-escaped apostrophe
  });
});
