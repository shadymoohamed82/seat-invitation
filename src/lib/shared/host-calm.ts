/**
 * Host calm (Wave 4 Slice 3) — pure rules, client-safe.
 *
 * The busy host's calm is a phase: before the night the dashboard
 * leads with what still needs a decision, during it with who is
 * inside, after it with the honest wrap-up — and everything that
 * no longer matters recedes instead of nagging. One exception
 * inbox collects everything needing the host; empty means calm,
 * said out loud. Catering numbers freeze at the host's chosen
 * point and later changes show as a diff with a DRAFT message the
 * host may copy and send themselves — nothing is ever auto-sent.
 * The print pack is version-stamped and its reprint diff names
 * exactly whose card changed. HN5: the seat-by-seat catering
 * sheet the kitchen/service actually works from.
 *
 * Counts follow the ONE covers rule PrintSection/eventStats use:
 * seats on a seated event, people (party size) on a seatless one.
 * Print/catering impact facts reuse slice 1's BookedSeatFact
 * shape (layout-consequences.ts) — never forked.
 */
import type { BookedSeatFact } from "./layout-consequences";
import { buildPlaceCards, type PlaceCardGuest } from "./place-cards";
import type { GuestStatus } from "@/lib/types";
import { isWaitingApproval } from "./host-needs";

export type EventPhase = "before" | "during" | "after";

/** During = doors window: 3h before start through 12h after. */
export function eventPhase(dateIso: string, now: Date): EventPhase {
  const start = new Date(dateIso).getTime();
  if (Number.isNaN(start)) return "before";
  const t = now.getTime();
  if (t < start - 3 * 3600_000) return "before";
  if (t <= start + 12 * 3600_000) return "during";
  return "after";
}

export interface CalmGuest extends PlaceCardGuest {
  partySize: number;
  /** Wave 4 Slice 4: door walk-in / full-hall waitlist (optional so
   * older callers/fixtures stay valid; absent = neither). */
  isWalkin?: boolean;
  waitlistAt?: string | null;
  accessRequest: "entrance" | "step-free" | null;
  note: string | null;
  /** Absent = approved (older fixtures); GuestView carries it. */
  approved?: boolean;
}

export type ExceptionKind = "walkin" | "unapproved" | "seat-request" | "access" | "waitlist" | "non-responder";
export interface ExceptionItem {
  kind: ExceptionKind;
  guestIds: string[];
  guestNames: string[];
  /** Seat-request queue depth (guests live in the approval queue). */
  count: number;
}

/**
 * Everything needing the host, in decision order. After the event
 * none of these can still be acted on, so the inbox is honestly
 * empty — the wrap-up (report/no-shows) is the after-phase job,
 * not a stale nag list.
 */
export function buildExceptionInbox(
  guests: CalmGuest[],
  opts: { seatRequests: number; phase: EventPhase },
): ExceptionItem[] {
  if (opts.phase === "after") return [];
  // Count = PEOPLE (party sizes), matching Home Needs-you and
  // eventStats — a party of 3 waiting is 3 people on every surface,
  // never 3 on Home and 1 in the inbox under the same noun.
  // Access stays requests (one per party); seat-request is queue depth.
  const pick = (kind: ExceptionKind, list: CalmGuest[]): ExceptionItem | null =>
    list.length
      ? { kind, guestIds: list.map((g) => g.id), guestNames: list.map((g) => g.name),
          count: kind === "access" ? list.length
            : list.reduce((n, g) => n + (g.partySize || 1), 0) }
      : null;
  const items: (ExceptionItem | null)[] = [
    // Wave 4 Slice 4: a person standing at the door outranks paperwork.
    pick("walkin", guests.filter((g) => g.isWalkin && g.status === "PENDING_APPROVAL")),
    pick("unapproved", guests.filter((g) => !g.isWalkin &&
      (g.status === "PENDING_APPROVAL" || isWaitingApproval(g)))),
    opts.seatRequests > 0
      ? { kind: "seat-request", guestIds: [], guestNames: [], count: opts.seatRequests }
      : null,
    pick("access", guests.filter((g) => g.accessRequest && g.status !== "DECLINED" && !g.isSample)),
    pick("waitlist", guests.filter((g) =>
      g.waitlistAt && !["CONFIRMED", "ARRIVED", "DECLINED"].includes(g.status))),
    // During the night a non-responder is a door question, not a
    // chase — chasing stops, calm wins.
    opts.phase === "before"
      ? pick("non-responder", guests.filter((g) => g.status === "INVITED" && g.approved !== false && !g.isSample))
      : null,
  ];
  return items.filter((i): i is ExceptionItem => i !== null);
}

export interface CateringSnapshot {
  covers: number;
  meals: Record<string, number>;
}

