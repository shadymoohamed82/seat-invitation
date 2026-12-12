/**
 * Door mode — Settings control + re-open notice + guest re-open
 * (full-team round, Phase 2, design-door-mode §1/§2/§7; the audit's
 * §2b gap: the server accepted a doorMode patch but no UI sent it,
 * and the re-open notice keys had no consumer).
 *
 * WHAT THIS FILE PROVES:
 * - API: PATCH name-list → QR before the first check-in returns
 *   200 with doorModeChanged {from, to}, persists, and the guest's
 *   entry code is unchanged; QR → name-list likewise.
 * - API: after the first check-in the same PATCH is refused with
 *   409 code DOOR_MODE_LOCKED and nothing persists — while a
 *   same-mode write still succeeds (a no-op is never locked).
 * - API: GET reports doorStarted (host-only) — false before the
 *   first check-in, true after; a non-host GET never sees it.
 * - UI (DoorModeSection, renderToStaticMarkup, EN + AR): the two
 *   radio cards carry the design's exact copy; a pending
 *   name-list → QR switch shows doorModeReopenNotice (and not the
 *   QR-still-works line); a pending QR → name-list switch shows
 *   doorModeQrStillWorks (and not the re-open line); no switch
 *   shows neither; a locked door shows doorModeLocked and the
 *   radios are disabled; a just-saved switch still shows its
 *   notice after the save.
 * - Language purity: the Arabic re-open notice carries no Latin
 *   letters other than the "QR" technical token.
 * - Guest re-open (the designed path, host action → notice →
 *   guest re-opens their link): the same confirmed guest's card
 *   renders with NO QR in name-list mode and WITH the QR image
 *   after the mode flips back to QR — same entry code, same seat.
 *
 * WHAT IT CANNOT PROVE: the live click in Settings (the save
 * button → PATCH → notice) and the phone pass — those belong to
 * the screens harness + the FDE rehearsal, not node. No automatic
 * sending exists anywhere in this flow (the host tells guests);
 * this file pins the copy that says so.
 *
 * Teardown deletes scratch events by exact ID (never a time
 * cutoff). No test data touches the live DB (temp DB via setup.ts).
 */
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";

// LanguageProvider calls useRouter, so the router is mocked;
// renderToStaticMarkup runs no effects, so no document/cookie
// access happens.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

// Vitest/esbuild compiles the components' JSX with the classic
// runtime (React.createElement), so rendering them needs React on
// the global object — same as tests/checkin-camera.test.ts does.
(globalThis as unknown as { React: typeof React }).React = React;

import { LanguageProvider } from "@/components/LanguageProvider";
import DoorModeSection from "@/components/settings/DoorModeSection";
import EntryCard from "@/components/invite/EntryCard";
import { dicts } from "@/lib/i18n";
import { effectiveTheme, type DoorMode, type VenueTheme } from "@/lib/types";
import {
  createEventWithHostSecret,
  deleteEvent,
  getEvent,
  updateEventSettings,
} from "@/features/events";
import {
  listSeats,
  listTablesWithSeats,
} from "@/features/seating";
import { getVenue } from "@/features/seating";
import { saveGuests, getGuestById } from "@/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";
import { checkIn } from "@/lib/checkin";
import { newOperationId } from "@/lib/tokens";
import {
  GET as getEventRoute,
  PATCH as patchEventRoute,
} from "@/app/api/events/[id]/route";

await useTempDb();

const themeFixture: VenueTheme = {
  bg: "#000000",
  surface: "#111111",
  ink: "#ffffff",
  muted: "#999999",
  gold: "#C9A227",
  goldDeep: "#8a6d1b",
  burgundy: "#6D1A2D",
};

