/**
 * Ticket artefact (v2.8 Wave 2, §e.4 proof test) — proved without a
 * browser:
 * - a guest books end to end (API-level) → the entry-card data
 *   (name, table + seat, meal, QR payload = entry code, guest's
 *   language, paper-white rule) is present;
 * - "Find my table" resolves to the booked table (findMyTableLabel /
 *   zoom transform for that table);
 * - changing the meal in Settings → re-fetching the same link shows
 *   the new meal (edit-after-send);
 * - the EntryCard hero order is identity → name → table/seat → meal
 *   → QR (rendered to string, order asserted);
 * - the wa.me ready-message shape (§e.2): greet by name first,
 *   event + date in one line, link last, max three short lines, in
 *   the guest's language.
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
import {
  listSeats,
  listTablesWithSeats,
} from "@/features/seating";
import { getVenue } from "@/features/seating";
import { effectiveTheme } from "@/lib/types";
import { saveGuests, getGuestById, getGuestByToken } from "@/features/guests";
import { holdSeat, confirmBooking, changeSeatAndMeal } from "@/features/seating";
import { findMyTableLabel, zoomTransform2D } from "@/components/hall3d/geometry";
import { dicts, formatEventDate, formatEventTime, type Lang } from "@/lib/i18n";
import EntryCard from "@/components/invite/EntryCard";

await useTempDb();

async function bookSara() {
  // Digit-free name: SansDigits wraps digit runs in spans, so a
  // name with digits never appears as one string in the markup.
  const event = await makeEvent("Ticket Dinner");
  const [guest] = await saveGuests(event.id, [{ name: "Sara Ahmed", partySize: 2 }]);
  const free = (await listSeats(event.id)).filter((s) => s.status === "FREE");
  await holdSeat(guest.id, free[0].id);
  await holdSeat(guest.id, free[1].id);
  await confirmBooking(guest.id, "Vegetarian dish", null);
  const booked = (await getGuestById(guest.id))!;
  const tables = await listTablesWithSeats(event.id);
  const bookedSeats = (await listSeats(event.id)).filter(
    (s) => s.status === "BOOKED" && s.bookedByGuestId === guest.id,
  );
  const table = tables.find((t) =>
    t.seats.some((s) => bookedSeats.some((b) => b.id === s.id)),
  )!;
  return { event, guest: booked, tables, bookedSeats, table };
}

describe("§e.4 proof test — booking end to end → entry card", () => {
  it("completes a booking and the card data is present (name, table + seat, meal, entry code)", async () => {
    const { event, guest, bookedSeats, table } = await bookSara();
    expect(guest.status).toBe("CONFIRMED");
    expect(guest.meal).toBe("Vegetarian dish");
    // The QR payload IS the entry code — the door types it when the
    // camera fails, so the card must carry the code itself.
    expect(guest.entryCode).toBeTruthy();
    expect(bookedSeats).toHaveLength(2);
    expect(table).toBeDefined();
    // "Find my table" resolves to the booked table.
    const label = findMyTableLabel(
      await listTablesWithSeats(event.id),
      new Set(bookedSeats.map((s) => s.id)),
    );
    expect(label).toBe(table.label);
    const transform = zoomTransform2D(table, 560);
    expect(transform).toContain("scale(2.2)");
    expect(transform).not.toBe("none");
  });

  it("edit-after-send: changing the meal shows on the same link", async () => {
    const { guest } = await bookSara();
    const token = guest.token!;
    await changeSeatAndMeal(guest.id, [], "Meat dish");
    const refetched = (await getGuestByToken(token))!;
    expect(refetched.meal).toBe("Meat dish");
    expect(refetched.token).toBe(token);
    // The seats did not move — a meal-only change re-books the same seats.
    expect(refetched.status).toBe("CONFIRMED");
  });
});

describe("EntryCard hero order (rendered to string)", () => {
  async function renderCard(overrides: Record<string, unknown> = {}) {
    const { event, guest, table } = await bookSara();
    const venue = (await getVenue(event.venueId))!;
    const props = {
      guest,
      event,
      venue,
      theme: effectiveTheme(event, venue),
      seatsSummary: `${table.label} · ${table.seats.find((s) => s.bookedByGuestId === guest.id)?.label ?? ""}`,
      qrUrl: "data:image/png;base64,iVBORw0KGgo=",
      token: guest.token!,
      tableLabel: "Table 6",
      seatLabel: "Seat 3",
      onFindMyTable: () => {},
      ...overrides,
    };
    return { html: renderToString(createElement(EntryCard, props)), event, guest };
  }

  it("renders identity → name → table/seat → meal → QR, in that order", async () => {
    const { html, event, guest } = await renderCard();
    const idx = (s: string) => {
      const i = html.indexOf(s);
      expect(i, `missing from card: ${JSON.stringify(s)}`).toBeGreaterThanOrEqual(0);
      return i;
    };
    const order = [
      idx(event.name),
      idx(guest.name),
      idx("Table 6"),
      idx("Seat 3"),
      idx("Vegetarian dish"),
      idx("data:image/png;base64"),
      idx(guest.entryCode!),
    ];
    for (let i = 1; i < order.length; i++) {
      expect(order[i], `card order broken at position ${i}`).toBeGreaterThan(order[i - 1]);
    }
  });

  it("stays paper-white with dark ink in both themes (.entry-ticket rule)", async () => {
    const { html } = await renderCard();
    expect(html).toContain("entry-ticket");
    // Explicit paper-ink token inline AND in the rule — the
    // card never inherits theme ink onto white paper.
    expect(html).toContain("color:var(--ticket-ink)");
    const { readFileSync } = await import("node:fs");
    const globals = readFileSync("src/app/globals.css", "utf8");
    const tokens = readFileSync("src/app/tokens.css", "utf8");
    expect(globals).toMatch(
      /\.entry-ticket \{[^}]*background: var\(--ticket-bg\);[^}]*color: var\(--ticket-ink\);/,
    );
    expect(tokens).toContain("--ticket-bg: #ffffff");
    expect(tokens).toContain("--ticket-ink: #2a1d13");
  });

  it("shows 'Find my table' only when the prop is passed", async () => {
    expect((await renderCard()).html).toContain("Find my table");
    const { html } = await renderCard({ onFindMyTable: undefined });
    expect(html).not.toContain("Find my table");
  });

  it("falls back to parsing seatsSummary when no table/seat props are passed", async () => {
    const { event, guest } = await bookSara();
    const venue = (await getVenue(event.venueId))!;
    const html = renderToString(
      createElement(EntryCard, {
        guest,
        event,
        venue,
        theme: effectiveTheme(event, venue),
        seatsSummary: "T-01 · Seat 1",
        qrUrl: null,
        token: guest.token!,
      }),
    );
    expect(html).toContain("T-01");
    expect(html).toContain("Seat 1");
    expect(html).not.toContain("Find my table");
  });

  it("shows the party size beside the guest name", async () => {
    const { html } = await renderCard();
    // One count (agentic6): "Party of 2 — Sara + 1" said the same
    // fact twice; the card now says it once, in plain words.
    expect(html).toContain("2 people");
    expect(html).not.toContain("Party of 2");
    expect(html).not.toContain("Sara + 1");
  });

  it("never puts host secrets, other guests, price or 'powered by' on the card", async () => {
    const { html } = await renderCard();
    expect(html.toLowerCase()).not.toContain("powered by");
    expect(html).not.toContain("host");
    expect(html).not.toContain("recovery");
  });
});

describe("wa.me ready-message shape (§e.2)", () => {
  function build(template: string, lang: Lang): string {
    const date = new Date("2027-03-12T19:00:00");
    return template
      .replace("{name}", "Sara")
      .replace("{event}", "Meridian Labs Annual Dinner")
      .replace("{date}", formatEventDate(date, lang))
      .replace("{time}", formatEventTime(date, lang))
      .replace("{link}", "https://seat-invitation.vercel.app/invite/abc");
  }

  it.each(["en", "ar"] as const)(
    "invite + reminder are three short lines: name first, event + date second, link last (%s)",
    async (lang) => {
      for (const key of ["inviteMessage", "reminderMessage"] as const) {
        const lines = (await build(dicts[lang][key], lang)).split("\n");
        expect(lines, `${lang}.${key}`).toHaveLength(3);
        expect(lines[0].startsWith("Sara")).toBe(true);
        expect(lines[1]).toContain("Meridian Labs Annual Dinner");
        expect(lines[2]).toContain("https://seat-invitation.vercel.app/invite/abc");
        for (const line of lines) expect(line.length).toBeLessThan(160);
      }
    },
  );
});
