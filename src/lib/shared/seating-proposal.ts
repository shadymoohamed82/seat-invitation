/**
 * Seating proposal — deterministic placement for unassigned
 * confirmed parties, as inert data a human may apply through the
 * existing seating paths (assign / swap / bulk), whose keep-apart,
 * wrong-hall and capacity rules remain final. It never moves a
 * seated guest, never books a seat, never sends anything.
 *
 * Same minimised snapshot as seating-intelligence (ids, party
 * sizes, statuses, opaque group keys, sections — no names,
 * phones or codes can ride through a shape with nowhere to put
 * them). The proposal proves itself: the simulated snapshot with
 * the proposed seats filled is re-analysed, and the hard-conflict
 * count after must not exceed the count before.
 *
 * Placement rules, stated once:
 * - Only CONFIRMED / ARRIVED parties with no booked seat at all
 *   are placed; partially seated parties are left to the human
 *   (completing them is a judgement, not arithmetic).
 * - A party is never split across tables, never placed in the
 *   wrong hall section, and never seated with a keep-apart party
 *   (already seated or proposed earlier in this run).
 * - Order: larger parties first, same opaque group together, so
 *   groups land whole where a table can hold them; table choice
 *   is best-fit (smallest sufficient free count), preferring a
 *   table already holding the same group, then label order.
 * - What cannot be placed is named with its reason — never
 *   silently dropped, never force-fitted.
 */
import {
  analyzeSeating, type SeatingSnapshot,
} from "./seating-intelligence";

export interface SeatingAssignmentProposal {
  guestId: string;
  tableId: string;
  tableLabel: string;
  seats: number;
}

export interface SeatingUnplaced {
  guestId: string;
  seats: number;
  reason:
    | "no-table-fits-party" | "no-free-seats-in-section"
    | "keep-apart-blocks" | "section-unassigned";
}

export interface SeatingProposal {
  assignments: SeatingAssignmentProposal[];
  unplaced: SeatingUnplaced[];
  counts: {
    partiesPlaced: number;
    seatsPlaced: number;
    partiesUnplaced: number;
    hardConflictsBefore: number;
    hardConflictsAfter: number;
  };
  requiresHumanAction: true;
  autoApply: false;
  applyVia: "organizer-seating-assign";
}

const NEEDS_SEAT = new Set(["CONFIRMED", "ARRIVED"]);

export function proposeSeating(
  snapshot: SeatingSnapshot,
): SeatingProposal {
  const before = analyzeSeating(snapshot);
  const bookedByGuest = new Map<string, number>();
  interface TableState {
    id: string; label: string; sectionId: string | null;
    freeSeatIds: string[]; occupants: Set<string>;
    groups: Set<string>;
  }
  const groupOf = new Map(
    snapshot.guests.map((g) => [g.id, g.group ?? null]),
  );
  const tables: TableState[] = snapshot.tables.map((t) => {
    const occupants = new Set<string>();
    const groups = new Set<string>();
    for (const seat of t.seats) {
      if (seat.status === "BOOKED" && seat.bookedByGuestId) {
        occupants.add(seat.bookedByGuestId);
        bookedByGuest.set(
          seat.bookedByGuestId,
          (bookedByGuest.get(seat.bookedByGuestId) ?? 0) + 1,
        );
        const group = groupOf.get(seat.bookedByGuestId);
        if (group) groups.add(group);
      }
    }
    return {
      id: t.id, label: t.label, sectionId: t.sectionId ?? null,
      freeSeatIds: t.seats
        .filter((s) => s.status === "FREE").map((s) => s.id),
      occupants, groups,
    };
  }).sort((a, b) => a.label.localeCompare(b.label));

  const keepApart = new Map<string, Set<string>>();
  for (const pair of snapshot.keepApart) {
    if (!pair.guestBId) continue;
    for (const [a, b] of [
      [pair.guestAId, pair.guestBId], [pair.guestBId, pair.guestAId],
    ]) {
      if (!keepApart.has(a)) keepApart.set(a, new Set());
      keepApart.get(a)!.add(b);
    }
  }

  const candidates = snapshot.guests
    .filter((g) => NEEDS_SEAT.has(g.status)
      && (bookedByGuest.get(g.id) ?? 0) === 0)
    .map((g) => ({
      id: g.id, seats: Math.max(1, Math.floor(g.partySize) || 1),
      sectionId: g.sectionId ?? null, group: g.group ?? null,
    }))
    .sort((a, b) =>
      (a.group ?? "").localeCompare(b.group ?? "")
      || b.seats - a.seats || a.id.localeCompare(b.id));

  const assignments: SeatingAssignmentProposal[] = [];
  const unplaced: SeatingUnplaced[] = [];
  const simulatedSeats = new Map<string, string>(); // seatId -> guestId

  for (const party of candidates) {
    if (snapshot.separatedHalls
      && party.sectionId !== "men" && party.sectionId !== "women") {
      unplaced.push({ guestId: party.id, seats: party.seats,
        reason: "section-unassigned" });
      continue;
    }
    const inSection = tables.filter((t) => !snapshot.separatedHalls
      || t.sectionId === party.sectionId);
    const fits = inSection.filter(
      (t) => t.freeSeatIds.length >= party.seats);
    if (fits.length === 0) {
      unplaced.push({ guestId: party.id, seats: party.seats,
        reason: inSection.some((t) => t.freeSeatIds.length > 0)
          ? "no-table-fits-party" : "no-free-seats-in-section" });
      continue;
    }
    const apart = keepApart.get(party.id) ?? new Set<string>();
    const allowed = fits.filter(
      (t) => ![...t.occupants].some((o) => apart.has(o)));
    if (allowed.length === 0) {
      unplaced.push({ guestId: party.id, seats: party.seats,
        reason: "keep-apart-blocks" });
      continue;
    }
    allowed.sort((a, b) => {
      const groupScore = (t: TableState) =>
        party.group && t.groups.has(party.group) ? 0 : 1;
      return groupScore(a) - groupScore(b)
        || a.freeSeatIds.length - b.freeSeatIds.length
        || a.label.localeCompare(b.label);
    });
    const table = allowed[0];
    const taken = table.freeSeatIds.splice(0, party.seats);
    for (const seatId of taken) simulatedSeats.set(seatId, party.id);
    table.occupants.add(party.id);
    if (party.group) table.groups.add(party.group);
    assignments.push({
      guestId: party.id, tableId: table.id,
      tableLabel: table.label, seats: party.seats,
    });
  }

  const after = analyzeSeating({
    ...snapshot,
    tables: snapshot.tables.map((t) => ({
      ...t,
      seats: t.seats.map((seat) => simulatedSeats.has(seat.id)
        ? { ...seat, status: "BOOKED",
            bookedByGuestId: simulatedSeats.get(seat.id)! }
        : seat),
    })),
  });

  return {
    assignments, unplaced,
    counts: {
      partiesPlaced: assignments.length,
      seatsPlaced: assignments.reduce((s, a) => s + a.seats, 0),
      partiesUnplaced: unplaced.length,
      hardConflictsBefore: before.summary.hardConflicts,
      hardConflictsAfter: after.summary.hardConflicts,
    },
    requiresHumanAction: true,
    autoApply: false,
    applyVia: "organizer-seating-assign",
  };
}