export function cateringSnapshot(guests: CalmGuest[], hasSeating: boolean): CateringSnapshot {
  const meals: Record<string, number> = {};
  let covers = 0;
  for (const g of guests) {
    const n = hasSeating
      ? g.seats.length
      : g.status === "CONFIRMED" || g.status === "ARRIVED"
        ? g.partySize
        : 0;
    if (n === 0) continue;
    covers += n;
    if (g.meal) meals[g.meal] = (meals[g.meal] ?? 0) + n;
  }
  return { covers, meals };
}

export interface CateringDiffRow { meal: string; frozen: number; now: number; delta: number }

export function cateringDiff(frozen: CateringSnapshot, now: CateringSnapshot): CateringDiffRow[] {
  const meals = [...new Set([...Object.keys(frozen.meals), ...Object.keys(now.meals)])].sort();
  return meals
    .map((meal) => ({
      meal,
      frozen: frozen.meals[meal] ?? 0,
      now: now.meals[meal] ?? 0,
      delta: (now.meals[meal] ?? 0) - (frozen.meals[meal] ?? 0),
    }))
    .filter((r) => r.delta !== 0);
}

/** Draft ONLY — the host copies/sends it themselves. Never auto-sent. */
export function cateringDraft(
  eventName: string,
  frozen: CateringSnapshot,
  now: CateringSnapshot,
  labels: { frozen: string; now: string; covers: string },
): string {
  const lines = [
    `${eventName} — ${labels.covers}: ${frozen.covers} → ${now.covers}`,
    ...cateringDiff(frozen, now).map(
      (r) => `${r.meal}: ${r.frozen} → ${r.now} (${r.delta > 0 ? "+" : ""}${r.delta})`,
    ),
  ];
  if (lines.length === 1) lines.push(`${labels.frozen} = ${labels.now}`);
  return lines.join("\n");
}

/** HN5 — per-table, per-seat sheet for kitchen/service. */
export interface CateringSheetTable {
  tableLabel: string;
  rows: (BookedSeatFact & { note: string | null })[];
  mealTotals: Record<string, number>;
}

export function buildCateringSheet(guests: CalmGuest[]): CateringSheetTable[] {
  const byTable = new Map<string, CateringSheetTable>();
  for (const g of guests) {
    if (g.status !== "CONFIRMED" && g.status !== "ARRIVED") continue;
    for (const s of g.seats) {
      let table = byTable.get(s.tableLabel);
      if (!table) {
        table = { tableLabel: s.tableLabel, rows: [], mealTotals: {} };
        byTable.set(s.tableLabel, table);
      }
      table.rows.push({
        guestId: g.id, guestName: g.name, tableLabel: s.tableLabel,
        seatLabel: s.seatLabel, meal: g.meal, note: g.note,
      });
      if (g.meal) table.mealTotals[g.meal] = (table.mealTotals[g.meal] ?? 0) + 1;
    }
  }
  const tables = [...byTable.values()].sort((a, b) => a.tableLabel.localeCompare(b.tableLabel, undefined, { numeric: true }));
  for (const t of tables)
    t.rows.sort((a, b) => Number(a.seatLabel) - Number(b.seatLabel) || a.seatLabel.localeCompare(b.seatLabel));
  return tables;
}

/** One-tap print pack: cards + guest list + seating chart, stamped. */
export interface PrintPackSnapshot {
  hash: string;
  cards: { guestId: string; name: string; line: string }[];
}

function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function printPackSnapshot(
  guests: CalmGuest[],
  displayNames: Map<string, string>,
): PrintPackSnapshot {
  const cards = buildPlaceCards(guests, displayNames, null).map((c) => ({
    guestId: c.guestId,
    name: c.name,
    line: `${c.tableDisplayName ?? c.tableLabel}|${c.seatLabels.join(",")}|${c.meal ?? ""}`,
  }));
  const sheet = buildCateringSheet(guests)
    .map((t) => `${t.tableLabel}:${t.rows.map((r) => `${r.seatLabel}=${r.guestName}/${r.meal ?? ""}`).join(";")}`)
    .join("\n");
  return { hash: fnv(JSON.stringify(cards) + sheet), cards };
}

export interface PrintPackDiff { added: string[]; removed: string[]; changed: string[] }

export function printPackDiff(
  previous: PrintPackSnapshot | null,
  next: PrintPackSnapshot,
): PrintPackDiff {
  if (!previous) return { added: next.cards.map((c) => c.name), removed: [], changed: [] };
  const prev = new Map(previous.cards.map((c) => [c.guestId, c]));
  const cur = new Map(next.cards.map((c) => [c.guestId, c]));
  return {
    added: next.cards.filter((c) => !prev.has(c.guestId)).map((c) => c.name),
    removed: previous.cards.filter((c) => !cur.has(c.guestId)).map((c) => c.name),
    changed: next.cards
      .filter((c) => prev.has(c.guestId) && prev.get(c.guestId)!.line !== c.line)
      .map((c) => c.name),
  };
}

export type { GuestStatus };
