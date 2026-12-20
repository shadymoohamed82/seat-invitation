/**
 * 3D Option 1 (full-team round, Phase 2) + door entry-card variant
 * (design-door-mode §2) — proof tests, no browser:
 *
 * - the new dictionary keys exist in both languages with the exact
 *   approved copy, and the Arabic ones spell out "ثلاثية الأبعاد"
 *   with no Latin "3D" inside (language purity);
 * - the 3D load timeout is 15 s;
 * - the entry card in name-list mode renders NO QR (no image, no
 *   loading placeholder), the entry code only as one quiet line,
 *   the name-list door line under the card — and the QR card is
 *   unchanged for QR-mode events (the safe default, including a
 *   stale event with no doorMode at all).
 *
 * The browser behaviour (hero button placement + click, hold-card
 * "my table in 3D" focus, timeout firing on a killed chunk, retry
 * re-fetching it, reduced-motion camera jump, WebGL-less fallback)
 * is proven by the screens harness + the 3D playwright script, not
 * here — vitest runs in node, with no DOM and no canvas.
 */
import * as React from "react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

// The app's .tsx files compile JSX to React.createElement with no
// React import (Next's compiler provides it at build time); under
// vitest the global has to be provided here, before rendering.
(globalThis as unknown as { React: typeof React }).React = React;
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { createEvent } from "@/features/events";
import {
  listSeats,
  listTablesWithSeats,
} from "@/features/seating";
import { getVenue } from "@/features/seating";
import { effectiveTheme } from "@/lib/types";
import { saveGuests, getGuestById } from "@/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";
import { dicts } from "@/lib/i18n";
import { THREE_D_LOAD_TIMEOUT_MS } from "@/components/hall3d/Hall3DView";
import EntryCard from "@/components/invite/EntryCard";

await useTempDb();

const LATIN = /[A-Za-z]/;

describe("3D Option 1 — dictionary", () => {
  it("has the hero sub-line and 'my table in 3D' in both languages, exact copy", () => {
    expect(dicts.en.view3DHeroSub).toBe(
      "Walk through the room before you pick your seat",
    );
    expect(dicts.en.viewMyTable3D).toBe("See my table in 3D");
    expect(dicts.ar.view3DHeroSub).toBe("اتفرّج على القاعة قبل ما تختار مكانك");
    expect(dicts.ar.viewMyTable3D).toBe("شوف طاولتي ثلاثية الأبعاد");
  });

  it("spells 'three-dimensional' out in Arabic — no Latin '3D' inside any new AR string", () => {
    // The table button names it ("شوف طاولتي ثلاثية الأبعاد");
    // the hero sub-line says "the hall" without repeating the
    // word — both must still carry no Latin at all.
    expect(dicts.ar.viewMyTable3D).toContain("ثلاثية الأبعاد");
    for (const key of ["view3DHeroSub", "viewMyTable3D"] as const) {
      const ar = dicts.ar[key];
      expect(ar).not.toContain("3D");
      expect(ar.replace(/[^A-Za-z]/g, ""), key).toBe("");
    }
    expect(LATIN.test(dicts.ar.view3DHeroSub)).toBe(false);
    expect(LATIN.test(dicts.ar.viewMyTable3D)).toBe(false);
  });

  it("has the name-list entry-card strings in both languages, pure Arabic", () => {
    expect(dicts.en.ticketTellName).toBe(
      "Tell the door your name — your table and seat are on this card",
    );
    expect(dicts.en.ticketCodeIfAsked).toBe(
      "Your code — only if they ask at the door:",
    );
    expect(dicts.ar.ticketTellName).toBe(
      "اذكر اسمك عند الباب — الطاولة والمقعد مكتوبان على البطاقة",
    );
    expect(dicts.ar.ticketCodeIfAsked).toBe("رمز الدخول — عند الطلب عند الباب فقط:");
    expect(LATIN.test(dicts.ar.ticketTellName)).toBe(false);
    expect(LATIN.test(dicts.ar.ticketCodeIfAsked)).toBe(false);
  });
});

describe("3D Option 1 — load timeout", () => {
  it("times a stalled 3D chunk out at 15 s (loading-report L-11)", () => {
    expect(THREE_D_LOAD_TIMEOUT_MS).toBe(15_000);
  });
});

