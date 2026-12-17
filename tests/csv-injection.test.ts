/**
 * CSV formula injection (P2-11, Wave 5 hardening).
 *
 * buildGuestCsv used to escape quotes and commas only: a guest name or
 * note starting with `=`, `+`, `-` or `@` (e.g. `=cmd|' /C calc'!A0`)
 * was written verbatim, and Excel / Google Sheets execute such a cell
 * as a formula when the host opens the export. The fix neutralises
 * formula-leading cells (OWASP CSV Injection cheat sheet: prefix the
 * cell with a single quote, which spreadsheets treat as a text marker
 * and hide) — see the comment on `escapeCsvCell` in src/features/guests/guest-csv.ts.
 *
 * The malicious values here reach the database two ways: through the
 * normal write path (saveGuests / confirmBooking — sanitizeText does
 * NOT strip a leading `=`, so the payload survives input cleaning)
 * and, for the leading-whitespace / tab / CR cases, through a raw
 * UPDATE that simulates a legacy row written before input cleaning
 * (cleanText trims and strips control characters, so those shapes
 * cannot arrive through the UI any more — the CSV layer is defence
 * in depth for them).
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { listSeats } from "@/features/seating";
import { buildGuestCsv, saveGuests } from "@/features/guests";
import { confirmBooking, holdSeat } from "@/features/seating";

await useTempDb();

const HEADER =
  "Name,Party size,Status,Phone,Group,Meal,Seats,Note,Answers,Entry code,Checked in at";

/** Split a built CSV into lines. */
async function csvLines(eventId: string): Promise<string[]> {
  const csv = await buildGuestCsv(eventId);
  return csv.replace(/^\uFEFF/, "").split("\r\n");
}

