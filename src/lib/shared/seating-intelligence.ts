/**
 * Seating intelligence — deterministic conflict detection over a
 * seating snapshot (agentic phase, seating slice).
 *
 * Pure and client-safe: no database, no model, no clock, no random.
 * The same snapshot always yields the same analysis, in the same
 * order, so an organizer (or an agent acting for them) can explain
 * every finding from the numbers in it. It only *reads* a snapshot:
 * it never moves a guest, books a seat, or sends anything — every
 * suggestion is marked as needing a human action, and applying one
 * stays with the existing seating paths (assign / swap / bulk),
 * whose keep-apart, wrong-hall and capacity rules remain final.
 *
 * Minimisation by construction: the input carries guest ids, party
 * sizes, statuses, group labels and hall sections only — no names,
 * phones, entry codes or tokens can leak through a shape that has
 * nowhere to put them. Group labels are host-typed data the host
 * already sees; the agent tool replaces them with opaque
 * "Group N" keys before analysis (see agent-tools.ts).
 *
 * Semantics, stated once:
 * - Only CONFIRMED / ARRIVED guests *need* seats. INVITED and
 *   PENDING_APPROVAL guests are counted in the summary but never
 *   raise unassigned/shortfall findings — they have not said yes.
 * - A seat is taken when BOOKED; HELD is neither free nor taken
 *   (a hold may still lapse), so holds never create or hide a
 *   shortfall. Rule breaches judge booked seats only, matching
 *   evaluateSeatingRules.
 * - Separated halls: capacity is judged per hall. Free seats in
 *   the women's hall never cover unassigned men (WRONG_HALL), and
 *   an unassigned guest/table is named, never folded into a hall.
 * - A group split across tables is only flagged when the group's
 *   seated party could have fitted at one existing table — a group
 *   larger than every table is split by necessity, not by mistake.
 */

export type SeatingSectionId = "men" | "women";
export type SeatingBucketId = SeatingSectionId | "unassigned" | "all";
export type SeatingSeverity = "hard" | "soft" | "info";

export interface SeatingGuestFact {
  id: string;
  partySize: number;
  status: string;
  group?: string | null;
  sectionId?: string | null;
}

export interface SeatingSeatFact {
  id: string;
  status: string;
  bookedByGuestId?: string | null;
}

export interface SeatingTableFact {
  id: string;
  label: string;
  sectionId?: string | null;
  seats: SeatingSeatFact[];
}

export interface SeatingPairFact {
  guestAId: string;
  guestBId: string | null;
}

export interface SeatingRuleFact extends SeatingPairFact {
  kind: string;
}

export interface SeatingSnapshot {
  /** True when the event runs separated men/women halls. */
  separatedHalls: boolean;
  guests: SeatingGuestFact[];
  tables: SeatingTableFact[];
  /** Keep-apart pairs (the enforcement source of truth). */
  keepApart: SeatingPairFact[];
  /** Graded seating rules (must_together / prefer_near / …). */
  rules: SeatingRuleFact[];
}

export type SeatingConflictKind =
  | "keep_apart_violation"
  | "must_together_split"
  | "prefer_near_far"
  | "vip_far_from_stage"
  | "wrong_hall_seat"
  | "capacity_shortfall"
  | "partial_party_seated"
  | "party_split_across_tables"
  | "group_fragmentation"
  | "unassigned_guests"
  | "section_unassigned"
  | "declined_still_seated"
  | "extra_seats_booked"
  | "isolated_single_seat"
  | "empty_table_available";

export interface SeatingConflict {
  kind: SeatingConflictKind;
  severity: SeatingSeverity;
  /** Plain-words explanation from counts and table labels only. */
  message: string;
  sectionId: SeatingBucketId | null;
  tableLabels: string[];
  guestIds: string[];
  /** The numbers behind the message, for an explainable UI/agent. */
  counts: Record<string, number>;
}

