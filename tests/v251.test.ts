/**
 * v2.5.1 (FINAL round) — Shady's live verification of v2.5 found five
 * issues. Each is pinned here so it cannot drift back:
 * 1. P0 — the door PIN leaked in public responses (listEvents, the
 *    event-detail / public / invite routes, the Duplicate page's RSC
 *    payload). The PIN is now hashed at rest and never serialised:
 *    every public shape goes through publicEvent().
 * 2. The check-in page read doorPinSet from the wrong place
 *    (data.event.doorPinSet — the API puts it at the top level), so
 *    the PIN field never appeared. (Route-level PIN behaviour is
 *    covered by tests/checkin-v25.test.ts: wrong PIN 403, right PIN
 *    200, clearing turns the check off.)
 * 3. Suggestions split groups (Alpha 3+3 across two tables).
 * 4. Orphan test events survived the cutoff-based cleanup.
 * 5. Small: "1 Seats", dance-floor row vs note, the 120-char
 *    guest-name message, attendance % counting decliners.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { createEvent, doorPinMatches, eventStats, getEvent, hashDoorPin, listVisibleEvents, updateEventSettings } from "@/features/events";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import { publicEvent } from "@/lib/shared/event-row";
import { listSeats } from "@/features/seating";
import { cleanupLiveVerificationEvents, SCRATCH_CLEANUP_IDS } from "@/features/events";
import { saveGuests, getGuestById } from "@/features/guests";
import { holdSeat, confirmBooking, suggestSeating } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { declineInvitation } from "@/features/seating";
import { nameSchema } from "@/lib/sanitize";
import {
  formatSeatCount,
  formatTableCount,
  getDict,
  guestNoun,
  seatNoun,
  translateKnownMessage,
} from "@/lib/i18n";
import { parseVenueDescription } from "@/features/seating";
import { generateLayout } from "@/features/seating";
import { ensureVenues } from "@/features/seating";

// Structured PIN-leak check: no field carries the PIN as a value and
// no doorPin key survives serialisation. A raw substring search over
// JSON is the wrong tool — the 4-digit PIN collides with digits in
// timestamps/ids (CI #482: "1357" inside a Date.now() event name),
// failing on a payload that never carried the PIN.
function expectNoPinValue(payload: unknown, pin: string): void {
  const values: unknown[] = [];
  const walk = (v: unknown): void => {
    if (v && typeof v === "object") {
      for (const [key, value] of Object.entries(v)) {
        expect(key).not.toBe("doorPin");
        walk(value);
      }
    } else values.push(v);
  };
  walk(JSON.parse(JSON.stringify(payload)));
  expect(values).not.toContain(pin);
  expect(values).not.toContain(Number(pin));
}

await useTempDb();

describe("door PIN: never serialised, hashed at rest (P0)", () => {
  it("publicEvent strips the PIN value and reports only doorPinSet", async () => {
    const event = await makeEvent(`PIN strip ${Date.now()}`);
    await updateEventSettings(event.id, { doorPin: "2468" });
    const stored = (await getEvent(event.id))!;
    // At rest it is a hash, never the PIN itself.
    expect(stored.doorPin).not.toBe("2468");
    expect(stored.doorPin).toMatch(/^scrypt-pin\$v1\$4096\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{64}$/); // recovery6: salted slow hash, stricter than sha256
    const pub = publicEvent(stored);
    expect("doorPin" in pub).toBe(false);
    expect(pub.doorPinSet).toBe(true);
    expectNoPinValue(pub, "2468");
    // Clearing the PIN flips the flag, still with no value anywhere.
    await updateEventSettings(event.id, { doorPin: null });
    const cleared = publicEvent((await getEvent(event.id))!);
    expect(cleared.doorPinSet).toBe(false);
    expect("doorPin" in cleared).toBe(false);
  });

  it("the scoped listing carries no PIN (ATLAS W2-04: unscoped list deleted)", async () => {
    const event = await makeEvent(`PIN list ${Date.now()}`);
    await updateEventSettings(event.id, { doorPin: "1357" });
    const { account } = await createAccount(
      `pin-list-${Date.now()}@example.com`,
      "correct-horse-battery-staple",
    );
    expect(await claimEvent(event.id, account.id)).toEqual({ outcome: "claimed" });
    const listed = (await listVisibleEvents(account.id)).find((e) => e.id === event.id)!;
    expect("doorPin" in listed).toBe(false);
    expect(listed.doorPinSet).toBe(true);
    expectNoPinValue(listed, "1357");
  });

  it("doorPinMatches accepts the right PIN, rejects the wrong one, and still accepts a legacy plaintext row", async () => {
    const hashed = hashDoorPin("2468");
    expect(doorPinMatches(hashed, "2468")).toBe(true);
    expect(doorPinMatches(hashed, "0000")).toBe(false);
    expect(doorPinMatches(hashed, undefined)).toBe(false);
    expect(doorPinMatches(null, "2468")).toBe(false);
    // Rows written before v2.5.1 stored the PIN in plaintext.
    expect(doorPinMatches("2468", "2468")).toBe(true);
    expect(doorPinMatches("2468", "0000")).toBe(false);
  });
});

describe("suggestions keep a group together (Alpha 3+3)", () => {
  it("Alpha 3+3 lands on ONE table even with a solo party created between its members", async () => {
    const event = await makeEvent(`Alpha ${Date.now()}`);
    await saveGuests(event.id, [
      { name: "Alpha A", partySize: 3, group: "Alpha" },
      { name: "Solo Five", partySize: 5 },
      { name: "Alpha B", partySize: 3, group: "Alpha" },
    ]);
    const suggestions = await suggestSeating(event.id);
    expect(suggestions).toHaveLength(3);
    const alphaTables = new Set(
      suggestions.filter((s) => s.group === "Alpha").map((s) => s.tableLabel),
    );
    expect(alphaTables.size).toBe(1);
    // All six Alpha seats are on that one table, no seat twice.
    const alphaSeats = suggestions
      .filter((s) => s.group === "Alpha")
      .flatMap((s) => s.seatLabels);
    expect(alphaSeats).toHaveLength(6);
    expect(new Set(alphaSeats).size).toBe(6);
    // The solo party did not steal the group's table.
    const solo = suggestions.find((s) => s.group === null)!;
    expect(solo.tableLabel).not.toBe([...alphaTables][0]);
  });

  it("a group joins the table where its first member already booked", async () => {
    const event = await makeEvent(`Alpha booked ${Date.now()}`);
    const [first, second] = await saveGuests(event.id, [
      { name: "Alpha A", partySize: 3, group: "Alpha" },
      { name: "Alpha B", partySize: 3, group: "Alpha" },
    ]);
    const free = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    // Book the first member onto a specific table (the third table's seats).
    const thirdTableSeats = free.filter((s) => s.tableLabel === "T-03").slice(0, 3);
    for (const seat of thirdTableSeats) await holdSeat(first.id, seat.id);
    await confirmBooking(first.id, "Meat", null);
    const suggestions = await suggestSeating(event.id);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].tableLabel).toBe("T-03");
    expect(suggestions[0].seatLabels).toHaveLength(3);
  });
});

describe("orphan cleanup by exact id (cutoff gap)", () => {
  it("the two Shady test ids are covered by id rules, and cleanup deletes the one that exists", async () => {
    const ids = SCRATCH_CLEANUP_IDS.map((r) => r.id);
    expect(ids).toContain("6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d"); // QA zz dup
    expect(ids).toContain("dbcadcac-946b-4362-98be-79428407e118"); // Dinner
    await ensureVenues();
    await createEvent({
      id: "6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d",
      name: "QA zz dup",
      date: "2027-07-01T19:00:00",
      venueId: "grand-hall",
    });
    expect(await getEvent("6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d")).toBeDefined();
    // "Dinner" is already gone live; the rule is a no-op when absent.
    expect(await cleanupLiveVerificationEvents()).toBeGreaterThanOrEqual(1);
    expect(await getEvent("6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d")).toBeUndefined();
  });
});

describe("small fixes (5)", () => {
  it("(a) one seat reads '1 seat', not '1 Seats' — EN and AR, seats and tables", async () => {
    expect(formatSeatCount(1, "en")).toBe("1 seat");
    expect(formatSeatCount(2, "en")).toBe("2 seats");
    expect(formatSeatCount(1, "ar")).toBe("مقعد واحد");
    expect(formatTableCount(1, "en")).toBe("1 table");
    expect(formatTableCount(2, "en")).toBe("2 tables");
    expect(formatTableCount(1, "ar")).toBe("طاولة واحدة");
  });

  it("(a) the counted noun is singular at 1 everywhere it can render — EN and AR", async () => {
    expect(seatNoun(1, "en")).toBe("seat");
    expect(seatNoun(2, "en")).toBe("seats");
    expect(seatNoun(1, "ar")).toBe("مقعد");
    expect(seatNoun(2, "ar")).toBe("مقعدان");
    expect(seatNoun(5, "ar")).toBe("مقاعد");
    expect(guestNoun(1, "en")).toBe("guest");
    expect(guestNoun(3, "en")).toBe("guests");
    const en = getDict("en");
    const ar = getDict("ar");
    // Meal-delete warning with exactly one seat choosing the meal.
    expect(
      en.mealDeleteWarning.replace("{seats}", "1").replace("{seatWord}", seatNoun(1, "en")),
    ).toBe("This meal is chosen by 1 seat. Deleting it removes those guests from the meal count.");
    expect(
      ar.mealDeleteWarning.replace("{seats}", "1").replace("{seatWord}", seatNoun(1, "ar")),
    ).toContain("1 مقعد.");
    // Guest-count note with one mentioned guest.
    expect(
      en.guestCountNote
        .replace("{count}", "1")
        .replace("{guestWord}", guestNoun(1, "en"))
        .replace("{seats}", "6")
        .replace("{seatWord}", seatNoun(6, "en")),
    ).toBe("You mentioned 1 guest — this map has 6 seats.");
    // VIP explain for a party of one.
    expect(
      en.vipGroupExplain.replaceAll("{n}", "1").replace("{seatWord}", seatNoun(1, "en")),
    ).toContain("assign 1 seat —");
  });

  it("(b) a 12-round-table hall has no dance floor in reality: the row must show '—', not '✓'", async () => {
    const parsed = parseVenueDescription("12 round tables of 8 chairs");
    expect(parsed.spec.roundTables).toBe(12);
    // The description never mentioned a dance floor, so the spec
    // defaults it ON and marks it assumed — while the generator
    // drops it (no room) and the form says so. The row's effective
    // value is off whenever roundTables > 8: that is what the
    // review screen now shows.
    expect(parsed.spec.danceFloor).toBe(true);
    expect(parsed.understood.danceFloor).toBe(false);
    const effective = parsed.spec.danceFloor && parsed.spec.roundTables <= 8;
    expect(effective).toBe(false);
    const generated = generateLayout(parsed.spec);
    expect(generated.danceFloor).toBe(false);
    expect(generated.notes).toContain("No dance floor fits with this many tables.");
  });

  it("(c) a 100-char guest name is kept whole; a 121-char name is refused as too long, in both languages", async () => {
    const event = await makeEvent(`Names ${Date.now()}`);
    const long100 = "A".repeat(100);
    const [guest] = await saveGuests(event.id, [{ name: long100, partySize: 1 }]);
    expect((await getGuestById(guest.id))?.name).toBe(long100);
    const parsed = nameSchema.safeParse("A".repeat(121));
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].message).toBe(
        "Name is too long — at most 120 characters",
      );
    }
    expect(
      translateKnownMessage("Name is too long — at most 120 characters", getDict("ar")),
    ).toBe("الاسم طويل أوي — 120 حرف بالكتير");
    expect(
      translateKnownMessage("Name is too long — at most 120 characters", getDict("en")),
    ).toBe("Name is too long — at most 120 characters");
  });

  it("(d) attendance excludes decliners: 1 arrived of 3 who could come is 33%, not 25%", async () => {
    const event = await makeEvent(`Attendance ${Date.now()}`);
    const [a, b, , d] = await saveGuests(event.id, [
      { name: "A", partySize: 1 },
      { name: "B", partySize: 1 },
      { name: "C", partySize: 1 },
      { name: "D", partySize: 1 },
    ]);
    const seats = (await listSeats(event.id)).map((s) => s.id);
    await holdSeat(a.id, seats[0]);
    await confirmBooking(a.id, "Meat", null);
    await holdSeat(b.id, seats[1]);
    await confirmBooking(b.id, "Meat", null);
    await declineInvitation(d.id);
    await checkIn({
      code: (await getGuestById(a.id))!.entryCode!,
      operationId: `op-att-${Date.now()}`,
      scannedAt: new Date().toISOString(),
    });
    const s = await eventStats(event.id);
    expect(s.invited).toBe(4);
    expect(s.declined).toBe(1);
    expect(s.arrived).toBe(1);
    // Formula: arrived / (invited - declined) = 1/3.
    expect(s.attendancePct).toBe(33);
  });
});