describe("CSV formula injection (P2-11)", () => {
  it("neutralises a formula-leading name, whatever the trigger character", async () => {
    const event = await makeEvent(`CSV inject names ${Date.now()}`);
    // Classic DDE / formula payloads, one per trigger character.
    const payloads = [
      "=cmd|' /C calc'!A0",
      "=2+5",
      "+2+5+cmd|' /C calc'!A0",
      "+SUM(1+1)",
      "-2+3+cmd|' /C calc'!A0",
      "@SUM(1+1)",
      "|calc",
      "%calc",
    ];
    await saveGuests(
      event.id,
      payloads.map((name) => ({ name, partySize: 1 })),
    );
    const csv = await buildGuestCsv(event.id);
    for (const p of payloads) {
      // The neutralised cell: a single quote in front, so the
      // spreadsheet shows the text and never evaluates it.
      expect(csv).toContain(`'${p}`);
      // ...and the raw payload must never start a cell: no line
      // begins with it, and it never follows a comma unquoted.
      expect(csv).not.toContain(`\r\n${p},`);
      expect(csv).not.toContain(`,${p},`);
    }
  });

  it("neutralises a formula-leading note, and prefixes before quoting", async () => {
    const event = await makeEvent(`CSV inject note ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Note Guest", partySize: 1 }]);
    const seats = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await holdSeat(guest.id, seats[0].id);
    await confirmBooking(guest.id, "Meat", "=cmd|' /C calc'!A0");
    const [, line] = await csvLines(event.id);
    expect(line).toContain("'=cmd|' /C calc'!A0");
    // A formula payload that also contains a comma: the quote prefix
    // is added AND the cell is quoted — the two defences compose.
    const [guest2] = await saveGuests(event.id, [{ name: "Comma Guest", partySize: 1 }]);
    const seats2 = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await holdSeat(guest2.id, seats2[0].id);
    await confirmBooking(guest2.id, "Meat", "=2+5, call me");
    const lines = await csvLines(event.id);
    const commaLine = lines.find((l) => l.startsWith("Comma Guest,"));
    expect(commaLine).toContain("\"'=2+5, call me\"");
  });

  it("neutralises a formula after leading whitespace, tab or CR (legacy rows)", async () => {
    const event = await makeEvent(`CSV inject ws ${Date.now()}`);
    const [a, b, c] = await saveGuests(event.id, [
      { name: "Ws Guest", partySize: 1 },
      { name: "Tab Guest", partySize: 1 },
      { name: "Cr Guest", partySize: 1 },
    ]);
    // Raw UPDATEs: the UI write path trims / strips these, so only a
    // legacy row (or a future writer that skips cleaning) can hold
    // them — the CSV layer must still be safe.
    const db = await getDb();
    await db.prepare(`UPDATE guests SET name = ? WHERE id = ?`).run("  =2+5", a.id);
    await db.prepare(`UPDATE guests SET name = ? WHERE id = ?`).run("\t=2+5", b.id);
    await db.prepare(`UPDATE guests SET name = ? WHERE id = ?`).run("\r=2+5", c.id);
    const csv = await buildGuestCsv(event.id);
    // A quote is prepended at the very start of the cell, ahead of
    // the whitespace, so the cell can never start with a trigger.
    expect(csv).toContain("'  =2+5");
    expect(csv).toContain("'\t=2+5");
    expect(csv).toContain("'\r=2+5");
    expect(csv).not.toContain("\r\n  =2+5,");
    expect(csv).not.toContain("\r\n\t=2+5,");
  });

  it("leaves normal data untouched — Arabic names, commas, quotes, empties, phones", async () => {
    const event = await makeEvent(`CSV normal ${Date.now()}`);
    await saveGuests(event.id, [
      { name: "أحمد محمد", partySize: 2, phone: "+201001234567", group: "Work" },
      { name: "Guest, With Comma", partySize: 1 },
      { name: 'Sara "S" Ahmed', partySize: 1 },
      { name: "Plain Guest", partySize: 1 },
    ]);
    const lines = await csvLines(event.id);
    expect(lines[0]).toBe(HEADER);
    // Arabic name verbatim, phone kept with its leading + (a plain
    // number, not a formula — see the comment on `esc`).
    const arabicLine = lines.find((l) => l.includes("أحمد محمد"));
    expect(arabicLine).toContain("2,INVITED,+201001234567,Work");
    // Comma / quote escaping still works exactly as before.
    expect(lines.find((l) => l.includes("Guest, With Comma"))).toContain('"Guest, With Comma"');
    expect(lines.find((l) => l.includes("Sara"))).toContain('"Sara ""S"" Ahmed"');
    // Empty cells stay empty: phone, group, meal, seats, note and
    // answers are blank for an unconfirmed guest (the entry code is
    // always set, and check-in is blank).
    const plainLine = lines.find((l) => l.startsWith("Plain Guest,"));
    const fields = plainLine!.split(",");
    expect(fields.slice(0, 3)).toEqual(["Plain Guest", "1", "INVITED"]);
    expect(fields.slice(3, 9)).toEqual(["", "", "", "", "", ""]);
    expect(fields[9]).toMatch(/^[A-Z]{2}-[A-Z0-9]{4}-[A-Z0-9]{2}$/);
    expect(fields[10]).toBe("");
  });

  it("does not neutralise a + / - that is just a plain number or phone", async () => {
    const event = await makeEvent(`CSV numbers ${Date.now()}`);
    await saveGuests(event.id, [
      { name: "-5", partySize: 1 },
      { name: "Plus Guest", partySize: 1, phone: "+442071234567" },
    ]);
    const csv = await buildGuestCsv(event.id);
    expect(csv).toContain("\r\n-5,1,INVITED");
    expect(csv).toContain(",+442071234567,");
    expect(csv).not.toContain("'-5");
    expect(csv).not.toContain("'+442071234567");
  });

  it("exports canonical phones and signed decimals verbatim (E3)", async () => {
    // Plan E3: the + / - exception covers plain numbers / phones.
    // Phones canonicalize to E.164 at save (all-inputs), so the
    // export carries the one stored form — still verbatim, never
    // quote-prefixed as a formula.
    const event = await makeEvent(`CSV phone shapes ${Date.now()}`);
    await saveGuests(event.id, [
      { name: "Spaced Phone", partySize: 1, phone: "+44 20 7123 4567" },
      { name: "Paren Phone", partySize: 1, phone: "+1 (202) 555-0147" },
      { name: "-5.5", partySize: 1 },
    ]);
    const csv = await buildGuestCsv(event.id);
    expect(csv).toContain(",+442071234567,");
    expect(csv).toContain(",+12025550147,");
    expect(csv).not.toContain("+44 20");
    expect(csv).toContain("\r\n-5.5,1,INVITED");
    expect(csv).not.toContain("'+44");
    expect(csv).not.toContain("'+1");
    expect(csv).not.toContain("'-5.5");
  });

  it("does not touch a trigger character in the middle of a cell", async () => {
    const event = await makeEvent(`CSV mid-cell ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Mid Guest", partySize: 1 }]);
    const seats = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await holdSeat(guest.id, seats[0].id);
    await confirmBooking(guest.id, "Meat", "Arriving late", {
      answers: { "Any allergies?": "=2+5" },
    });
    const [, line] = await csvLines(event.id);
    // The Answers cell starts with the question, not the `=` — only
    // a CELL-LEADING trigger is dangerous, so nothing is prefixed.
    expect(line).toContain("Any allergies?: =2+5");
    expect(line).not.toContain("'=2+5");
  });

  it("quotes a CR inside a cell so the row structure survives, and keeps a tab", async () => {
    const event = await makeEvent(`CSV cr-tab ${Date.now()}`);
    const [a, b] = await saveGuests(event.id, [
      { name: "Cr Guest", partySize: 1 },
      { name: "Tab Guest", partySize: 1 },
    ]);
    const db = await getDb();
    await db.prepare(`UPDATE guests SET name = ? WHERE id = ?`).run("A\rB", a.id);
    await db.prepare(`UPDATE guests SET name = ? WHERE id = ?`).run("A\tB", b.id);
    const lines = await csvLines(event.id);
    // Still exactly header + 2 rows: the bare CR did not split a row.
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('"A\rB"');
    expect(lines[2]).toContain("A\tB");
  });

  it("emits a UTF-8 BOM then the header — Arabic names open in Excel, no separator row", async () => {
    const event = await makeEvent(`CSV bom ${Date.now()}`);
    await saveGuests(event.id, [{ name: "ضيف عربي", partySize: 1 }]);
    const csv = await buildGuestCsv(event.id);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1).startsWith("Name,")).toBe(true);
    expect(csv).toContain("ضيف عربي");
    expect(csv).not.toContain("sep=");
  });
});
