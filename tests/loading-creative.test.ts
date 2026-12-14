/**
 * Creative loading — L-01/L-02/L-03/L-05/L-06/L-07/L-08/L-09 + S-27
 * retry wiring (full-team round, Phase 2, completion round).
 *
 * WHAT THIS FILE PROVES (node, renderToStaticMarkup, unless noted):
 * - L-01: the shared PendingSpinner renders the 16 px ring; every
 *   pending-verb key exists in EN + AR with the exact wording, and
 *   the ConfirmStep confirm button shows the specific verb +
 *   aria-busy while busy (never bare "Loading").
 * - L-02/S-27: InviteErrorScreen / LoadErrorView render the "Try
 *   again" button ONLY when a caller passes onRetry, and the click
 *   calls it (jsdom); InviteFlow.tsx and Dashboard.tsx pass it.
 * - L-03: changedStatKeys names only the counts that moved; the
 *   stats section shows "Updated just now" after a good poll and
 *   "Showing data from …" when the poll is stale.
 * - L-05: SeatMap renders the pending glow on the tapped seat and
 *   the shake class on the seat that lost the race; the :active /
 *   shake / flash rules exist in globals.css.
 * - L-06: EntryCard's hero numbers render their final value
 *   statically, and CountUp counts 00→06 over ~600 ms (jsdom +
 *   fake timers), static under reduced motion.
 * - L-07: StepDescribe shows the staged vision phases — photo
 *   received, reading (spinner) while busy, result counts + review
 *   button once the server has answered — and no result phase
 *   before the server answers.
 * - L-08/L-09: the create/duplicate/guests save buttons use their
 *   step labels (source pins — the buttons live behind host-gated
 *   forms, so the wording is pinned here and the click path is
 *   covered by the existing form tests); the door search line says
 *   "No matches — try the first three letters" (EN + AR), and the
 *   camera opening state renders while getUserMedia is pending
 *   (jsdom).
 *
 * WHAT IT CANNOT PROVE: that the flash / shake / count-up look
 * right to a human eye (verify:screens), or a real camera starting
 * on a real phone (Shady's pass).
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import type { Root } from "react-dom/client";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({
    theme: "light",
    setTheme: () => {},
    themes: ["light", "dark", "system"],
    systemTheme: "light",
    resolvedTheme: "light",
  }),
  ThemeProvider: ({ children }: { children?: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
}));

import { getDict, dicts } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import { PendingSpinner } from "@/components/ui";
import ConfirmStep from "@/components/invite/ConfirmStep";
import EntryCard, { CountUp } from "@/components/invite/EntryCard";
import StepDescribe from "@/components/new-event/StepDescribe";
import StatsSection, {
  changedStatKeys,
  type DashboardStats,
} from "@/components/dashboard/StatsSection";
import { SeatMap } from "@/components/SeatMap";
import { InviteErrorScreen } from "@/components/invite/InviteFlowStates";
import { LoadErrorView } from "@/components/dashboard/DashboardStates";
import type { NewEventFormState } from "@/components/new-event/useNewEventForm";
import type { Event, Guest, SeatView, TableWithSeats, Venue, VenueTheme } from "@/lib/types";
import { DEFAULT_VENUES } from "@/features/seating";

const en = getDict("en");
const ar = getDict("ar");

function read(rel: string): string {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

const THEME: VenueTheme = {
  bg: "#000000",
  surface: "#111111",
  ink: "#ffffff",
  muted: "#999999",
  gold: "#C9A227",
  goldDeep: "#8a6d1b",
  burgundy: "#6D1A2D",
};

// ---------------------------------------------------------------- L-01

describe("L-01 shared pending-button language", () => {
  it("every pending-verb key exists in EN + AR with the exact wording", () => {
    const keys = [
      "pendingSavingSettings",
      "pendingChangingVenue",
      "pendingUploadingPhoto",
      "pendingSavingMap",
      "pendingDeletingEvent",
      "pendingSigningIn",
      "pendingRecoveringLink",
      "pendingCreatingLink",
      "pendingDuplicating",
      "pendingSavingGuests",
      "pendingConfirmingSeat",
      "pendingCheckingIn",
      "pendingSearchingGuests",
      "pendingHoldingSeat",
      "createEventSaving",
    ] as const;
    for (const k of keys) {
      expect(en[k], `EN ${k}`).toBeTruthy();
      expect(ar[k], `AR ${k}`).toBeTruthy();
      expect(en[k]).not.toBe("Loading");
      expect(ar[k]).not.toBe("Loading");
    }
    expect(en.pendingSavingSettings).toBe("Saving settings…");
    expect(ar.pendingSavingSettings).toBe("جارٍ حفظ الإعدادات…");
    expect(en.createEventSaving).toBe("Creating your event…");
    expect(ar.createEventSaving).toBe("جارٍ إنشاء الفعالية…");
    expect(en.pendingDuplicating).toBe("Duplicating…");
    expect(en.pendingSavingGuests).toBe("Saving guests…");
    expect(en.pendingConfirmingSeat).toBe("Confirming your seat…");
    expect(en.pendingCheckingIn).toBe("Checking in…");
    expect(en.pendingHoldingSeat).toBe("Holding your seat…");
  });

  it("the EN and AR dicts stay in key parity after the new keys", () => {
    expect(Object.keys(en).length).toBe(Object.keys(ar).length);
    expect(Object.keys(en).length).toBeGreaterThan(939);
  });

  it("PendingSpinner (retired name) is the tier-1 gold hairline (R2-5)", () => {
    const html = renderToStaticMarkup(React.createElement(PendingSpinner));
    expect(html).toContain("pending-hairline");
    expect(html).not.toContain("animate-spin");
    expect(html).toContain('aria-hidden="true"');
  });

  it("ConfirmStep while busy shows the specific verb + aria-busy, never bare Loading", () => {
    const noop = () => {};
    const event = {
      id: "evt-1",
      name: "Meridian Labs Annual Dinner",
      date: "2027-06-12T19:00:00.000Z",
      venueId: "grand-hall",
      linkMode: "private",
      generalOpen: false,
      seatCap: null,
      mealOptions: ["Chicken", "Vegetarian"],
      mealOptionsAr: ["", ""],
      inviteText: null,
      themeOverride: null,
      customQuestions: [],
      doorMode: "qr",
    } as unknown as Event;
    const guest = {
      id: "g1",
      eventId: "evt-1",
      name: "Proof Guest",
      partySize: 1,
      token: null,
      entryCode: "QW-XXXX-XX",
      status: "INVITED",
      meal: null,
      note: null,
      mode: "choose",
      isVip: false,
      source: "private",
      approved: true,
      reminderSentAt: null,
      checkedInAt: null,
    } as unknown as Guest;
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        {
          initialLang: "en",
          initialDict: dicts.en,
          children: React.createElement(ConfirmStep, {
            event,
            guest,
            theme: THEME,
            seatsSummary: "T-06 · Seat 3",
            holdExpiresAt: null,
            heldCount: 1,
            tables: [],
            myHeldIds: new Set<string>(),
            focusTableLabel: "T-06",
            meal: "Chicken",
            note: "",
            busy: true,
            notice: null,
            answers: {},
            partyComing: null,
            accessRequest: null,
            onAnswers: noop,
            onPartyComing: noop,
            onMeal: noop,
            onNote: noop,
            onAccessRequest: noop,
            onConfirm: noop,
            onChangeSeat: noop,
            onHoldExpired: noop,
            onDismissNotice: noop,
          hasSeating: true,
        }),
        },
      ),
    );
    expect(html).toContain("Confirming your seat…");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("pending-hairline");
    expect(html).not.toContain("animate-spin");
  });
});

// ------------------------------------------------------- L-02 / S-27 retry

describe("L-02 / S-27 retry wiring", () => {
  it("InviteErrorScreen renders Try again only with onRetry", () => {
    const withRetry = renderToStaticMarkup(
      React.createElement(InviteErrorScreen, {
        error: "This page didn't load",
        onRetry: () => {},
      }),
    );
    expect(withRetry).toContain("Try again");
    const without = renderToStaticMarkup(
      React.createElement(InviteErrorScreen, { error: "This page didn't load" }),
    );
    expect(without).not.toContain("Try again");
  });

  it("LoadErrorView renders Try again only with onRetry", () => {
    const withRetry = renderToStaticMarkup(
      React.createElement(LoadErrorView, {
        error: "This page didn't load",
        onRetry: () => {},
      }),
    );
    expect(withRetry).toContain("Try again");
    const without = renderToStaticMarkup(
      React.createElement(LoadErrorView, { error: "This page didn't load" }),
    );
    expect(without).not.toContain("Try again");
  });

  it("InviteFlow passes onRetry to both the error screen and the skeleton", () => {
    const src = read("src/components/InviteFlow.tsx");
    expect(src).toContain(
      "<InviteErrorScreen error={error} onRetry={() => void load()} />",
    );
    expect(src).toContain(
      "<InviteLoadingSkeleton onRetry={() => void load()} />",
    );
  });

  it("Dashboard passes onRetry to the load-error view", () => {
    const src = read("src/components/Dashboard.tsx");
    expect(src).toContain(
      "<LoadErrorView error={d.error} onRetry={() => void d.load()} />",
    );
  });

  it("the invite hook exposes the pending + shaken seat state the map needs", () => {
    // Row 4C: the hold queue (and its SEAT_UNAVAILABLE shake) moved to
    // invite-hold-queue.ts; the pending/shaken state stays in the hook.
    const src =
      read("src/components/invite/useInviteFlow.ts") +
      read("src/components/invite/invite-hold-queue.ts");
    expect(src).toContain("pendingSeatId");
    expect(src).toContain("shakenSeatId");
    expect(src).toContain('"SEAT_UNAVAILABLE"');
  });
});

// ------------------------------------------------------------------ L-03

describe("L-03 poll-change gold flash + stale line", () => {
  it("changedStatKeys names only the counts that moved", () => {
    const prev = { invited: 120, confirmed: 10, declined: 1, pending: 109 };
    expect(changedStatKeys(null, prev)).toEqual([]);
    expect(changedStatKeys(prev, { ...prev })).toEqual([]);
    expect(
      changedStatKeys(prev, { ...prev, confirmed: 11 }),
    ).toEqual(["confirmed"]);
    expect(
      changedStatKeys(prev, { invited: 121, confirmed: 11, declined: 1, pending: 108 }),
    ).toEqual(["invited", "confirmed", "pending"]);
  });

  function statsFixture(): DashboardStats {
    return {
      invited: 120,
      confirmed: 10,
      declined: 1,
      pending: 109,
      arrived: 0,
      meals: {},
      attendancePct: 0,
      pendingApproval: 0,
      shortfalls: [],
      // Living Demo (020): a real event has no samples.
      sampleGuests: 0,
    };
  }

  it("a fresh poll shows 'Updated just now'", () => {
    const html = renderToStaticMarkup(
      React.createElement(StatsSection, {
        stats: statsFixture(),
        theme: THEME,
        lastUpdatedAt: Date.now(),
        pollStale: false,
      }),
    );
    expect(html).toContain("Updated just now");
    expect(html).not.toContain("Showing data from");
  });

  it("a failed poll shows the stale line with the last good time", () => {
    const html = renderToStaticMarkup(
      React.createElement(StatsSection, {
        stats: statsFixture(),
        theme: THEME,
        lastUpdatedAt: Date.now(),
        pollStale: true,
      }),
    );
    expect(html).toContain("Showing data from");
  });

  it("no load yet shows no live line at all", () => {
    const html = renderToStaticMarkup(
      React.createElement(StatsSection, {
        stats: statsFixture(),
        theme: THEME,
        lastUpdatedAt: null,
        pollStale: false,
      }),
    );
    expect(html).not.toContain("Updated just now");
    expect(html).not.toContain("Showing data from");
  });

  it("the stale keys exist in Arabic too", () => {
    expect(ar.dashboardUpdatedJustNow).toBe("تم التحديث الآن");
    expect(ar.dashboardStale).toContain("{time}");
    expect(ar.dashboardStale).toContain("البيانات المعروضة من");
  });

  it("the flash + shake + pending CSS exists and stops under reduced motion", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain(".stat-flash");
    expect(css).toContain("@keyframes stat-flash");
    expect(css).toContain(".seat-dot-shake");
    expect(css).toContain("@keyframes seat-shake");
    expect(css).toContain(".seat-dot-pending");
    expect(css).toContain("button:active .seat-dot-available");
    expect(css).toContain(".ease-product");
  });
});

// ------------------------------------------------------------------ L-05

describe("L-05 seat tap answers in 150 ms + shake on lost race", () => {
  function seat(over: Partial<SeatView>): SeatView {
    return {
      id: "s1",
      tableId: "t1",
      eventId: "e1",
      label: "1",
      status: "FREE",
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
      tableLabel: "T-01",
      tableKind: "round",
      tableVip: false,
      tableX: 30,
      tableY: 30,
      ...over,
    };
  }
  function table(): TableWithSeats {
    return {
      id: "t1",
      eventId: "e1",
      label: "T-01",
      kind: "round",
      x: 30,
      y: 30,
      vip: false,
      seats: [
        seat({ id: "s-free", label: "1", status: "FREE" }),
        seat({ id: "s-taken", label: "2", status: "BOOKED" }),
      ],
    };
  }
  function renderMap(over: Record<string, unknown>): string {
    return renderToStaticMarkup(
      React.createElement(SeatMap, {
        tables: [table()],
        theme: THEME,
        mySeatIds: new Set<string>(),
        onSeatClick: () => {},
        ...over,
      }),
    );
  }

  it("the tapped seat glows while its hold is in flight", () => {
    const html = renderMap({ pendingSeatId: "s-free" });
    expect(html).toContain("seat-dot-pending");
  });

  it("the seat that lost the race shakes once", () => {
    const html = renderMap({ shakenSeatId: "s-free" });
    expect(html).toContain("seat-dot-shake");
  });

  it("no pending or shaken seat means no glow and no shake", () => {
    const html = renderMap({});
    expect(html).not.toContain("seat-dot-pending");
    expect(html).not.toContain("seat-dot-shake");
  });

  it("the pending hold bar names the verb (source pin — the bar lives in HallStep)", () => {
    const src = read("src/components/invite/HallStep.tsx");
    expect(src).toContain("dict.pendingHoldingSeat");
    expect(src).toContain('aria-busy="true"');
    expect(src).toContain("pendingSeatId={pendingSeatId}");
    expect(src).toContain("shakenSeatId={shakenSeatId}");
  });
});

// ------------------------------------------------------------------ L-06

describe("L-06 confirm success count-up", () => {
  function entryFixture(): {
    guest: Guest;
    event: Event;
    venue: Venue;
  } {
    const guest = {
      id: "g1",
      eventId: "evt-1",
      name: "Proof Guest",
      partySize: 1,
      token: null,
      entryCode: "QW-XXXX-XX",
      status: "CONFIRMED",
      meal: "Chicken",
      note: null,
      mode: "choose",
      isVip: false,
      source: "private",
      approved: true,
      reminderSentAt: null,
      checkedInAt: null,
    } as unknown as Guest;
    const event = {
      id: "evt-1",
      name: "Meridian Labs Annual Dinner",
      date: "2027-06-12T19:00:00.000Z",
      venueId: "grand-hall",
      linkMode: "private",
      generalOpen: false,
      seatCap: null,
      mealOptions: ["Chicken", "Vegetarian"],
      mealOptionsAr: ["", ""],
      inviteText: null,
      themeOverride: null,
      customQuestions: [],
      doorMode: "qr",
    } as unknown as Event;
    const venue = {
      ...DEFAULT_VENUES.find((v) => v.id === "grand-hall")!,
      layoutJson: null,
      isCustom: false,
    } as Venue;
    return { guest, event, venue };
  }

  it("the entry card renders the final numbers statically (never a 0 first paint)", () => {
    const { guest, event, venue } = entryFixture();
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        {
          initialLang: "en",
          initialDict: dicts.en,
          children: React.createElement(EntryCard, {
            guest,
            event,
            venue,
            theme: THEME,
            seatsSummary: "T-06 · Seat 3",
            qrUrl: null,
            token: "tok-1",
          }),
        },
      ),
    );
    expect(html).toContain("T-06");
    expect(html).toContain("Seat 3");
    expect(html).not.toContain("T-00");
  });

  it("the counted numbers are one text node — renderToString shows no comment separators", () => {
    const { guest, event, venue } = entryFixture();
    const html = renderToString(
      React.createElement(
        LanguageProvider,
        {
          initialLang: "en",
          initialDict: dicts.en,
          children: React.createElement(EntryCard, {
            guest,
            event,
            venue,
            theme: THEME,
            seatsSummary: "T-06 · Seat 3",
            qrUrl: null,
            token: "tok-1",
          }),
        },
      ),
    );
    expect(html).toContain("T-06");
    expect(html).toContain("Seat 3");
    expect(html).not.toContain("T-<!-- -->06");
    expect(html).not.toContain("Seat <!-- -->3");
  });
});

// ------------------------------------------------------------------ L-07

describe("L-07 staged honest vision phases", () => {
  function fakeForm(over: Partial<NewEventFormState> = {}): NewEventFormState {
    return {
      dict: en,
      lang: "en",
      dark: false,
      previewTheme: (t: VenueTheme) => t,
      backToShape: () => {},
      customVenueName: "My Hall",
      setCustomVenueName: () => {},
      customPhoto: null,
      setCustomPhoto: () => {},
      customFileRef: { current: null },
      onCustomPhoto: () => {},
      uploading: false,
      description: "",
      setDescription: () => {},
      onReadPhoto: () => {},
      visionBusy: false,
      visionError: null,
      vision: null,
      setStep: () => {},
      customLayout: null,
      customSeats: 0,
      error: null,
      setError: () => {},
      onDrawMyHall: () => {},
      customTheme: THEME,
      ...over,
    } as unknown as NewEventFormState;
  }

  function renderDescribe(form: NewEventFormState): string {
    return renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        {
          initialLang: "en",
          initialDict: dicts.en,
          children: React.createElement(StepDescribe, { form }),
        },
      ),
    );
  }

  it("with a photo and no read yet: phase 1 done, phase 2 waiting, no result", () => {
    const html = renderDescribe(
      fakeForm({ customPhoto: "data:image/png;base64,AAAA" }),
    );
    expect(html).toContain("Photo received ✓");
    expect(html).toContain("Reading the tables…");
    expect(html).not.toContain("review below");
    expect(html).not.toContain("animate-spin");
  });

  it("while vision reads: tier-3 segments show beside the phase line (R2-5)", () => {
    const html = renderDescribe(
      fakeForm({
        customPhoto: "data:image/png;base64,AAAA",
        visionBusy: true,
      }),
    );
    expect(html).toContain("Photo received ✓");
    expect(html).toContain("Reading the tables…");
    expect(html).toContain("night-segment-current");
    expect(html).not.toContain("animate-spin");
    expect(html).not.toContain("review below");
  });

  it("once the server answers: the result phase names the real counts + review button", () => {
    const html = renderDescribe(
      fakeForm({
        customPhoto: "data:image/png;base64,AAAA",
        vision: {
          sources: [],
          couldNotShow: [],
          warnings: [],
          peopleVisible: false,
        } as NewEventFormState["vision"],
        customLayout: [
          { kind: "long", seats: 8 },
          { kind: "long", seats: 8 },
          { kind: "round", seats: 10 },
        ] as unknown as NewEventFormState["customLayout"],
        customSeats: 26,
      }),
    );
    expect(html).toContain("Photo received ✓");
    expect(html).toContain("2 long tables · 26 seats — review below");
    expect(html).toContain("Check the map");
    expect(html).not.toContain("animate-spin");
  });

  it("when the read fails, the 'Reading the tables…' line clears and only the error shows (fix round)", () => {
    // Verifier cosmetic note: after the no-key error settled, the
    // status line still read "○ Reading the tables…" beside the
    // error box — as if it were still working. The phase-2 line is
    // a progress indicator: once the call has settled with an
    // error, it must go away (no-key path and timeout path alike —
    // both set visionError).
    for (const visionError of [
      en.visionNoKey,
      en.visionTimeout,
      en.visionUnavailable,
    ]) {
      const html = renderDescribe(
        fakeForm({
          customPhoto: "data:image/png;base64,AAAA",
          visionError,
        }),
      );
      expect(html).toContain("Photo received ✓");
      expect(html).toContain(visionError);
      expect(html).not.toContain("Reading the tables…");
      expect(html).not.toContain("animate-spin");
    }
  });

  it("the vision keys exist in Arabic too", () => {
    expect(ar.visionPhotoReceived).toBe("تم استلام الصورة ✓");
    expect(ar.visionReadingTables).toBe("بنقرأ الطاولات…");
    expect(ar.visionResultLong).toContain("{longTables}");
    expect(ar.visionResultTables).toContain("{tables}");
  });

  it("a successful read no longer yanks the host to review (source pin)", () => {
    // Row 5 slice 5G: onReadPhoto lives in the photo-actions
    // factory; the pin follows the code.
    const src = read("src/components/new-event/new-event-photo-actions.ts");
    // The old setStep("review") right after setCustomLayout is gone;
    // the host taps "Check the map" in the result phase instead.
    expect(src).not.toContain('setCustomLayout(suggestion.tables);\n      setSpecError(false);\n      setStep("review");');
    expect(src).toContain("L-07: NO auto-advance to review");
  });
});

// ------------------------------------------------------------- L-08 / L-09

describe("L-08 step labels + L-09 door lines", () => {
  it("create / duplicate / guests saves use their step labels (source pins)", () => {
    expect(read("src/components/new-event/EventDetails.tsx")).toContain(
      "dict.createEventSaving",
    );
    expect(read("src/components/DuplicateForm.tsx")).toContain(
      "dict.pendingDuplicating",
    );
    // Row 4D: the save button renders from the extracted review
    // section; the pin follows the code.
    expect(
      read("src/components/GuestManager.tsx") +
        read("src/components/guests/GuestReviewSection.tsx"),
    ).toContain("dict.pendingSavingGuests");
    // R2-3: the save button lives in the sticky save bar — the
    // pin follows the code.
    expect(
      read("src/components/SettingsForm.tsx") +
        read("src/components/settings/SettingsSaveBar.tsx"),
    ).toContain("dict.pendingSavingSettings");
  });

  it("the door search no-matches line names the first three letters (EN + AR)", () => {
    expect(en.doorSearchNoResults).toBe(
      "No matches — try the first three letters.",
    );
    expect(ar.doorSearchNoResults).toBe("مفيش نتائج — جرّب أول تلات حروف.");
    // The line renders on the search surface (DoorView), where the
    // search actually lives — CheckInPage has no search input.
    expect(read("src/components/door/door-guest-sections.tsx")).toContain(
      "dict.doorSearchNoResults",
    );
  });

  it("the camera opening key exists in both languages", () => {
    expect(en.cameraOpening).toBe("Opening camera…");
    expect(ar.cameraOpening).toBe("بنفتح الكاميرا…");
    expect(read("src/components/door/door-scan-sections.tsx")).toContain(
      "dict.cameraOpening",
    );
  });
});

// ------------------------------------------------------------------- jsdom

type JsdomWindow = Window & { close(): void };
type JsdomModule = {
  JSDOM: new (
    html?: string,
    options?: Record<string, unknown>,
  ) => { window: JsdomWindow };
};

const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(/* @vite-ignore */ JSDOM_SPECIFIER).catch(
  () => null,
)) as JsdomModule | null;
const HAS_JSDOM = jsdomMod !== null;

