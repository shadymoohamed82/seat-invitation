/**
 * Wave 3 (Frontend) — InviteFlow split pin tests.
 *
 * InviteFlow.tsx was split from one 941-line file into a thin shell
 * (InviteFlow.tsx) + a hook (invite/useInviteFlow.ts) + pure decision
 * logic (lib/shared/invite-flow-logic.ts) + two extracted render pieces
 * (invite/ChangeStep.tsx, invite/InviteFlowStates.tsx), with NO
 * behaviour change. There was no component-level invite-flow test
 * before — coverage lived in the API tests + verify:screens' guest
 * walk — so this file pins the split two ways:
 *
 * 1. The pure branches (request reconciliation, step derivation,
 *    coverage counts, party-coming) are unit-tested directly: they
 *    are the exact branches loadData/confirm used to run inline, and
 *    a regression here would silently strand a guest on the wrong
 *    step (waiting room forever, confirm opened too early, a denied
 *    request never shown).
 * 2. The moved JSX renders to the same strings: the thin shell still
 *    renders its loading skeleton, the extracted state screens still
 *    show their copy, and ChangeStep still lists the meals and
 *    disables Save until there is something to save. renderToString
 *    runs no effects, so no fetch happens — this pins the module
 *    graph and the moved markup, not the network flow (the guest
 *    walk in scripts/verify-screens.ts covers that end to end).
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import React from "react";
import fs from "node:fs";
import path from "node:path";

// S-16: this file renders invite components bare (no
// <LanguageProvider>); useLang falls back to the REGISTERED English
// dict, and this side-effect import is what registers it (the server
// module registers both languages at import). Test-only: production
// renders always go through the provider in layout.tsx.
import "@/lib/i18n";
// Vitest/esbuild compiles the components' JSX with the classic
// runtime (React.createElement) while Next uses the automatic one —
// the components intentionally import no React. Expose it globally
// for these render pins only; production is unaffected.
Object.assign(globalThis, { React });
import {
  countCoveredSeats,
  deriveStepFromPayload,
  effectivePartyComing,
  reconcileHoldRequests,
  seatsOfGuest,
  type HoldRequestView,
} from "@/lib/shared/invite-flow-logic";
import type { SeatView, Event, VenueTheme } from "@/lib/types";
import InviteFlow from "@/components/InviteFlow";
import ChangeStep from "@/components/invite/ChangeStep";
import {
  DeletedInviteScreen,
  InvalidLinkScreen,
  InviteLoadingSkeleton,
} from "@/components/invite/InviteFlowStates";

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
    tableX: 0,
    tableY: 0,
    ...over,
  };
}

function request(over: Partial<HoldRequestView>): HoldRequestView {
  return {
    id: "r1",
    status: "pending",
    tableLabel: "T-01",
    seatLabel: "Seat 1",
    reason: null,
    createdAt: "2026-12-03T10:00:00Z",
    decidedAt: null,
    ...over,
  };
}

const theme = {
  bg: "#14100D",
  ink: "#F5EEDD",
  surface: "#241C15",
  gold: "#D4AF37",
  burgundy: "#7A1F2B",
} as unknown as VenueTheme;

const event = {
  mealOptions: ["Meat", "Vegetarian"],
  mealOptionsAr: ["لحوم", "نباتي"],
} as unknown as Event;

describe("reconcileHoldRequests", () => {
  it("a pending request (re)builds the waiting state and clears a decline", () => {
    expect(reconcileHoldRequests([request({ id: "r9" })], "r-old")).toEqual({
      kind: "pending",
      pending: { requestId: "r9", tableLabel: "T-01", seatLabel: "Seat 1" },
    });
  });

  it("a waited-on request now denied becomes the decline copy on the map", () => {
    expect(
      reconcileHoldRequests(
        [request({ id: "r1", status: "denied", reason: "numbers deadline passed", decidedAt: "2026-12-03T11:00:00Z" })],
        "r1",
      ),
    ).toEqual({
      kind: "decided",
      declined: {
        tableLabel: "T-01",
        seatLabel: "Seat 1",
        reason: "numbers deadline passed",
      },
      goToMap: true,
    });
  });

  it("a waited-on request now approved clears the wait with no decline", () => {
    expect(
      reconcileHoldRequests(
        [request({ id: "r1", status: "approved", decidedAt: "2026-12-03T11:00:00Z" })],
        "r1",
      ),
    ).toEqual({ kind: "decided", declined: null, goToMap: false });
  });

  it("no pending request and nothing waited on changes nothing", () => {
    expect(reconcileHoldRequests([], null)).toEqual({ kind: "none" });
    expect(
      reconcileHoldRequests(
        [request({ id: "r2", status: "approved", decidedAt: "2026-12-03T11:00:00Z" })],
        null,
      ),
    ).toEqual({ kind: "none" });
  });
});

describe("deriveStepFromPayload", () => {
  it("DECLINED → declined, CONFIRMED/ARRIVED → card", () => {
    expect(
      deriveStepFromPayload({ status: "DECLINED", source: "private", approved: true }, "map", false),
    ).toBe("declined");
    expect(
      deriveStepFromPayload({ status: "CONFIRMED", source: "private", approved: true }, "invite", false),
    ).toBe("card");
    expect(
      deriveStepFromPayload({ status: "ARRIVED", source: "private", approved: true }, "invite", false),
    ).toBe("card");
  });

  it("general guest awaiting approval → waiting; approval leaves the waiting room", () => {
    expect(
      deriveStepFromPayload({ status: "INVITED", source: "general", approved: false }, "invite", false),
    ).toBe("waiting");
    expect(
      deriveStepFromPayload({ status: "INVITED", source: "general", approved: true }, "waiting", false),
    ).toBe("invite");
  });

  it("a pending seat request → map; otherwise the step is left alone", () => {
    expect(
      deriveStepFromPayload({ status: "INVITED", source: "private", approved: true }, "invite", true),
    ).toBe("map");
    expect(
      deriveStepFromPayload({ status: "INVITED", source: "private", approved: true }, "map", false),
    ).toBeNull();
    expect(
      deriveStepFromPayload({ status: "INVITED", source: "private", approved: true }, "confirm", false),
    ).toBeNull();
  });
});

describe("seatsOfGuest / countCoveredSeats", () => {
  const seats = [
    seat({ id: "h1", status: "HELD", heldByGuestId: "g1" }),
    seat({ id: "b1", status: "BOOKED", bookedByGuestId: "g1" }),
    seat({ id: "h2", status: "HELD", heldByGuestId: "g2" }),
    seat({ id: "b2", status: "BOOKED", bookedByGuestId: "g2" }),
    // A soft-held seat (approval mode) has no holder — it must never
    // count as this guest's hold.
    seat({ id: "s1", status: "HELD", heldByGuestId: null }),
    seat({ id: "f1", status: "FREE" }),
  ];
  it("held + booked for this guest only; a VIP's reserved seats count", () => {
    expect(seatsOfGuest(seats, "g1")).toEqual({
      held: [seats[0]],
      booked: [seats[1]],
    });
    expect(countCoveredSeats(seats, "g1")).toBe(2);
    expect(countCoveredSeats(seats, "g2")).toBe(2);
    expect(countCoveredSeats(seats, "nobody")).toBe(0);
  });
});

describe("effectivePartyComing", () => {
  it("an explicit choice wins; a shortfall declares the held count; a full party sends nothing", () => {
    expect(effectivePartyComing(1, 1, 2)).toBe(1);
    expect(effectivePartyComing(null, 1, 2)).toBe(1);
    expect(effectivePartyComing(null, 2, 2)).toBeUndefined();
    expect(effectivePartyComing(null, 0, 1)).toBe(0);
  });
});

describe("split render pins (no effects run, no fetch)", () => {
  it("the thin shell is tier-0 empty, skeleton after the delay", () => {
    // R2-5: DelayedLoading renders nothing for 200 ms; the skeleton
    // + aria-busy status region follow (loading-tiers pins both).
    const html = renderToString(React.createElement(InviteFlow, { token: "tok" }));
    expect(html).toBe("");
    const states = fs.readFileSync(
      path.resolve("src/components/invite/InviteFlowStates.tsx"), "utf8");
    expect(states).toContain("DelayedLoading");
    expect(states).toContain("LoadingRegion");
    // Invite35 Lane D: neutral loading words, no night ghost.
    expect(states).toContain("dict.invitationOnItsWay");
    expect(states).not.toContain("dict.nightBeingSet");
  });

  it("the extracted state screens keep their copy", () => {
    expect(
      renderToString(React.createElement(DeletedInviteScreen, { eventName: "Gala Night" })),
    ).toContain("Gala Night");
    expect(
      renderToString(React.createElement(DeletedInviteScreen, { eventName: "Gala Night" })),
    ).toContain("This event no longer exists");
    expect(
      renderToString(React.createElement(DeletedInviteScreen, { eventName: "Gala Night" })),
    ).toContain("The host removed");
    expect(renderToString(React.createElement(InvalidLinkScreen))).toContain(
      "This invitation link doesn",
    );
    // Tier-0: nothing renders until the 200 ms delay passes.
    expect(renderToString(React.createElement(InviteLoadingSkeleton))).toBe("");
  });

  it("ChangeStep lists the meals and disables Save until there is something to save", () => {
    const base = {
      event,
      theme,
      notice: null,
      busy: false,
      seatLabelOf: (s: SeatView) => `${s.tableLabel} · ${s.label}`,
      onChangeMeal: () => {},
      onSubmit: () => {},
      onCancel: () => {},
      onDismissNotice: () => {},
    };
    const empty = renderToString(
      React.createElement(ChangeStep, {
        ...base,
        step: "change-confirm",
        changeSeats: [],
        changeMeal: null,
      }),
    );
    expect(empty).toContain("Meat");
    expect(empty).toContain("Vegetarian");
    expect(empty).toContain("Tap your new seats on the map");
    expect(empty).toContain("Save the change");
    // The class name carries "disabled:opacity-50" either way — the
    // attribute is the real signal.
    expect(empty).toContain('disabled=""');
    const withMeal = renderToString(
      React.createElement(ChangeStep, {
        ...base,
        step: "change-meal",
        changeSeats: [],
        changeMeal: "Meat",
      }),
    );
    expect(withMeal).toContain("Change your meal");
    expect(withMeal).not.toContain('disabled=""');
    const withSeats = renderToString(
      React.createElement(ChangeStep, {
        ...base,
        step: "change-confirm",
        changeSeats: [seat({ id: "h1", label: "4" })],
        changeMeal: "Meat",
      }),
    );
    expect(withSeats).toContain("T-01 · 4");
    expect(withSeats).toContain("Change your seat");
  });
});