describe("door entry-card variant (design-door-mode §2)", () => {
  async function bookGuest(doorMode?: "qr" | "name-list") {
    // Digit-free name: SansDigits wraps digit runs in spans, so a
    // name with digits never appears as one string in the markup.
    const event =
      doorMode === undefined
        ? await makeEvent("Card Dinner")
        : await createEvent({
            name: "Card Dinner",
            date: "2027-03-12T19:00:00",
            venueId: "grand-hall",
            doorMode,
          });
    const [guest] = await saveGuests(event.id, [
      { name: "Sara Ahmed", partySize: 1 },
    ]);
    const free = (await listSeats(event.id)).filter(
      (s) => s.status === "FREE",
    );
    await holdSeat(guest.id, free[0].id);
    await confirmBooking(guest.id, "Vegetarian dish", null);
    const booked = (await getGuestById(guest.id))!;
    const tables = await listTablesWithSeats(event.id);
    const bookedSeat = (await listSeats(event.id)).find(
      (s) => s.status === "BOOKED" && s.bookedByGuestId === guest.id,
    )!;
    const table = tables.find((t) =>
      t.seats.some((s) => s.id === bookedSeat.id),
    )!;
    return { event, guest: booked, table, bookedSeat };
  }

  async function renderCard(overrides: Record<string, unknown> = {}) {
    const { event, guest, table, bookedSeat } = await bookGuest(
      overrides.doorMode as "qr" | "name-list" | undefined,
    );
    const venue = (await getVenue(event.venueId))!;
    const props = {
      guest,
      event,
      venue,
      theme: effectiveTheme(event, venue),
      seatsSummary: `${table.label} · ${bookedSeat.label}`,
      qrUrl: "data:image/png;base64,iVBORw0KGgo=",
      token: guest.token!,
      tableLabel: table.label,
      seatLabel: bookedSeat.label,
      onFindMyTable: () => {},
    };
    return {
      html: renderToString(createElement(EntryCard, props)),
      event,
      guest,
    };
  }

  it("name-list: no QR image, no QR loading placeholder, code only as one quiet line", async () => {
    const { html, guest } = await renderCard({ doorMode: "name-list" });
    expect(html).not.toContain("data:image/png;base64");
    expect(html).not.toContain("h-56 w-56");
    // The large code line is gone (font-mono text-2xl — the seat
    // hero number is text-2xl too, so the class must name the
    // mono code line, not any 2xl text); the code itself survives,
    // once, in the quiet line.
    expect(html).not.toContain("font-mono text-2xl");
    expect(html).toContain(dicts.en.ticketCodeIfAsked);
    expect(html).toContain(guest.entryCode!);
    // The code appears exactly twice in the whole page: once in
    // the quiet line, once in the Google Calendar link's details
    // param (pre-existing — the calendar invite names the code,
    // in QR mode too). It never appears as the large card line.
    expect(html.split(guest.entryCode!).length - 1).toBe(2);
    expect(
      html.indexOf(dicts.en.ticketCodeIfAsked),
    ).toBeLessThan(html.indexOf(guest.entryCode!));
    // The door line under the card is the name-list line, not the
    // QR line — and the QR line is nowhere on the card.
    expect(html).toContain(dicts.en.ticketTellName);
    expect(html).not.toContain(dicts.en.showAtDoor);
  });

  it("name-list: name and table stay on the card, in the same order", async () => {
    const { html, event, guest } = await renderCard({ doorMode: "name-list" });
    const idx = (s: string) => {
      const i = html.indexOf(s);
      expect(i, `missing from card: ${JSON.stringify(s)}`).toBeGreaterThanOrEqual(0);
      return i;
    };
    const order = [
      idx(event.name),
      idx(guest.name),
      idx("Vegetarian dish"),
      idx(dicts.en.ticketCodeIfAsked),
      idx(guest.entryCode!),
      idx(dicts.en.ticketTellName),
    ];
    for (let i = 1; i < order.length; i++) {
      expect(order[i], `card order broken at position ${i}`).toBeGreaterThan(
        order[i - 1],
      );
    }
  });

  it("QR mode: the card is unchanged — big QR, large code, show-at-door line", async () => {
    const { html, guest } = await renderCard({ doorMode: "qr" });
    expect(html).toContain("data:image/png;base64");
    expect(html).toContain("font-mono text-2xl");
    expect(html).toContain(guest.entryCode!);
    expect(html).toContain(dicts.en.showAtDoor);
    expect(html).not.toContain(dicts.en.ticketTellName);
  });

  it("no doorMode (stale event): the safe default — the QR card, never a blank", async () => {
    const { html, guest } = await renderCard();
    expect(html).toContain("data:image/png;base64");
    expect(html).toContain(guest.entryCode!);
    expect(html).toContain(dicts.en.showAtDoor);
  });
});