export interface SeatingSuggestion {
  /** Stable action code a UI can map to its own copy/flow. */
  action:
    | "move_one_guest_apart"
    | "seat_pair_together"
    | "move_guest_nearer"
    | "move_vip_forward"
    | "move_guest_to_own_hall"
    | "add_seats_or_trim_list"
    | "complete_party_seating"
    | "reunite_party"
    | "consolidate_group"
    | "assign_unassigned_guests"
    | "assign_hall_section"
    | "release_declined_seats"
    | "release_extra_seats"
    | "fill_or_free_single_seat"
    | "use_empty_table";
  /** The conflict kind this suggestion answers. */
  forKind: SeatingConflictKind;
  message: string;
  tableLabels: string[];
  guestIds: string[];
  /** Always true: nothing here applies itself. */
  requiresHumanAction: true;
  /** Always false, stated so no caller can mistake it. */
  autoApply: false;
}

export interface SeatingBucket {
  sectionId: SeatingBucketId;
  tables: number;
  seats: number;
  freeSeats: number;
  heldSeats: number;
  bookedSeats: number;
  /** Confirmed/arrived guests in this bucket. */
  guestsNeedingSeats: number;
  /** Of those, guests with no booked seat at all. */
  unassignedGuests: number;
  /** Party seats still missing for guests needing seats. */
  missingSeats: number;
  /** Missing seats beyond this bucket's free seats (never < 0). */
  shortfallSeats: number;
}

export interface SeatingAnalysis {
  separatedHalls: boolean;
  hasSeating: boolean;
  summary: {
    tables: number;
    seats: number;
    freeSeats: number;
    heldSeats: number;
    bookedSeats: number;
    guests: number;
    guestsNeedingSeats: number;
    unassignedGuests: number;
    missingSeats: number;
    shortfallSeats: number;
    hardConflicts: number;
    softConflicts: number;
    infoConflicts: number;
  };
  buckets: SeatingBucket[];
  conflicts: SeatingConflict[];
  suggestions: SeatingSuggestion[];
}

const NEEDS_SEAT = new Set(["CONFIRMED", "ARRIVED"]);
const SEVERITY_RANK: Record<SeatingSeverity, number> = {
  hard: 0, soft: 1, info: 2,
};

function bucketOf(
  separated: boolean, sectionId: string | null | undefined,
): SeatingBucketId {
  if (!separated) return "all";
  return sectionId === "men" || sectionId === "women"
    ? sectionId : "unassigned";
}

function partySizeOf(guest: SeatingGuestFact): number {
  return Math.max(1, Math.floor(guest.partySize) || 1);
}

interface TableFacts {
  table: SeatingTableFact;
  bucket: SeatingBucketId;
  free: number;
  held: number;
  booked: number;
  /** guestId -> booked seats at this table. */
  bookedBy: Map<string, number>;
}

