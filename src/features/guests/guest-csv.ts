/**
 * Guest list / attendance CSV export (feature boundaries row 5,
 * slice 5A, plan E3): moved from src/lib/events.ts into the guests
 * feature — guest-data code belongs to guests, not events. The
 * nested closures split into named module-level helpers
 * (neutraliseCsvCell / escapeCsvCell / formatGuestAnswers); the
 * SQL, column order and escaping rules are byte-identical.
 * tests/csv-injection.test.ts is the behaviour pin.
 *
 * Server-only: imports the database and getEvent through the legacy
 * events path (the retained shim after 5B — R3 forbids importing
 * the events index from the guests feature). Client components must
 * never import the guests index that re-exports this (1d lesson).
 */
import { getDb, rows } from "@/lib/db";
import { getEvent } from "@/lib/events";
import { resolveGuestCredentials } from "@/lib/guest-credentials";

/**
 * CSV FORMULA INJECTION (P2-11, Wave 5): quoting a cell does NOT
 * stop Excel / Sheets from executing it — `"=2+5"` still runs as a
 * formula. Any cell whose first non-whitespace character can start
 * a formula is therefore neutralised OWASP-style: a single quote
 * is prepended, which spreadsheets treat as a text marker and hide,
 * so the host sees the value exactly as typed and nothing executes.
 * The quote is prepended at the very start of the cell, AHEAD of
 * any leading whitespace: a value like "  =2+5" or "\t=2+5" (only
 * reachable from a legacy row — cleanText trims / strips those on
 * the write path) is still safe, because the cell starts with `'`.
 * Trigger characters, per the OWASP CSV Injection cheat sheet:
 * `= + - @`, tab / CR as leading characters, plus `|` and `%`,
 * which some spreadsheet parsers also treat as formula starters.
 * `+` / `-` are the one exception: a phone number legitimately
 * starts with `+` ("+201001234567"), and a bare signed number
 * ("-5") evaluates to itself — no command can run from digits
 * alone. So `+` / `-` are neutralised UNLESS the rest of the cell
 * is a plain number / phone (digits, spaces, dashes, parens, dots):
 * `+2+5+cmd|...`, `+SUM(...)` and `-2+3+cmd|...` are still caught,
 * while real phone numbers export byte-for-byte as before.
 */
function isFormulaCell(s: string): boolean {
  const first = s.replace(/^[\s\uFEFF]+/, "")[0];
  if (first === undefined) return false;
  if (first === "=" || first === "@" || first === "|" || first === "%") return true;
  if (first === "+" || first === "-") {
    const rest = s.replace(/^[\s\uFEFF]+/, "").slice(1).trim();
    return !/^[0-9][0-9\s\-().]*$/.test(rest);
  }
  return false;
}

/** Prefix a formula-leading cell with the spreadsheet text marker. */
function neutraliseCsvCell(s: string): string {
  return isFormulaCell(s) ? `'${s}` : s;
}

/** Neutralise first, then quote — a dangerous cell that also holds a
 * comma / quote / newline / CR needs both defences at once. \r joins
 * the quote set: a bare CR inside an unquoted cell is a row break to
 * a spreadsheet, so it would corrupt the row layout. A tab inside a
 * cell is harmless (not a delimiter here) and is left unquoted; a
 * LEADING tab is caught by isFormulaCell above. */
function escapeCsvCell(v: string | number | null): string {
  const s = v === null || v === undefined ? "" : String(v);
  const safe = neutraliseCsvCell(s);
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * Custom-question answers as one cell: "Q: A; Q2: A2", empty when
 * the guest answered nothing (v2.5.1 — the answer to "Any
 * allergies?" is the point of asking, so it must leave the app).
 * Unparseable stored JSON reads as empty, never throws.
 */
function formatGuestAnswers(rawAnswers: string | null): string {
  if (!rawAnswers) return "";
  try {
    return Object.entries(JSON.parse(rawAnswers) as Record<string, string>)
      .map(([q, a]) => `${q}: ${a}`)
      .join("; ");
  } catch {
    return "";
  }
}

/** Guest list / attendance as CSV (v2.5, A13). Host-gated at the route. */
export async function buildGuestCsv(eventId: string): Promise<string> {
  const db = await getDb();
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  // No GROUP_CONCAT: it is SQLite-only and the Postgres path has no
  // equivalent — the join happens in code, the same on both stores.
  const guests = rows<Record<string, unknown>>(
    await db
      .prepare(`SELECT * FROM guests WHERE event_id = ? ORDER BY created_at`)
      .all(eventId),
  );
  // Tenant-scoped joins, same rule as listGuests: a corrupt or
  // pre-composite-FK cross-event row never puts a foreign guest
  // or foreign table label into this host's export (the guest
  // row stays, its Seats cell reads empty). No LIMIT: an export
  // that silently truncates is worse than a long one; the one
  // event bounds the read. bookings.event_id is not named —
  // it does not exist on pre-010 schemas.
  const seatRows = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT b.guest_id, t.label AS table_label, s.label AS seat_label
         FROM bookings b
         JOIN seats s ON s.id = b.seat_id
         JOIN guests g ON g.id = b.guest_id AND g.event_id = s.event_id
         JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
         WHERE s.event_id = ? ORDER BY t.label, CAST(s.label AS INTEGER)`,
      )
      .all(eventId),
  );
  const seatsByGuest = new Map<string, string[]>();
  for (const s of seatRows) {
    const list = seatsByGuest.get(s.guest_id as string) ?? [];
    list.push(`${s.table_label as string} ${s.seat_label as string}`);
    seatsByGuest.set(s.guest_id as string, list);
  }
  const esc = escapeCsvCell;
  // Separated halls: the door/catering sheet must say which hall each
  // guest belongs to (unassigned stays blank, never guessed). One-hall
  // events keep the exact old columns — no empty Hall clutter.
  const sections = event.hallSections;
  const hallOf = (g: Record<string, unknown>): string =>
    sections?.find((sec) => sec.id === g.section_id)?.labelEn ?? "";
  const header = ["Name", "Party size", "Status", "Phone", "Group", "Meal", "Seats", "Note", "Answers", "Entry code", "Checked in at"];
  if (sections) header.push("Hall");
  const lines = [header.join(",")];
  for (const g of guests) {
    lines.push(
      [
        esc(g.name as string),
        esc(g.party_size as number),
        esc(g.status as string),
        esc((g.phone as string | null) ?? ""),
        esc((g.group_name as string | null) ?? ""),
        esc((g.meal as string | null) ?? ""),
        esc((seatsByGuest.get(g.id as string) ?? []).join("; ")),
        esc((g.note as string | null) ?? ""),
        esc(formatGuestAnswers(g.answers as string | null)),
        esc(resolveGuestCredentials(g).entryCode ?? ""),
        esc((g.checked_in_at as string | null) ?? ""),
        ...(sections ? [esc(hallOf(g))] : []),
      ].join(","),
    );
  }
  // UTF-8 BOM: without it Excel on Windows reads the file as a legacy
  // code page and Arabic names open as mojibake (docs/openapi.json
  // already promised "UTF-8 with BOM for Excel" — code now matches).
  return "\uFEFF" + lines.join("\r\n");
}
