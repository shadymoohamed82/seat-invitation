/**
 * E11 — men/women separated halls (foundation + guest/door scoping).
 * One event, two halls: each guest sees only their hall (time, gate,
 * note, tables), the door lane refuses the other hall's pass, and a
 * seat in the other hall cannot be held. Off by default: an event
 * that never opts in behaves exactly as before.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { createEvent, getEvent, updateEventSettings } from "@/features/events";
import { loadInvitePayload, registerGeneralGuest, saveGuests } from "@/features/guests";
import { checkIn } from "@/features/checkin";
import { holdSeat, listSeats, listTables } from "@/features/seating";
import { newOperationId } from "@/lib/tokens";
import {
  defaultHallSections,
  doorSectionDecision,
  parseHallSections,
  sectionCounts,
  tablesForGuest,
  validateHallSections,
} from "@/lib/shared/hall-sections";
import { assignGuestSection, assignTableSection } from "@/features/events";

await useTempDb();

const SECTIONS = [
  { id: "men", labelEn: "Men's hall", labelAr: "قاعة الرجال", startsAt: "2027-03-12T20:00:00", gateEn: "East gate", gateAr: "البوابة الشرقية", noteEn: "", noteAr: "" },
  { id: "women", labelEn: "Women's hall", labelAr: "قاعة النساء", startsAt: "2027-03-12T21:30:00", gateEn: "West gate", gateAr: "البوابة الغربية", noteEn: "Please, no photography inside the hall.", noteAr: "حرصاً على خصوصية الجميع، نرجو عدم التصوير داخل القاعة." },
] as const;

describe("hall-sections pure rules", () => {
  it("defaults are the two halls with the women's privacy note prefilled", () => {
    const d = defaultHallSections();
    expect(d.map((s) => s.id)).toEqual(["men", "women"]);
    expect(d[1].noteAr).toContain("عدم التصوير");
    expect(d[0].labelAr).toBe("قاعة الرجال");
  });
  it("validate: null is off; a pair normalises; anything else is refused", () => {
    expect(validateHallSections(null)).toBeNull();
    expect(validateHallSections([SECTIONS[1], SECTIONS[0]])?.map((s) => s.id)).toEqual(["men", "women"]);
    expect(() => validateHallSections([SECTIONS[0]])).toThrow(/two halls/);
    expect(() => validateHallSections([{ ...SECTIONS[0], labelAr: "Men" }, SECTIONS[1]])).toThrow(/Arabic/);
    expect(() => validateHallSections([{ ...SECTIONS[0], startsAt: "soon" }, SECTIONS[1]])).toThrow(/time/);
  });
  it("parse: corrupt stored JSON reads as off, never crashes", () => {
    expect(parseHallSections(null)).toBeNull();
    expect(parseHallSections("not json")).toBeNull();
    expect(parseHallSections(JSON.stringify(SECTIONS))?.[1].gateEn).toBe("West gate");
  });
  it("tablesForGuest: off = all; on = only own hall; unassigned sees none", () => {
    const tables = [{ id: "a", sectionId: "men" }, { id: "b", sectionId: "women" }, { id: "c", sectionId: null }];
    const sections = validateHallSections(SECTIONS);
    expect(tablesForGuest(tables, null, null)).toHaveLength(3);
    expect(tablesForGuest(tables, sections, "women").map((t) => t.id)).toEqual(["b"]);
    expect(tablesForGuest(tables, sections, null)).toEqual([]);
  });
  it("door decision: own lane admits, other lane refuses, no lane is named", () => {
    const sections = validateHallSections(SECTIONS);
    expect(doorSectionDecision(sections, "women", "women")).toBe("admit");
    expect(doorSectionDecision(sections, "women", "men")).toBe("wrong-hall");
    expect(doorSectionDecision(sections, "women", null)).toBe("lane-required");
    expect(doorSectionDecision(sections, null, "men")).toBe("unassigned");
    expect(doorSectionDecision(null, null, null)).toBe("admit");
  });
  it("counts split by hall with unassigned named", () => {
    const c = sectionCounts([
      { sectionId: "men", status: "CONFIRMED", partySize: 2 },
      { sectionId: "women", status: "ARRIVED", partySize: 1 },
      { sectionId: null, status: "INVITED", partySize: 1 },
    ]);
    expect(c.men.confirmedSeats).toBe(2);
    expect(c.women.arrivedSeats).toBe(1);
    expect(c.unassigned.guests).toBe(1);
  });
});

describe("separated halls end to end (service level)", () => {
  it("off by default; creation opt-in stores both halls", async () => {
    const plain = await makeEvent(`Plain ${Date.now()}`);
    expect(plain.hallSections).toBeNull();
    const ev = await createEvent({
      name: `Two halls ${Date.now()}`, date: "2027-03-12T19:00:00",
      venueId: "grand-hall", hallSections: validateHallSections(SECTIONS),
    });
    expect((await getEvent(ev.id))?.hallSections?.[1].startsAt).toBe("2027-03-12T21:30:00");
  });

  it("settings opt-in + guest/table assignment scope the invite payload", async () => {
    const ev = await makeEvent(`Scoped ${Date.now()}`);
    await updateEventSettings(ev.id, { hallSections: validateHallSections(SECTIONS) });
    const tables = await listTables(ev.id);
    await assignTableSection(ev.id, tables[0].id, "men");
    await assignTableSection(ev.id, tables[1].id, "women");
    const [woman] = await saveGuests(ev.id, [{ name: "Noura", partySize: 1, sectionId: "women" }]);
    expect(woman.sectionId).toBe("women");
    const res = await loadInvitePayload(woman.token!);
    if (res.kind !== "ok") throw new Error(res.kind);
    // Only her hall: no men's time/gate/note anywhere in the payload.
    expect(res.payload.event.hallSections?.map((s) => s.id)).toEqual(["women"]);
    expect(JSON.stringify(res.payload.event)).not.toContain("East gate");
    expect(res.payload.tables.map((t) => t.id)).toEqual([tables[1].id]);
    expect(res.payload.seats.every((s) => s.tableId === tables[1].id)).toBe(true);
    // A seat in the men's hall cannot be held by her.
    const menSeat = (await listSeats(ev.id)).find((s) => s.tableId === tables[0].id)!;
    await expect(holdSeat(woman.id, menSeat.id)).rejects.toThrow(/other hall|your hall/);
    const womenSeat = (await listSeats(ev.id)).find((s) => s.tableId === tables[1].id)!;
    await expect(holdSeat(woman.id, womenSeat.id)).resolves.toBeTruthy();
  });

  it("door lane refuses the other hall's pass and admits its own", async () => {
    const ev = await createEvent({
      name: `Door halls ${Date.now()}`, date: "2027-03-12T19:00:00",
      venueId: null, linkMode: "general", mealOptions: [],
      hallSections: validateHallSections(SECTIONS),
    });
    const [man] = await saveGuests(ev.id, [{ name: "Khalid", partySize: 1, sectionId: "men" }]);
    const wrong = await checkIn({
      operationId: newOperationId(), code: man.entryCode!, eventId: ev.id,
      scannedAt: new Date().toISOString(), sectionId: "women",
    });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) expect(wrong.error).toBe("WRONG_HALL");
    const noLane = await checkIn({
      operationId: newOperationId(), code: man.entryCode!, eventId: ev.id,
      scannedAt: new Date().toISOString(),
    });
    expect(noLane.ok).toBe(false);
    const right = await checkIn({
      operationId: newOperationId(), code: man.entryCode!, eventId: ev.id,
      scannedAt: new Date().toISOString(), sectionId: "men",
    });
    expect(right.ok).toBe(true);
  });

  it("general-link guest must choose a hall when halls are separated", async () => {
    const ev = await createEvent({
      name: `General halls ${Date.now()}`, date: "2027-03-12T19:00:00",
      venueId: null, linkMode: "general", mealOptions: [],
      hallSections: validateHallSections(SECTIONS),
    });
    await expect(registerGeneralGuest(ev.id, "Sara")).rejects.toThrow(/hall/);
    const guest = await registerGeneralGuest(ev.id, "Sara", { sectionId: "women" });
    expect(guest.sectionId).toBe("women");
  });

  it("assigning a guest to a hall the event does not have is refused", async () => {
    const ev = await makeEvent(`No halls ${Date.now()}`);
    const [g] = await saveGuests(ev.id, [{ name: "Omar", partySize: 1 }]);
    await expect(assignGuestSection(ev.id, g.id, "men")).rejects.toThrow(/separated halls/);
    const cols = await (await getDb()).prepare(`SELECT hall_sections FROM events WHERE id = ?`).get(ev.id) as { hall_sections: string | null };
    expect(cols.hall_sections).toBeNull();
  });
});
