/**
 * REC-4 Card A — QR scan / re-scan / wrong-hall guidance.
 *
 * Defects proven here (fail-first on base d978af89dbc0):
 * 1. The server distinguishes three separated-hall refusals
 *    (wrong-hall / unassigned / lane-required) but the scan client
 *    collapsed all of them into "guide the guest to the other hall"
 *    — wrong guidance for an unassigned guest (ask the host) and
 *    for a door device that has not chosen its lane (the guest may
 *    already be at the right entrance; sending them away ping-pongs
 *    them). The refusal must carry its decision to the client.
 * 2. A guest who already entered, re-scanned at the wrong hall,
 *    got only the wrong-hall refusal — the original entry time
 *    (the anti-passback signal) was masked. The refusal must carry
 *    enteredAt, without leaking the other hall's seat/name card.
 * 3. The first-entry race loser (conditional UPDATE changes=0)
 *    answered duplicate with null table/seat labels while every
 *    other duplicate/replay path returns the real labels.
 * 4. Typed-code variants (missing dashes / Arabic-Indic digits)
 *    passed validation but were sent/queued/deduped in raw form;
 *    canonicalEntryCode existed with zero consumers.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { createEvent } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { checkIn } from "@/features/checkin";
import { getDb } from "@/lib/db";
import { newOperationId } from "@/lib/tokens";
import { validateHallSections } from "@/lib/shared/hall-sections";
import { POST as checkInRoute } from "@/app/api/checkin/route";
import { dicts } from "@/lib/i18n";

await useTempDb();

const read = (p: string) => readFileSync(p, "utf8");
const SECTIONS = validateHallSections([
  { id: "men", labelEn: "Men's hall", labelAr: "قاعة الرجال", startsAt: null, gateEn: "East gate", gateAr: "البوابة الشرقية", noteEn: "", noteAr: "" },
  { id: "women", labelEn: "Women's hall", labelAr: "قاعة النساء", startsAt: null, gateEn: "West gate", gateAr: "البوابة الغربية", noteEn: "", noteAr: "" },
]);

async function twoHallEvent() {
  return createEvent({
    name: `REC4A halls ${Date.now()}-${Math.random()}`,
    date: "2027-03-12T19:00:00",
    venueId: null, linkMode: "general", mealOptions: [],
    hallSections: SECTIONS,
  });
}

describe("REC-4A hall refusal carries its decision", () => {
  it("wrong-hall, lane-required and unassigned are three distinct answers", async () => {
    const ev = await twoHallEvent();
    const [man] = await saveGuests(ev.id, [{ name: "Khalid", partySize: 1, sectionId: "men" }]);
    const [unassigned] = await saveGuests(ev.id, [{ name: "No Hall Yet", partySize: 1 }]);
    const at = "2027-03-12T19:02:00.000Z";

    const wrong = await checkIn({
      operationId: newOperationId(), code: man.entryCode!, eventId: ev.id,
      scannedAt: at, sectionId: "women",
    });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) {
      expect(wrong.error).toBe("WRONG_HALL");
      expect(wrong.hallDecision).toBe("wrong-hall");
      expect(wrong.enteredAt).toBeUndefined();
    }

    const noLane = await checkIn({
      operationId: newOperationId(), code: man.entryCode!, eventId: ev.id, scannedAt: at,
    });
    expect(noLane.ok).toBe(false);
    if (!noLane.ok) expect(noLane.hallDecision).toBe("lane-required");

    const noHall = await checkIn({
      operationId: newOperationId(), code: unassigned.entryCode!, eventId: ev.id,
      scannedAt: at, sectionId: "men",
    });
    expect(noHall.ok).toBe(false);
    if (!noHall.ok) expect(noHall.hallDecision).toBe("unassigned");

    // None of the refusals entered anyone.
    const db = await getDb();
    const rows = await db.prepare(
      `SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND checked_in_at IS NOT NULL`,
    ).get(ev.id) as { n: number };
    expect(Number(rows.n)).toBe(0);
  });

  it("already-entered guest at the wrong hall: refusal carries the ORIGINAL entry time, no double count", async () => {
    const ev = await twoHallEvent();
    const [woman] = await saveGuests(ev.id, [{ name: "Noura", partySize: 2, sectionId: "women" }]);
    const first = await checkIn({
      operationId: newOperationId(), code: woman.entryCode!, eventId: ev.id,
      scannedAt: "2027-03-12T19:02:00.000Z", sectionId: "women",
    });
    expect(first.ok).toBe(true);

    const atWrongGate = await checkIn({
      operationId: newOperationId(), code: woman.entryCode!, eventId: ev.id,
      scannedAt: "2027-03-12T19:20:00.000Z", sectionId: "men",
    });
    expect(atWrongGate.ok).toBe(false);
    if (!atWrongGate.ok) {
      expect(atWrongGate.error).toBe("WRONG_HALL");
      expect(atWrongGate.hallDecision).toBe("wrong-hall");
      // Anti-passback: the men's gate learns she already entered and
      // when — but not her seat card.
      expect(atWrongGate.enteredAt).toBe("2027-03-12T19:02:00.000Z");
      expect(atWrongGate).not.toHaveProperty("seatLabel");
      expect(atWrongGate).not.toHaveProperty("guestName");
    }

    // Re-scan at her own gate still answers duplicate, original time.
    const again = await checkIn({
      operationId: newOperationId(), code: woman.entryCode!, eventId: ev.id,
      scannedAt: "2027-03-12T19:25:00.000Z", sectionId: "women",
    });
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.alreadyEntered).toBe(true);
      expect(again.enteredAt).toBe("2027-03-12T19:02:00.000Z");
    }
    const db = await getDb();
    const arrived = await db.prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(party_size),0) AS seats FROM guests
       WHERE event_id = ? AND checked_in_at IS NOT NULL`,
    ).get(ev.id) as { n: number; seats: number };
    expect(Number(arrived.n)).toBe(1);
    expect(Number(arrived.seats)).toBe(2);
  });

  it("scan route 409 body carries hallDecision (+ enteredAt when already inside)", async () => {
    const ev = await twoHallEvent();
    const [man] = await saveGuests(ev.id, [{ name: "Route Guest", partySize: 1, sectionId: "men" }]);
    const post = async (body: Record<string, unknown>) => {
      const res = await checkInRoute(new NextRequest("http://localhost/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }));
      return { status: res.status, data: await res.json() };
    };
    const entered = await post({
      operationId: newOperationId(), code: man.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z", eventId: ev.id, sectionId: "men",
    });
    expect(entered.status).toBe(200);
    const wrong = await post({
      operationId: newOperationId(), code: man.entryCode!,
      scannedAt: "2027-03-12T19:30:00.000Z", eventId: ev.id, sectionId: "women",
    });
    expect(wrong.status).toBe(409);
    expect(wrong.data.code).toBe("WRONG_HALL");
    expect(wrong.data.hallDecision).toBe("wrong-hall");
    expect(wrong.data.enteredAt).toBe("2027-03-12T19:02:00.000Z");
    expect(wrong.data).not.toHaveProperty("ok");
  });
});

describe("REC-4A scan client guidance", () => {
  it("three distinct notices; wrong-hall names the correct hall; entered time shown", () => {
    const src = read("src/components/door/use-door-submit.ts");
    expect(src).toContain("hallDecision");
    expect(src).toContain("wrongHallNamedNext");
    expect(src).toContain("hallUnassignedTitle");
    expect(src).toContain("hallLaneTitle");
    expect(src).toContain("data.enteredAt");
  });

  it("dict parity + language purity for the new guidance keys", () => {
    const keys = [
      "wrongHallNamedWhy", "wrongHallNamedNext",
      "hallUnassignedTitle", "hallUnassignedWhy", "hallUnassignedNext",
      "hallLaneTitle", "hallLaneWhy", "hallLaneNext",
    ] as const;
    for (const k of keys) {
      const en = (dicts.en as Record<string, string>)[k];
      const ar = (dicts.ar as Record<string, string>)[k];
      expect(typeof en, `en.${k}`).toBe("string");
      expect(typeof ar, `ar.${k}`).toBe("string");
      expect(en).not.toMatch(/[؀-ۿ]/);
      expect(ar).toMatch(/[؀-ۿ]/);
      expect(ar.replace(/\{hall\}/g, "")).not.toMatch(/[A-Za-z]/);
    }
    expect(dicts.en.wrongHallNamedNext).toContain("{hall}");
    expect(dicts.ar.wrongHallNamedNext).toContain("{hall}");
  });

  it("typed variants canonicalise through the one entry-code leaf", () => {
    const src = read("src/components/door/use-door-submit.ts");
    expect(src).toContain("canonicalEntryCode");
  });

  it("race-loser duplicate returns seat labels like every other duplicate path", () => {
    const src = read("src/features/checkin/checkin.ts");
    expect(src).not.toContain("tableLabel: null");
    expect(src).not.toContain("seatLabel: null");
  });
});
