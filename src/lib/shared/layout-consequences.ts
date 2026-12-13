/**
 * Locked-hall edit consequences — planned BEFORE anything applies
 * (Wave 4 Slice 1, atlas W4-03).
 *
 * Editing a hall with bookings used to be a blind second tap: the
 * host learned who lost their seat only after the save. This pure
 * planner answers, from the same label+seat rule the booking
 * remap uses (repointBookings): who keeps their seat, who is
 * released back to picking, what print / catering / door work the
 * change creates. The server preview and the sheet UI both read
 * this one plan, so what the host approves is what applies.
 * A booked guest is never silently moved: kept = same table label
 * + same seat number; anything else is named as released.
 */
import type { TableSpec } from "@/lib/types";

export interface BookedSeatFact {
  guestId: string;
  guestName: string;
  tableLabel: string;
  seatLabel: string;
  meal: string | null;
}

export interface LayoutConsequences {
  kept: BookedSeatFact[];
  released: BookedSeatFact[];
  capacityBefore: number;
  capacityAfter: number;
  tablesAdded: string[];
  tablesRemoved: string[];
  /** Same label, different place/kind/size — guests keep seats, cards move. */
  tablesMoved: string[];
  /** Released guests + kept guests sitting on a moved table. */
  placeCardsToReprint: number;
  /** Meal counts among released guests (catering must re-plan these). */
  cateringReleased: Record<string, number>;
  /** Guests who must pick again before the door list is final. */
  doorReleased: number;
}

const capacity = (layout: TableSpec[]) =>
  layout.reduce((n, t) => n + t.seats, 0);

function tableChanged(a: TableSpec, b: TableSpec): boolean {
  return (
    a.kind !== b.kind || a.x !== b.x || a.y !== b.y ||
    a.seats !== b.seats || a.vip !== b.vip ||
    (a.orient ?? "v") !== (b.orient ?? "v")
  );
}

export function planLayoutConsequences(
  current: TableSpec[],
  next: TableSpec[],
  booked: BookedSeatFact[],
): LayoutConsequences {
  const nextByLabel = new Map(next.map((t) => [t.label, t]));
  const currentByLabel = new Map(current.map((t) => [t.label, t]));
  const kept: BookedSeatFact[] = [];
  const released: BookedSeatFact[] = [];
  for (const b of booked) {
    const table = nextByLabel.get(b.tableLabel);
    const seatNo = Number(b.seatLabel);
    if (table && Number.isInteger(seatNo) && seatNo >= 1 && seatNo <= table.seats) {
      kept.push(b);
    } else {
      released.push(b);
    }
  }
  const tablesMoved = next
    .filter((t) => {
      const before = currentByLabel.get(t.label);
      return before !== undefined && tableChanged(before, t);
    })
    .map((t) => t.label);
  const movedSet = new Set(tablesMoved);
  const cateringReleased: Record<string, number> = {};
  for (const b of released) {
    if (b.meal) cateringReleased[b.meal] = (cateringReleased[b.meal] ?? 0) + 1;
  }
  return {
    kept,
    released,
    capacityBefore: capacity(current),
    capacityAfter: capacity(next),
    tablesAdded: next.filter((t) => !currentByLabel.has(t.label)).map((t) => t.label),
    tablesRemoved: current.filter((t) => !nextByLabel.has(t.label)).map((t) => t.label),
    tablesMoved,
    placeCardsToReprint:
      released.length + kept.filter((b) => movedSet.has(b.tableLabel)).length,
    cateringReleased,
    doorReleased: released.length,
  };
}
