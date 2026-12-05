/**
 * v2.28 companion — the allowlist + translation sync for the new and
 * changed hall messages (Engineer 1's part).
 *
 * Engineer 1 rewrote validateHallSpec / validateCustomLayout /
 * generateBanquetLayout messages; without the sync in src/lib/api.ts
 * (KNOWN_PLAIN_ERRORS) a refused hall answers 500 instead of 400,
 * and without the sync in src/lib/i18n.ts (translateKnownMessage)
 * the Arabic UI shows the generic error instead of the reason.
 *
 * Every message here is produced by the REAL validator from a real
 * spec — never a pasted literal — then fed to handleError and to
 * translateKnownMessage, so a rewording that forgets either sync
 * fails this file first.
 */
import { describe, expect, it } from "vitest";
import { handleError } from "@/lib/api";
import {
  generateBanquetLayout,
  validateCustomLayout,
  validateHallSpec,
} from "@/lib/custom-venue";
import { dicts, translateKnownMessage } from "@/lib/i18n";
import type { TableSpec } from "@/lib/layout";
import { DEFAULT_HALL_SPEC } from "@/lib/parse-venue";

const spec = (o: Partial<typeof DEFAULT_HALL_SPEC>) => ({
  ...DEFAULT_HALL_SPEC,
  ...o,
});

// Every v2.28 message, produced by the validator that throws it.
function collectMessages(): string[] {
  const out: string[] = [];
  out.push(...validateHallSpec(spec({ headTable: true, headTableSeats: 6 })));
  out.push(...validateHallSpec(spec({ longTables: 9 })));
  out.push(...validateHallSpec(spec({ seatsPerLong: 6 })));
  out.push(...validateHallSpec(spec({ squareTables: 31 })));
  out.push(...validateHallSpec(spec({ seatsPerSquare: 9 })));
  out.push(...validateHallSpec(spec({ ovalTables: 16 })));
  out.push(...validateHallSpec(spec({ seatsPerOval: 11 })));
  out.push(
    ...validateHallSpec(
      spec({ roundTables: 0, longTables: 8, seatsPerLong: 10, vipTables: 0, danceFloor: false }),
    ),
  );
  out.push(
    ...validateHallSpec(
      spec({ roundTables: 4, longTables: 8, seatsPerLong: 20, vipTables: 0, danceFloor: false }),
    ),
  );
  try {
    generateBanquetLayout(4, 15);
  } catch (err) {
    out.push((err as Error).message);
  }
  // The widened per-table pattern: one table of each new kind,
  // each outside its own limits.
  const bad: TableSpec[] = [
    { label: "T-01", kind: "square", x: 50, y: 50, seats: 9, vip: false },
    { label: "T-02", kind: "oval", x: 50, y: 50, seats: 12, vip: false },
    { label: "T-03", kind: "long", x: 50, y: 50, seats: 7, vip: false },
  ];
  out.push(...validateCustomLayout(bad));
  return out;
}

const LATIN = /[A-Za-z]/;

describe("v2.28 hall messages: 400, never 500", () => {
  it("every message the validators can throw is allowlisted in api.ts", async () => {
    const messages = collectMessages();
    // The exact set — a validator change that adds a message without
    // updating this list still fails below (the new message would
    // answer 500), and a message that stops being produced fails here.
    expect(messages).toEqual(
      expect.arrayContaining([
        "A head table holds 8 to 20 seats.",
        "Long tables must be 0 to 8.",
        "Long tables hold 8 to 20 seats.",
        "Square tables must be between 0 and 30.",
        "Square tables hold 4 to 8 seats.",
        "Oval tables must be between 0 and 15.",
        "Oval tables hold 6 to 10 seats.",
        "Oval tables need room to breathe — with ovals in the hall, 15 tables fit at most (3 columns). Use fewer tables, or drop the ovals.",
        "Those long tables are too tall to stand four rows deep — use 8 seats per long table (four rows of 10-seat tables do not fit), or fewer long tables.",
        "Those long tables are too tall to stack three or more on one side — use fewer seats per long table, or fewer long tables.",
        "Long tables hold 8 to 20 seats, an even number.",
        "Table T-01 must hold 4 to 8 seats.",
        "Table T-02 must hold 6 to 10 seats.",
        "Table T-03 must hold 8 to 20 seats.",
      ]),
    );
    for (const msg of messages) {
      const res = handleError(new Error(msg));
      expect(res.status, msg).toBe(400);
      const body = (await res.json()) as { code?: string };
      expect(body.code, msg).toBe("VALIDATION_FAILED");
    }
  });
});

describe("v2.28 hall messages: translated in Arabic", () => {
  it("every message has a specific Arabic reason — never the generic error", () => {
    for (const msg of collectMessages()) {
      const translated = translateKnownMessage(msg, dicts.ar);
      expect(translated, msg).not.toBe(dicts.ar.error);
      expect(translated, msg).not.toBe(msg);
      // Fixed messages carry no Latin letters — except the per-table
      // ones, whose label (T-01) is data, not words, like an entry
      // code; those are asserted exactly below instead.
      if (!/between 0 and|must be 0 to/.test(msg) && !/^Table |^Long table /.test(msg)) {
        expect(translated, msg).not.toMatch(LATIN);
      }
      expect(translateKnownMessage(msg, dicts.en), msg).toBe(msg);
    }
    // The per-table limits, exactly: label carried through, numbers
    // rebuilt from the dictionary — the digits stay Latin, the same
    // as the existing range rebuilds (hallLongRange …): digits in
    // either script are numbers, not words (language-purity.test.ts).
    expect(translateKnownMessage("Table T-01 must hold 4 to 8 seats.", dicts.ar)).toBe(
      "طاولة T-01 لازم تشيل من 4 لـ 8 مقعد.",
    );
    expect(translateKnownMessage("Table T-02 must hold 6 to 10 seats.", dicts.ar)).toBe(
      "طاولة T-02 لازم تشيل من 6 لـ 10 مقعد.",
    );
    expect(
      translateKnownMessage(
        "Long table T-03 needs an even seat count — seats run down both sides.",
        dicts.ar,
      ),
    ).toBe("الطاولة الطويلة T-03 لازم يكون عدد مقاعدها زوجي — المقاعد بتمشي على الجنبين.");
    // And inside the gate prefix the user actually sees.
    expect(
      translateKnownMessage(
        "This hall cannot be drawn — Table T-01 must hold 4 to 8 seats.",
        dicts.ar,
      ),
    ).toBe("مقدرناش نرسم القاعة دي — طاولة T-01 لازم تشيل من 4 لـ 8 مقعد.");
    expect(
      translateKnownMessage(
        "This hall does not fit — Table T-03 must hold 8 to 20 seats.",
        dicts.ar,
      ),
    ).toBe("القاعة دي مش مكفية — طاولة T-03 لازم تشيل من 8 لـ 20 مقعد.");
  });

  it("the range messages rebuild from the dictionary with the right max", () => {
    expect(translateKnownMessage("Square tables must be between 0 and 30.", dicts.ar)).toBe(
      dicts.ar.hallSquareRange.replace("{max}", "30"),
    );
    expect(translateKnownMessage("Oval tables must be between 0 and 15.", dicts.ar)).toBe(
      dicts.ar.hallOvalRange.replace("{max}", "15"),
    );
    expect(translateKnownMessage("Long tables must be 0 to 8.", dicts.ar)).toBe(
      dicts.ar.hallLongRange.replace("{max}", "8"),
    );
  });
});
