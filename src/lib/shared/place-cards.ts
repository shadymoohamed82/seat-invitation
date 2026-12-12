// Shared (row 3, feature boundaries): the card builder is
// imported by VALUE from a client component (PrintSection), so it
// lives in shared — never behind the seating barrel, which also
// carries server code (db) that would break the client build
// (1d lesson). The seating index re-exports it for server callers.
/**
 * Printable place cards / table tents (full-team round, Phase 2,
 * feature #4).
 *
 * One card per confirmed guest: name + table + seat + meal ONLY —
 * no QR, no entry code, no link. The card is not a credential; the
 * phone entry card stays the credential, and the venue puts the
 * paper card on the seat so the guest finds their name when they
 * arrive. The host prints from the dashboard instead of retyping
 * 100–300 names, tables and seats from a screen.
 *
 * Who gets a card:
 * - CONFIRMED or ARRIVED guests only — the same "confirmed" the
 *   codebase already uses for the numbers deadline
 *   (events.confirmedGuests: IN ('CONFIRMED', 'ARRIVED')). An
 *   INVITED, PENDING_APPROVAL or DECLINED guest never gets one:
 *   a card on a seat is a promise that guest is coming.
 * - A confirmed guest with no seat gets no card — a card with no
 *   table or seat would send the venue to the wrong place. In every
 *   normal flow CONFIRMED implies at least one seat (confirm needs
 *   a hold; VIP assign books one); a seat-less confirmed guest is
 *   a data anomaly the dashboard already surfaces elsewhere.
 *
 * One card per GUEST, not per seat: a party of two is one guest row
 * holding two seats, and their card lists both seats — the same
 * count the dashboard shows ("{count} cards" counts guest rows).
 * Seats that span two tables (possible after a seat change) still
 * land on one card, which lists every seat; the per-table filter
 * matches a guest when ANY of their seats is at that table.
 *
 * GUEST: finds their name on their seat when they arrive — nothing
 * to install, nothing to tap.
 * HOST: prints cards instead of retyping names; the per-table
 * filter prints one table at a time for the venue's per-table setup.
 * SHADY (operator): the cards are host self-serve print — no
 * design builder, no photos, no new dependency; they reuse the
 * existing print path (window.print + print CSS, like the seating
 * plan) and the data the seating plan already has.
 */
// Seating feature (row 3, feature boundaries): moved verbatim from
// src/lib/webgl.ts — the 3D availability gate belongs to seating.
import type { GuestStatus } from "@/lib/types";

/** The guest fields a card needs — GuestView satisfies this. */
export interface PlaceCardGuest {
  id: string;
  name: string;
  status: GuestStatus;
  meal: string | null;
  seats: { tableLabel: string; seatLabel: string }[];
  /**
   * Living Demo (020) — a SAMPLE guest, not a real one. Optional so
   * callers that predate the flag keep compiling; absent reads as a
   * real guest. GuestView carries it (required).
   */
  isSample?: boolean;
}

/** One printable card. */
export interface PlaceCard {
  guestId: string;
  /** The guest's name exactly as typed — never truncated: a card
   * that cuts a name sends the guest to the wrong seat. Long names
   * wrap (overflow-wrap: anywhere in the card CSS). */
  name: string;
  /**
   * Living Demo (020) — true when the guest is a sample guest.
   * The card renders the "Sample guest" badge for it (PrintSection,
   * preview + printed card + plan name list), so a printed sample
   * is never mistaken for a real guest.
   */
  isSample: boolean;
  /** Table label ("T-01") — the display name rides alongside when
   * the table has one ("Acme"), so the card reads like the plan. */
  tableLabel: string;
  tableDisplayName: string | null;
  /** Every seat this guest holds, in seat-label order. */
  seatLabels: string[];
  /** The guest's meal choice, or null — the card then shows the
   * "no meal chosen" line instead of leaving the meal blank (a
   * blank meal on a card reads as "no meal", which is wrong). */
  meal: string | null;
}

/**
 * Build the cards for an event: confirmed guests only, sorted by
 * table, then first seat, then name — so the printed stack comes
 * out in table order and the venue can cut table by table.
 * `tableFilter` limits to one table (matches any seat at it);
 * null/undefined means all tables.
 */
export function buildPlaceCards(
  guests: PlaceCardGuest[],
  tableDisplayNames: Map<string, string>,
  tableFilter?: string | null,
): PlaceCard[] {
  const cards: PlaceCard[] = [];
  for (const g of guests) {
    if (g.status !== "CONFIRMED" && g.status !== "ARRIVED") continue;
    if (g.seats.length === 0) continue;
    const seats = [...g.seats].sort(
      (a, b) =>
        a.tableLabel.localeCompare(b.tableLabel) || a.seatLabel.localeCompare(b.seatLabel),
    );
    if (tableFilter && !seats.some((s) => s.tableLabel === tableFilter)) continue;
    // The card's table is the table of the guest's first seat;
    // every seat is listed on the card itself.
    const tableLabel = seats[0].tableLabel;
    cards.push({
      guestId: g.id,
      name: g.name,
      isSample: g.isSample ?? false,
      tableLabel,
      tableDisplayName: tableDisplayNames.get(tableLabel) ?? null,
      seatLabels: seats.map((s) => s.seatLabel),
      meal: g.meal,
    });
  }
  cards.sort(
    (a, b) =>
      a.tableLabel.localeCompare(b.tableLabel) ||
      (a.seatLabels[0] ?? "").localeCompare(b.seatLabels[0] ?? "") ||
      a.name.localeCompare(b.name),
  );
  return cards;
}