export function analyzeSeating(snapshot: SeatingSnapshot): SeatingAnalysis {
  const separated = snapshot.separatedHalls;
  const guestsById = new Map(snapshot.guests.map((g) => [g.id, g]));
  // Reading order is label order, whatever order the caller used —
  // determinism must not depend on a query's ORDER BY surviving.
  const tables = [...snapshot.tables].sort((a, b) =>
    a.label.localeCompare(b.label) || a.id.localeCompare(b.id));

  const tableFacts: TableFacts[] = tables.map((table) => {
    const bookedBy = new Map<string, number>();
    let free = 0; let held = 0; let booked = 0;
    for (const seat of table.seats) {
      if (seat.status === "FREE") free += 1;
      else if (seat.status === "HELD") held += 1;
      else if (seat.status === "BOOKED") {
        booked += 1;
        if (seat.bookedByGuestId) {
          bookedBy.set(seat.bookedByGuestId,
            (bookedBy.get(seat.bookedByGuestId) ?? 0) + 1);
        }
      }
    }
    return {
      table, bucket: bucketOf(separated, table.sectionId),
      free, held, booked, bookedBy,
    };
  });

  // Where each guest sits: booked seats per table label, in order.
  const guestTables = new Map<string, { label: string; seats: number }[]>();
  const guestBooked = new Map<string, number>();
  for (const tf of tableFacts) {
    for (const [guestId, seats] of tf.bookedBy) {
      guestBooked.set(guestId, (guestBooked.get(guestId) ?? 0) + seats);
      const list = guestTables.get(guestId) ?? [];
      list.push({ label: tf.table.label, seats });
      guestTables.set(guestId, list);
    }
  }
  const tableOf = (guestId: string) => guestTables.get(guestId)?.[0]?.label;

  const bucketIds: SeatingBucketId[] = separated
    ? ["men", "women", "unassigned"] : ["all"];
  const buckets: SeatingBucket[] = bucketIds.map((sectionId) => {
    const mine = tableFacts.filter((t) => t.bucket === sectionId);
    const needing = snapshot.guests.filter((g) =>
      NEEDS_SEAT.has(g.status)
      && bucketOf(separated, g.sectionId) === sectionId);
    const missing = needing.reduce((sum, g) => sum
      + Math.max(0, partySizeOf(g) - (guestBooked.get(g.id) ?? 0)), 0);
    const free = mine.reduce((s, t) => s + t.free, 0);
    return {
      sectionId,
      tables: mine.length,
      seats: mine.reduce((s, t) => s + t.table.seats.length, 0),
      freeSeats: free,
      heldSeats: mine.reduce((s, t) => s + t.held, 0),
      bookedSeats: mine.reduce((s, t) => s + t.booked, 0),
      guestsNeedingSeats: needing.length,
      unassignedGuests: needing.filter(
        (g) => (guestBooked.get(g.id) ?? 0) === 0).length,
      missingSeats: missing,
      shortfallSeats: Math.max(0, missing - free),
    };
  });

  const conflicts: SeatingConflict[] = [];
  const add = (c: SeatingConflict) => conflicts.push(c);
  const pairKey = (a: string, b: string) => [a, b].sort().join("|");

  // Keep-apart + must_apart are one fact (the rule writes the pair);
  // dedupe so a breach is reported once, not twice.
  const apartPairs = new Map<string, [string, string]>();
  for (const p of snapshot.keepApart) {
    if (p.guestBId && p.guestAId !== p.guestBId) {
      apartPairs.set(pairKey(p.guestAId, p.guestBId),
        [p.guestAId, p.guestBId].sort() as [string, string]);
    }
  }
  for (const r of snapshot.rules) {
    if (r.kind === "must_apart" && r.guestBId && r.guestAId !== r.guestBId) {
      apartPairs.set(pairKey(r.guestAId, r.guestBId),
        [r.guestAId, r.guestBId].sort() as [string, string]);
    }
  }
  for (const [a, b] of [...apartPairs.values()].sort()) {
    const shared = (guestTables.get(a) ?? []).map((t) => t.label)
      .filter((label) =>
        (guestTables.get(b) ?? []).some((t) => t.label === label));
    for (const label of shared) {
      add({
        kind: "keep_apart_violation", severity: "hard",
        message: `Two guests who must not share a table both sit at ${label}.`,
        sectionId: null, tableLabels: [label], guestIds: [a, b],
        counts: { guests: 2 },
      });
    }
  }

  const orderInBucket = new Map<string, number>();
  for (const id of bucketIds) {
    tableFacts.filter((t) => t.bucket === id)
      .forEach((t, i) => orderInBucket.set(t.table.label, i));
  }
  const seenRulePair = new Set<string>();
  for (const rule of snapshot.rules) {
    if (rule.kind === "vip_near_stage") {
      const label = tableOf(rule.guestAId);
      if (!label) continue;
      const order = orderInBucket.get(label) ?? 0;
      if (order >= 2) {
        add({
          kind: "vip_far_from_stage", severity: "soft",
          message: `A VIP guest who should sit near the stage is at ${label}, table ${order + 1} in reading order.`,
          sectionId: null, tableLabels: [label],
          guestIds: [rule.guestAId], counts: { tableOrder: order + 1 },
        });
      }
      continue;
    }
    if (!rule.guestBId || rule.kind === "must_apart") continue;
    const key = `${rule.kind}|${pairKey(rule.guestAId, rule.guestBId)}`;
    if (seenRulePair.has(key)) continue;
    seenRulePair.add(key);
    const labelA = tableOf(rule.guestAId);
    const labelB = tableOf(rule.guestBId);
    if (!labelA || !labelB) continue; // unseated: nothing to judge yet
    const guestIds = [rule.guestAId, rule.guestBId].sort();
    if (rule.kind === "must_together" && labelA !== labelB) {
      add({
        kind: "must_together_split", severity: "hard",
        message: `Two guests who must sit together are at ${labelA} and ${labelB}.`,
        sectionId: null, tableLabels: [labelA, labelB].sort(), guestIds,
        counts: { tables: 2 },
      });
    }
    if (rule.kind === "prefer_near" && labelA !== labelB) {
      const distance = Math.abs(
        (orderInBucket.get(labelA) ?? 0) - (orderInBucket.get(labelB) ?? 0));
      if (distance > 1) {
        add({
          kind: "prefer_near_far", severity: "soft",
          message: `Two guests who would rather sit near each other are ${distance} tables apart (${labelA} and ${labelB}).`,
          sectionId: null, tableLabels: [labelA, labelB].sort(), guestIds,
          counts: { tablesApart: distance },
        });
      }
    }
  }

  // Wrong hall / unassigned section (separated halls only).
  if (separated) {
    for (const tf of tableFacts) {
      for (const guestId of [...tf.bookedBy.keys()].sort()) {
        const guest = guestsById.get(guestId);
        if (!guest) continue;
        const guestBucket = bucketOf(true, guest.sectionId);
        if (guestBucket !== tf.bucket) {
          add({
            kind: "wrong_hall_seat", severity: "hard",
            message: guestBucket === "unassigned" || tf.bucket === "unassigned"
              ? `A guest is seated at ${tf.table.label} before their hall is assigned.`
              : `A guest from the ${guestBucket} hall is seated at ${tf.table.label} in the ${tf.bucket} hall.`,
            sectionId: tf.bucket, tableLabels: [tf.table.label],
            guestIds: [guestId], counts: { seats: tf.bookedBy.get(guestId) ?? 0 },
          });
        }
      }
    }
    const unassignedGuests = snapshot.guests.filter((g) =>
      bucketOf(true, g.sectionId) === "unassigned" && g.status !== "DECLINED");
    const unassignedTables = tableFacts.filter((t) => t.bucket === "unassigned");
    if (unassignedGuests.length > 0 || unassignedTables.length > 0) {
      add({
        kind: "section_unassigned", severity: "soft",
        message: `${unassignedGuests.length} guest(s) and ${unassignedTables.length} table(s) have no hall assigned yet.`,
        sectionId: "unassigned",
        tableLabels: unassignedTables.map((t) => t.table.label),
        guestIds: unassignedGuests.map((g) => g.id).sort(),
        counts: {
          guests: unassignedGuests.length,
          tables: unassignedTables.length,
        },
      });
    }
  }

  // Capacity, per bucket. A shortfall supersedes the plain
  // unassigned note for that bucket: "no seats" is the real story.
  for (const bucket of buckets) {
    const where = separated && bucket.sectionId !== "unassigned"
      ? ` in the ${bucket.sectionId} hall` : "";
    if (bucket.shortfallSeats > 0) {
      add({
        kind: "capacity_shortfall", severity: "hard",
        message: `Confirmed guests still need ${bucket.missingSeats} seat(s)${where} but only ${bucket.freeSeats} are free — short by ${bucket.shortfallSeats}.`,
        sectionId: bucket.sectionId, tableLabels: [], guestIds: [],
        counts: {
          missingSeats: bucket.missingSeats,
          freeSeats: bucket.freeSeats,
          shortfallSeats: bucket.shortfallSeats,
          unassignedGuests: bucket.unassignedGuests,
        },
      });
    } else if (bucket.unassignedGuests > 0 && tables.length > 0) {
      const ids = snapshot.guests.filter((g) =>
        NEEDS_SEAT.has(g.status)
        && bucketOf(separated, g.sectionId) === bucket.sectionId
        && (guestBooked.get(g.id) ?? 0) === 0).map((g) => g.id).sort();
      add({
        kind: "unassigned_guests", severity: "soft",
        message: `${bucket.unassignedGuests} confirmed guest(s)${where} have no seat yet, and ${bucket.freeSeats} seat(s) are free.`,
        sectionId: bucket.sectionId, tableLabels: [], guestIds: ids,
        counts: {
          unassignedGuests: bucket.unassignedGuests,
          missingSeats: bucket.missingSeats,
          freeSeats: bucket.freeSeats,
        },
      });
    }
  }

  // Per-guest party facts.
  for (const guest of [...snapshot.guests].sort((a, b) => a.id.localeCompare(b.id))) {
    const booked = guestBooked.get(guest.id) ?? 0;
    const labels = (guestTables.get(guest.id) ?? []).map((t) => t.label);
    if (booked === 0) continue;
    if (guest.status === "DECLINED") {
      add({
        kind: "declined_still_seated", severity: "soft",
        message: `A guest who declined still holds ${booked} seat(s) at ${labels.join(", ")}.`,
        sectionId: null, tableLabels: labels, guestIds: [guest.id],
        counts: { seats: booked },
      });
      continue;
    }
    if (NEEDS_SEAT.has(guest.status) && booked < partySizeOf(guest)) {
      add({
        kind: "partial_party_seated", severity: "hard",
        message: `A party of ${partySizeOf(guest)} has only ${booked} seat(s) booked at ${labels.join(", ")}.`,
        sectionId: null, tableLabels: labels, guestIds: [guest.id],
        counts: { partySize: partySizeOf(guest), bookedSeats: booked },
      });
    }
    if (booked > partySizeOf(guest)) {
      add({
        kind: "extra_seats_booked", severity: "soft",
        message: `A party of ${partySizeOf(guest)} holds ${booked} booked seat(s) at ${labels.join(", ")}.`,
        sectionId: null, tableLabels: labels, guestIds: [guest.id],
        counts: { partySize: partySizeOf(guest), bookedSeats: booked },
      });
    }
    if (labels.length > 1) {
      add({
        kind: "party_split_across_tables", severity: "soft",
        message: `One party is split across ${labels.length} tables (${labels.join(", ")}).`,
        sectionId: null, tableLabels: labels, guestIds: [guest.id],
        counts: { tables: labels.length, bookedSeats: booked },
      });
    }
  }

  // Group fragmentation (only when one table could have held them).
  const largestTable = tableFacts.reduce(
    (max, t) => Math.max(max, t.table.seats.length), 0);
  const groups = new Map<string, SeatingGuestFact[]>();
  for (const guest of snapshot.guests) {
    const name = guest.group?.trim();
    if (!name || guest.status === "DECLINED") continue;
    if ((guestBooked.get(guest.id) ?? 0) === 0) continue;
    groups.set(name, [...(groups.get(name) ?? []), guest]);
  }
  for (const [name, members] of [...groups.entries()].sort()) {
    const labels = [...new Set(members.flatMap((g) =>
      (guestTables.get(g.id) ?? []).map((t) => t.label)))].sort();
    const seatedSeats = members.reduce(
      (s, g) => s + (guestBooked.get(g.id) ?? 0), 0);
    if (members.length < 2 || labels.length < 2) continue;
    if (seatedSeats > largestTable) continue; // split by necessity
    add({
      kind: "group_fragmentation", severity: "soft",
      message: `Group "${name}" (${members.length} guests, ${seatedSeats} seats) is split across ${labels.length} tables (${labels.join(", ")}), though one table could hold them.`,
      sectionId: null, tableLabels: labels,
      guestIds: members.map((g) => g.id).sort(),
      counts: { guests: members.length, seats: seatedSeats, tables: labels.length },
    });
  }

  // Table shape: stranded singles and empty tables.
  const missingIn = new Map(buckets.map((b) => [b.sectionId, b.missingSeats]));
  for (const tf of tableFacts) {
    if (tf.free === 1 && tf.booked >= 2) {
      add({
        kind: "isolated_single_seat", severity: "info",
        message: `${tf.table.label} has exactly one free seat left among ${tf.booked} booked — hard for a party to use.`,
        sectionId: tf.bucket, tableLabels: [tf.table.label], guestIds: [],
        counts: { freeSeats: 1, bookedSeats: tf.booked },
      });
    }
    if ((missingIn.get(tf.bucket) ?? 0) > 0 && tf.booked === 0 && tf.held === 0 && tf.free > 0) {
      add({
        kind: "empty_table_available", severity: "info",
        message: `${tf.table.label} is completely empty (${tf.free} free seats) while confirmed guests still need seats.`,
        sectionId: tf.bucket, tableLabels: [tf.table.label], guestIds: [],
        counts: { freeSeats: tf.free },
      });
    }
  }

  conflicts.sort((a, b) =>
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    || a.kind.localeCompare(b.kind)
    || a.message.localeCompare(b.message));

  const ACTION: Record<SeatingConflictKind, SeatingSuggestion["action"]> = {
    keep_apart_violation: "move_one_guest_apart",
    must_together_split: "seat_pair_together",
    prefer_near_far: "move_guest_nearer",
    vip_far_from_stage: "move_vip_forward",
    wrong_hall_seat: "move_guest_to_own_hall",
    capacity_shortfall: "add_seats_or_trim_list",
    partial_party_seated: "complete_party_seating",
    party_split_across_tables: "reunite_party",
    group_fragmentation: "consolidate_group",
    unassigned_guests: "assign_unassigned_guests",
    section_unassigned: "assign_hall_section",
    declined_still_seated: "release_declined_seats",
    extra_seats_booked: "release_extra_seats",
    isolated_single_seat: "fill_or_free_single_seat",
    empty_table_available: "use_empty_table",
  };
  const suggestions: SeatingSuggestion[] = conflicts.map((c) => ({
    action: ACTION[c.kind],
    forKind: c.kind,
    message: c.message,
    tableLabels: c.tableLabels,
    guestIds: c.guestIds,
    requiresHumanAction: true,
    autoApply: false,
  }));

  const sum = (pick: (b: SeatingBucket) => number) =>
    buckets.reduce((s, b) => s + pick(b), 0);
  return {
    separatedHalls: separated,
    hasSeating: tables.length > 0,
    summary: {
      tables: tables.length,
      seats: sum((b) => b.seats),
      freeSeats: sum((b) => b.freeSeats),
      heldSeats: sum((b) => b.heldSeats),
      bookedSeats: sum((b) => b.bookedSeats),
      guests: snapshot.guests.length,
      guestsNeedingSeats: sum((b) => b.guestsNeedingSeats),
      unassignedGuests: sum((b) => b.unassignedGuests),
      missingSeats: sum((b) => b.missingSeats),
      shortfallSeats: sum((b) => b.shortfallSeats),
      hardConflicts: conflicts.filter((c) => c.severity === "hard").length,
      softConflicts: conflicts.filter((c) => c.severity === "soft").length,
      infoConflicts: conflicts.filter((c) => c.severity === "info").length,
    },
    buckets,
    conflicts,
    suggestions,
  };
}