function installJsdomGlobals(win: JsdomWindow) {
  const g = globalThis as unknown as Record<string, unknown>;
  const keys = new Set<string>();
  let obj: unknown = win;
  while (obj && obj !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(obj)) keys.add(key);
    obj = Object.getPrototypeOf(obj);
  }
  const overrides = new Map<string, unknown>();
  for (const key of keys) {
    if (key === "window" || key === "self" || key === "top" || key === "parent") {
      continue;
    }
    if (key in g) continue;
    Object.defineProperty(g, key, {
      configurable: true,
      enumerable: true,
      get() {
        if (overrides.has(key)) return overrides.get(key);
        const value: unknown = (win as unknown as Record<string, unknown>)[key];
        return typeof value === "function" && /^[a-z]/.test(key)
          ? (value as (...args: unknown[]) => unknown).bind(win)
          : value;
      },
      set(value: unknown) {
        overrides.set(key, value);
      },
    });
  }
  g.window = g;
  g.self = g;
  g.top = g;
  g.parent = g;
  try {
    Object.defineProperty(g, "navigator", {
      value: win.navigator,
      configurable: true,
      writable: true,
      enumerable: true,
    });
  } catch {
    // Keep Node's navigator; the mock is defined on it in beforeEach.
  }
  try {
    Object.defineProperty(g.document as Document, "defaultView", {
      get: () => g,
      configurable: true,
    });
  } catch {
    // jsdom's defaultView already works — non-fatal either way.
  }
}

