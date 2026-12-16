/**
 * E11 polish — bulk hall assignment, walk-in hall choice at the
 * door, and the per-hall twin view. Privacy holds throughout: a
 * guest/walk-in belongs to exactly one hall, the other hall's
 * details and tables never reach them, and a foreign id refuses a
 * whole bulk batch without leaking.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { createEvent, updateEventSettings, assignGuestsSection, assignTableSection } from "@/features/events";
import { loadInvitePayload, saveGuests } from "@/features/guests";
import { recordWalkIn } from "@/features/door-rush";
import { holdSeat, listSeats, listTables } from "@/features/seating";
import { newOperationId } from "@/lib/tokens";
import { tablesForHallView, validateHallSections } from "@/lib/shared/hall-sections";
import { sectionAssignBodySchema } from "@/lib/shared/api-schemas/events";
import { checkinWalkinBodySchema } from "@/lib/shared/api-schemas/checkin";

await useTempDb();

const SECTIONS = [
  { id: "men", labelEn: "Men's hall", labelAr: "قاعة الرجال", startsAt: "2027-03-12T20:00:00", gateEn: "East gate", gateAr: "البوابة الشرقية", noteEn: "", noteAr: "" },
  { id: "women", labelEn: "Women's hall", labelAr: "قاعة النساء", startsAt: "2027-03-12T21:30:00", gateEn: "West gate", gateAr: "البوابة الغربية", noteEn: "Please, no photography inside the hall.", noteAr: "حرصاً على خصوصية الجميع، نرجو عدم التصوير داخل القاعة." },
] as const;

async function twoHallEvent(name: string) {
  const ev = await makeEvent(name);
  await updateEventSettings(ev.id, { hallSections: validateHallSections(SECTIONS) });
  return ev;
}

describe("bulk assign guests to a hall", () => {
  it("moves many at once, dedupes, and scopes each invite to its hall only", async () => {
    const ev = await twoHallEvent(`Bulk ${Date.now()}`);
    const tables = await listTables(ev.id);
    await assignTableSection(ev.id, tables[0].id, "men");
    await assignTableSection(ev.id, tables[1].id, "women");
    const guests = await saveGuests(ev.id, [
      { name: "Amina", partySize: 1 }, { name: "Layla", partySize: 2 }, { name: "Omar", partySize: 1 },
    ]);
    const r = await assignGuestsSection(ev.id, [guests[0].id, guests[1].id, guests[0].id], "women");
    expect(r.assigned).toBe(2);
    await assignGuestsSection(ev.id, [guests[2].id], "men");
    const res = await loadInvitePayload(guests[0].token!);
    if (res.kind !== "ok") throw new Error(res.kind);
    expect(res.payload.event.hallSections?.map((s) => s.id)).toEqual(["women"]);
    expect(JSON.stringify(res.payload)).not.toContain("East gate");
    expect(res.payload.tables.map((t) => t.id)).toEqual([tables[1].id]);
  });

  it("a foreign guest id refuses the whole batch — nothing half-moved", async () => {
    const ev = await twoHallEvent(`Bulk foreign ${Date.now()}`);
    const other = await twoHallEvent(`Bulk other ${Date.now()}`);
    const [mine] = await saveGuests(ev.id, [{ name: "Mine", partySize: 1 }]);
    const [foreign] = await saveGuests(other.id, [{ name: "Foreign", partySize: 1 }]);
    await expect(assignGuestsSection(ev.id, [mine.id, foreign.id], "men"))
      .rejects.toThrow(/not found/i);
    const res = await loadInvitePayload(mine.token!);
    if (res.kind !== "ok") throw new Error(res.kind);
    expect(res.payload.event.hallSections).toEqual([]); // still unassigned
  });

  it("bulk move releases seats held in the other hall; unassign works", async () => {
    const ev = await twoHallEvent(`Bulk seats ${Date.now()}`);
    const tables = await listTables(ev.id);
    await assignTableSection(ev.id, tables[0].id, "men");
    await assignTableSection(ev.id, tables[1].id, "women");
    const [man] = await saveGuests(ev.id, [{ name: "Karim", partySize: 1, sectionId: "men" }]);
    const menSeat = (await listSeats(ev.id)).find((s) => s.tableId === tables[0].id)!;
    await holdSeat(man.id, menSeat.id);
    await assignGuestsSection(ev.id, [man.id], "women");
    const after = (await listSeats(ev.id)).find((s) => s.id === menSeat.id)!;
    expect(after.heldByGuestId ?? null).toBeNull();
    await assignGuestsSection(ev.id, [man.id], null);
    await expect(assignGuestsSection(ev.id, [], "men")).rejects.toThrow(/at least one/);
  });

  it("refused when the event has no separated halls; schema names one target", async () => {
    const ev = await makeEvent(`Bulk off ${Date.now()}`);
    const [g] = await saveGuests(ev.id, [{ name: "Solo", partySize: 1 }]);
    await expect(assignGuestsSection(ev.id, [g.id], "men")).rejects.toThrow(/separated halls/);
    expect(sectionAssignBodySchema.safeParse({ guestIds: [g.id], sectionId: "women" }).success).toBe(true);
    expect(sectionAssignBodySchema.safeParse({ guestId: g.id, guestIds: [g.id], sectionId: "women" }).success).toBe(false);
  });
});

describe("walk-in hall choice at the door", () => {
  it("separated event: no hall choice is refused, never guessed", async () => {
    const ev = await twoHallEvent(`Walkin nohall ${Date.now()}`);
    await expect(recordWalkIn(ev.id, {
      name: "No Hall", partySize: 1, operationId: newOperationId(), scannedAt: new Date().toISOString(),
    })).rejects.toThrow(/which hall/);
  });

  it("chosen hall is stored, counts there, and replay with another hall conflicts", async () => {
    const ev = await createEvent({
      name: `Walkin hall ${Date.now()}`, date: "2027-03-12T19:00:00",
      venueId: null, linkMode: "general", mealOptions: [],
      hallSections: validateHallSections(SECTIONS),
    });
    await updateEventSettings(ev.id, { walkinPolicy: "door-admits" } as never);
    const op = newOperationId();
    const w = await recordWalkIn(ev.id, {
      name: "Walk In Woman", partySize: 2, operationId: op,
      scannedAt: new Date().toISOString(), sectionId: "women",
    });
    expect(w.outcome).toBe("admitted");
    expect(w.sectionId).toBe("women");
    const replay = await recordWalkIn(ev.id, {
      name: "Walk In Woman", partySize: 2, operationId: op,
      scannedAt: new Date().toISOString(), sectionId: "women",
    });
    expect(replay.replayed).toBe(true);
    expect(replay.sectionId).toBe("women");
    await expect(recordWalkIn(ev.id, {
      name: "Walk In Woman", partySize: 2, operationId: op,
      scannedAt: new Date().toISOString(), sectionId: "men",
    })).rejects.toThrow(/already used/);
    expect(checkinWalkinBodySchema.safeParse({
      operationId: op, eventId: ev.id, name: "X", partySize: 1,
      scannedAt: new Date().toISOString(), sectionId: "women",
    }).success).toBe(true);
  });

  it("one-hall event ignores a stray hall value, exactly today", async () => {
    const ev = await makeEvent(`Walkin plain ${Date.now()}`);
    const w = await recordWalkIn(ev.id, {
      name: "Plain Walker", partySize: 1, operationId: newOperationId(),
      scannedAt: new Date().toISOString(), sectionId: "men",
    });
    expect(w.sectionId).toBeNull();
    expect(w.guestId).toBeTruthy();
  });
});

describe("twin per hall (host view filter)", () => {
  it("one hall at a time; unassigned named; off = all tables", () => {
    const tables = [
      { id: "a", sectionId: "men" as const }, { id: "b", sectionId: "women" as const },
      { id: "c", sectionId: null },
    ];
    const sections = validateHallSections(SECTIONS);
    expect(tablesForHallView(tables, sections, "men").map((t) => t.id)).toEqual(["a"]);
    expect(tablesForHallView(tables, sections, "women").map((t) => t.id)).toEqual(["b"]);
    expect(tablesForHallView(tables, sections, "unassigned").map((t) => t.id)).toEqual(["c"]);
    expect(tablesForHallView(tables, null, "men")).toHaveLength(3);
  });
});