function patchJson(url: string, body: Record<string, unknown>, hostSecret: string) {
  return patchEventRoute(
    new NextRequest(`${url}?host=${encodeURIComponent(hostSecret)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: url.split("/").pop()! }) },
  );
}

function getJson(url: string, hostSecret?: string) {
  const u = hostSecret
    ? `${url}?host=${encodeURIComponent(hostSecret)}`
    : url;
  return getEventRoute(new NextRequest(u), {
    params: Promise.resolve({ id: url.split("/").pop()! }),
  });
}

async function confirmedGuest(eventId: string, name: string) {
  const [guest] = await saveGuests(eventId, [{ name, partySize: 1 }]);
  const seat = (await listSeats(eventId)).find((s) => s.status === "FREE")!;
  await holdSeat(guest.id, seat.id);
  await confirmBooking(guest.id, "Chicken", null);
  return (await getGuestById(guest.id))!;
}

const decode = (html: string): string =>
  html
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");

function renderSection(
  props: {
    value: DoorMode;
    savedValue: DoorMode;
    locked: boolean;
    justChanged?: { from: DoorMode; to: DoorMode } | null;
  },
  lang: "en" | "ar",
): string {
  return decode(
    renderToStaticMarkup(
      createElement(LanguageProvider, {
        initialLang: lang,
        initialDict: dicts[lang],
        children: createElement(DoorModeSection, {
          value: props.value,
          savedValue: props.savedValue,
          locked: props.locked,
          justChanged: props.justChanged ?? null,
          theme: themeFixture,
          onChange: () => {},
        }),
      }),
    ),
  );
}

describe("door mode settings — the re-open notice copy (both dicts)", () => {
  it("has the exact design wording in EN + AR, and the lock line", () => {
    expect(dicts.en.doorModeReopenNotice).toBe(
      "Guests who already have their card need to re-open their link for the QR code — they are not told automatically.",
    );
    expect(dicts.ar.doorModeReopenNotice).toBe(
      "الضيوف اللي معاهم البطاقة لازم يفتحوا اللينك تاني عشان ياخدوا رمز الـQR — ومحدش هيبلّغهم أوتوماتيك.",
    );
    expect(dicts.en.doorModeQrStillWorks).toBe(
      "Guests who already have their card can still use it — the QR still works at the door.",
    );
    expect(dicts.ar.doorModeQrStillWorks).toBe(
      "الضيوف اللي معاهم البطاقة يقدروا يستخدموها عادي — الـQR لسه شغال عند الباب.",
    );
    expect(dicts.en.doorModeLocked).toBe(
      "The door has started — changing the rule mid-night would confuse the door team.",
    );
    expect(dicts.ar.doorModeLocked).toBe(
      "الباب بدأ يدخّل — تغيير القاعدة في نص الليلة هيلغبط فريق الباب.",
    );
  });

  it("the Arabic re-open notice carries no Latin except the QR token", () => {
    const stripped = dicts.ar.doorModeReopenNotice.replace(/QR/g, "");
    expect(stripped).not.toMatch(/[A-Za-z]/);
    const strippedStill = dicts.ar.doorModeQrStillWorks.replace(/QR/g, "");
    expect(strippedStill).not.toMatch(/[A-Za-z]/);
  });
});

describe("door mode settings — PATCH reports the switch, locks after the first check-in", () => {
  it("name-list → QR before the first check-in: 200, doorModeChanged, code unchanged", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Door settings reopen ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      doorMode: "name-list",
    });
    try {
      const guest = await confirmedGuest(event.id, "Reopen Guest");
      const codeBefore = guest.entryCode;
      const res = await patchJson(
        `http://localhost/api/events/${event.id}`,
        { doorMode: "qr" },
        hostSecret,
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.doorModeChanged).toEqual({ from: "name-list", to: "qr" });
      expect(data.event.doorMode).toBe("qr");
      expect((await getEvent(event.id))?.doorMode).toBe("qr");
      // Entry codes never change on a mode switch (design §7).
      expect((await getGuestById(guest.id))?.entryCode).toBe(codeBefore);
    } finally {
      await deleteEvent(event.id);
    }
  });

  it("QR → name-list before the first check-in: 200, doorModeChanged, code unchanged", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Door settings to namelist ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      doorMode: "qr",
    });
    try {
      const guest = await confirmedGuest(event.id, "To Name List Guest");
      const codeBefore = guest.entryCode;
      const res = await patchJson(
        `http://localhost/api/events/${event.id}`,
        { doorMode: "name-list" },
        hostSecret,
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.doorModeChanged).toEqual({ from: "qr", to: "name-list" });
      expect((await getGuestById(guest.id))?.entryCode).toBe(codeBefore);
    } finally {
      await deleteEvent(event.id);
    }
  });

  it("after the first check-in: the switch is refused 409 DOOR_MODE_LOCKED, nothing persists; a same-mode write still succeeds", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Door settings locked ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      doorMode: "name-list",
    });
    try {
      const guest = await confirmedGuest(event.id, "Locked Guest");
      await checkIn({
        operationId: newOperationId(),
        guestId: guest.id,
        method: "manual-name",
        scannedAt: new Date().toISOString(),
        eventId: event.id,
      });
      const res = await patchJson(
        `http://localhost/api/events/${event.id}`,
        { doorMode: "qr" },
        hostSecret,
      );
      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.code).toBe("DOOR_MODE_LOCKED");
      expect((await getEvent(event.id))?.doorMode).toBe("name-list");
      // A no-op write (same mode again) is never locked.
      const noop = await patchJson(
        `http://localhost/api/events/${event.id}`,
        { doorMode: "name-list" },
        hostSecret,
      );
      expect(noop.status).toBe(200);
    } finally {
      await deleteEvent(event.id);
    }
  });

  it("GET reports doorStarted host-only: false before, true after the first check-in", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Door settings started ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      doorMode: "qr",
    });
    try {
      const before = await getJson(
        `http://localhost/api/events/${event.id}`,
        hostSecret,
      );
      expect(before.status).toBe(200);
      expect((await before.json()).doorStarted).toBe(false);
      // A non-host GET never sees the lock state.
      const pub = await getJson(`http://localhost/api/events/${event.id}`);
      expect((await pub.json()).doorStarted).toBe(false);
      const guest = await confirmedGuest(event.id, "Started Guest");
      await checkIn({
        operationId: newOperationId(),
        guestId: guest.id,
        method: "qr",
        scannedAt: new Date().toISOString(),
        eventId: event.id,
      });
      const after = await getJson(
        `http://localhost/api/events/${event.id}`,
        hostSecret,
      );
      expect((await after.json()).doorStarted).toBe(true);
    } finally {
      await deleteEvent(event.id);
    }
  });
});