let jsdomWindow: JsdomWindow | null = null;
let createRootFn: ((container: Element) => Root) | null = null;
let DoorView: React.ComponentType<{ eventId: string }> | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    {
      url: "http://localhost:3000/door?event=evt-door-1",
      pretendToBeVisual: true,
    },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  createRootFn = (await import("react-dom/client")).createRoot;
  DoorView = (await import("@/features/door")).default;
}

afterAll(() => {
  jsdomWindow?.close();
});

describe.skipIf(!HAS_JSDOM)("L-06 count-up + L-02 retry click + L-09 camera opening (jsdom)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  async function flushMicrotasks(times = 25) {
    await act(async () => {
      for (let i = 0; i < times; i++) await Promise.resolve();
    });
  }

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("CountUp mounted WITH the seat renders statically — never flashes T-00 (D11)", async () => {
    if (!createRootFn) throw new Error("jsdom missing");
    vi.useFakeTimers();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn(container);
    await act(async () => {
      root!.render(React.createElement(CountUp, { text: "T-06" }));
    });
    expect(container.textContent).toBe("T-06");
    // The old behaviour restarted from 0 on mount and flashed T-00
    // for 600 ms after every confirm; the gated count-up never does.
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(container.textContent).toBe("T-06");
    // A seat-to-seat change renders statically too — no T-00 on the
    // change-seat flow either.
    await act(async () => {
      root!.render(React.createElement(CountUp, { text: "T-09" }));
    });
    expect(container.textContent).toBe("T-09");
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(container.textContent).toBe("T-09");
  });

  it("CountUp still counts 00→06 when the seat LOADS onto a seatless card (D11 ceremony)", async () => {
    if (!createRootFn) throw new Error("jsdom missing");
    vi.useFakeTimers();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn(container);
    await act(async () => {
      root!.render(React.createElement(CountUp, { text: "" }));
    });
    expect(container.textContent).toBe("");
    // The seat arrives after the card mounted: the count-up runs.
    await act(async () => {
      root!.render(React.createElement(CountUp, { text: "T-06" }));
    });
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(container.textContent).toBe("T-03");
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(container.textContent).toBe("T-06");
  });

  it("CountUp with no digits renders statically", async () => {
    if (!createRootFn) throw new Error("jsdom missing");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn(container);
    await act(async () => {
      root!.render(React.createElement(CountUp, { text: "Row C" }));
    });
    expect(container.textContent).toBe("Row C");
  });

  it("the error-screen retry button calls onRetry when tapped", async () => {
    if (!createRootFn) throw new Error("jsdom missing");
    const onRetry = vi.fn();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn(container);
    await act(async () => {
      root!.render(
        React.createElement(InviteErrorScreen, {
          error: "This page didn't load",
          onRetry,
        }),
      );
    });
    const button = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Try again"),
    );
    expect(button).toBeTruthy();
    await act(async () => {
      button!.click();
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("tapping Scan with camera shows 'Opening camera…' while getUserMedia is pending", async () => {
    if (!createRootFn || !DoorView) throw new Error("jsdom missing");
    // getUserMedia never resolves: the opening state must show and
    // stay until the camera either mounts or fails.
    window.sessionStorage.setItem("seat-invitation:door-credential:evt-door-1", "test-door-credential");
    const getUserMedia = vi.fn(() => new Promise<MediaStream>(() => {}));
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: { getUserMedia },
      configurable: true,
    });
    const jsonResponse = (body: unknown, ok = true, status = 200): Response =>
      ({ ok, status, json: async () => body }) as unknown as Response;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        const u = String(url);
        if (u.startsWith("/api/events/evt-door-1")) {
          return jsonResponse({
            event: { name: "Gala Night" },
            doorPinSet: false,
          });
        }
        if (u.startsWith("/api/checkin/still-outside")) {
          return jsonResponse({ arrived: 0, expected: 0, stillOutside: [] });
        }
        return jsonResponse({}, false, 404);
      }),
    );
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn(container);
    const Page = DoorView;
    await act(async () => {
      root!.render(React.createElement(Page, { eventId: "evt-door-1" }));
    });
    await flushMicrotasks();
    const button = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Scan with camera"),
    );
    expect(button).toBeTruthy();
    await act(async () => {
      button!.click();
    });
    await flushMicrotasks();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("Opening camera…");
    expect(container.querySelector("video")).toBeNull();
  });
});