describe("door mode settings — DoorModeSection (host UI)", () => {
  it("EN: shows both options with the design's exact copy, no notice when unchanged", () => {
    const html = renderSection({ value: "qr", savedValue: "qr", locked: false }, "en");
    expect(html).toContain(dicts.en.doorModeTitle);
    expect(html).toContain(dicts.en.doorModeHelp);
    expect(html).toContain(dicts.en.doorModeQr);
    expect(html).toContain(dicts.en.doorModeQrHelp);
    expect(html).toContain(dicts.en.doorModeNameList);
    expect(html).toContain(dicts.en.doorModeNameListHelp);
    expect(html).not.toContain(dicts.en.doorModeReopenNotice);
    expect(html).not.toContain(dicts.en.doorModeQrStillWorks);
    expect(html).not.toContain(dicts.en.doorModeLocked);
    expect(html).not.toContain("disabled");
  });

  it("EN: a pending name-list → QR switch shows the re-open notice, not the still-works line", () => {
    const html = renderSection(
      { value: "qr", savedValue: "name-list", locked: false },
      "en",
    );
    expect(html).toContain(dicts.en.doorModeReopenNotice);
    expect(html).not.toContain(dicts.en.doorModeQrStillWorks);
  });

  it("EN: a pending QR → name-list switch shows the still-works line, not the re-open notice", () => {
    const html = renderSection(
      { value: "name-list", savedValue: "qr", locked: false },
      "en",
    );
    expect(html).toContain(dicts.en.doorModeQrStillWorks);
    expect(html).not.toContain(dicts.en.doorModeReopenNotice);
  });

  it("EN: a just-saved name-list → QR switch still shows the re-open notice after the save", () => {
    const html = renderSection(
      {
        value: "qr",
        savedValue: "qr",
        locked: false,
        justChanged: { from: "name-list", to: "qr" },
      },
      "en",
    );
    expect(html).toContain(dicts.en.doorModeReopenNotice);
  });

  it("EN: locked — the lock reason shows and both radios are disabled", () => {
    const html = renderSection(
      { value: "name-list", savedValue: "name-list", locked: true },
      "en",
    );
    expect(html).toContain(dicts.en.doorModeLocked);
    // Both radio inputs disabled — no pending notice either, the
    // switch cannot be staged once the door has started.
    expect(html.match(/disabled/g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).not.toContain(dicts.en.doorModeReopenNotice);
    expect(html).not.toContain(dicts.en.doorModeQrStillWorks);
  });

  it("AR: the pending name-list → QR switch shows the Arabic re-open notice", () => {
    const html = renderSection(
      { value: "qr", savedValue: "name-list", locked: false },
      "ar",
    );
    expect(html).toContain(dicts.ar.doorModeReopenNotice);
    expect(html).toContain(dicts.ar.doorModeTitle);
    expect(html).not.toContain(dicts.ar.doorModeQrStillWorks);
  });

  it("AR: locked — the Arabic lock reason shows", () => {
    const html = renderSection(
      { value: "qr", savedValue: "qr", locked: true },
      "ar",
    );
    expect(html).toContain(dicts.ar.doorModeLocked);
  });
});

describe("door mode settings — guest re-open after a name-list → QR switch", () => {
  it("the same guest's card has no QR in name-list mode, and the QR back after the flip to QR — same code, same seat", async () => {
    const { event } = await createEventWithHostSecret({
      name: `Door reopen card ${Date.now()}-${Math.random()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      doorMode: "name-list",
    });
    try {
      const guest = await confirmedGuest(event.id, "Reopen Card Guest");
      const venue = (await getVenue(event.venueId))!;
      const tables = await listTablesWithSeats(event.id);
      const bookedSeat = (await listSeats(event.id)).find(
        (s) => s.status === "BOOKED" && s.bookedByGuestId === guest.id,
      )!;
      const table = tables.find((t) =>
        t.seats.some((s) => s.id === bookedSeat.id),
      )!;
      const renderCard = async () => {
        const fresh = (await getEvent(event.id))!;
        return decode(
          renderToStaticMarkup(
            createElement(LanguageProvider, {
              initialLang: "en",
              initialDict: dicts.en,
              children: createElement(EntryCard, {
                guest,
                event: fresh,
                venue,
                theme: effectiveTheme(fresh, venue),
                seatsSummary: `${table.label} · ${bookedSeat.label}`,
                qrUrl: "data:image/png;base64,iVBORw0KGgo=",
                token: guest.token ?? "",
                tableLabel: table.label,
                seatLabel: bookedSeat.label,
                onFindMyTable: () => {},
              }),
            }),
          ),
        );
      };
      // Name-list mode: no QR image, code only as the quiet line.
      const before = await renderCard();
      expect(before).not.toContain("data:image/png;base64");
      expect(before).toContain(dicts.en.ticketCodeIfAsked);
      const code = guest.entryCode!;
      // The host flips the mode back to QR (before any check-in).
      const flipped = await updateEventSettings(event.id, { doorMode: "qr" });
      expect(flipped.doorMode).toBe("qr");
      // The guest re-opens their link: the card is the QR card
      // again — same code, same seat, QR image back.
      const after = await renderCard();
      expect(after).toContain("data:image/png;base64");
      expect(after).toContain("font-mono text-2xl");
      expect(after).toContain(code);
      expect(after).toContain(table.label);
      expect((await getGuestById(guest.id))?.entryCode).toBe(code);
    } finally {
      await deleteEvent(event.id);
    }
  });
});
