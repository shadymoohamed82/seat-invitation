/**
 * Guest-list parsing — the hardest input problem in the product.
 *
 * Hosts paste messy lists (copied from WhatsApp, Notes, spreadsheets) or
 * upload an Excel file. The parser is deliberately deterministic and
 * conservative: it never guesses a name, it strips what is clearly not a
 * name, and anything it cannot understand is returned as a warning row for
 * the host to fix on the review screen — never silently dropped, never
 * silently invented.
 *
 * Accepted per line:
 *   "Ahmed Hassan"                    -> { name: "Ahmed Hassan", partySize: 1 }
 *   "Ahmed Hassan, 4"                -> partySize 4
 *   "Ahmed ٣" / "محمد علي ٣"         -> partySize 3 (Arabic-Indic digits)
 *   "Mona Ali, 3, Work"              -> partySize 3, group "Work"
 *   "Nour; 2"                        -> partySize 2 (semicolon separator)
 *   "Hana 2 seats"                   -> partySize 2
 *   "Family of Omar (4) people"      -> { name: "Family of Omar", partySize: 4 }
 *   "Sara Ali x2" / "Sara Ali - 2"   -> partySize 2
 *   "Mona | VIP"                     -> group "VIP"
 *   "01012345678 Ahmed"              -> phone captured, name "Ahmed"
 * Arabic-Indic digits (٠-٩) are converted to Latin digits first.
 *
 * Client-safe pure leaf in src/lib/shared (feature boundaries row 4,
 * D-4-2): GuestManager imports it directly; it must never sit behind
 * the guests server barrel. The dead normaliseDigits re-export was
 * dropped in the move (zero importers; tests import shared directly).
 */
import { normaliseDigits } from "./normalise-digits";

export interface ParsedGuestRow {
  name: string;
  partySize: number;
  group: string | null;
  /** Phone number when one was in the line (digits, optional leading +). */
  phone: string | null;
  /** Non-empty when the row needs the host's attention. */
  warning: string | null;
  /** The original line, for the review screen. */
  source: string;
}

/** The biggest party one invitation covers — above this the parser
 * caps and warns instead of silently inventing seats (v2.5, B). */
export const PARTY_SIZE_CAP = 20;

/** Words that can follow a seat count ("2 seats", "3 guests", "٤ أفراد"). */
const COUNT_WORDS =
  "(?:people|persons|seats?|chairs?|guests?|أفراد|فرد|ضيوف|ضيف|كراسي|كرسي|مقاعد|مقعد)";

function extractPhone(text: string): { text: string; phone: string | null } {
  // Long digit runs (7+ digits, optionally spaced/dashed/+-prefixed) are
  // phone numbers, not names. Capture the first one (v2.5, A13 — the
  // Phone column used to be ignored) and remove it from the name.
  const m = text.match(/\+?\d[\d\s-]{6,}\d/);
  if (!m) return { text, phone: null };
  const phone = m[0].replace(/[\s-]/g, "");
  return { text: text.replace(m[0], " "), phone };
}

export function parseGuestListText(input: string): ParsedGuestRow[] {
  const lines = input.split(/\r?\n/);
  const rows: ParsedGuestRow[] = [];

  for (const rawLine of lines) {
    const source = rawLine.trim();
    if (!source) continue;

    let line = normaliseDigits(source);
    // Split off an explicit group: "Name | VIP".
    let group: string | null = null;
    const pipeParts = line.split("|").map((p) => p.trim());
    if (pipeParts.length > 1) {
      line = pipeParts[0];
      group = pipeParts.slice(1).join(" ").trim() || null;
    }
    // Strip list markers: "1. ", "12)", "- ", "• ".
    line = line.replace(/^\s*(?:\d+[.)]|\d+\s*[-–—]|\s*[-–—•*])\s*/, "");
    const extracted = extractPhone(line);
    line = extracted.text;
    const phone = extracted.phone;

    // Comma/semicolon segments: "Mona Ali, 3, Work" / "Nour; 2".
    // The first segment is the name; a bare number segment is the
    // party size; any other text segment is the group. (v2.5, B)
    let partySize = 1;
    let zeroCount = false;
    let overCap = false;
    const segments = line
      .split(/[;,]/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    if (segments.length > 1) {
      line = segments[0];
      for (const seg of segments.slice(1)) {
        const bare = seg.match(/^(\d{1,3})$/);
        if (bare) {
          const v = Number(bare[1]);
          if (v === 0) zeroCount = true;
          else if (v > PARTY_SIZE_CAP) overCap = true;
          partySize = Math.max(1, Math.min(PARTY_SIZE_CAP, v));
          continue;
        }
        const counted = seg.match(new RegExp(`^(\\d{1,3})\\s*${COUNT_WORDS}\\s*$`, "i"));
        if (counted) {
          const v = Number(counted[1]);
          if (v === 0) zeroCount = true;
          else if (v > PARTY_SIZE_CAP) overCap = true;
          partySize = Math.max(1, Math.min(PARTY_SIZE_CAP, v));
          continue;
        }
        group = group ? `${group} ${seg}` : seg;
      }
    }

    // Party size in the name segment: "(4)", "x4", "4 people",
    // ", 4", " - 4", "أفراد 4", "2 seats", and a bare trailing number
    // ("Ahmed 3" — v2.5, B: the number used to land inside the name).
    const paren = line.match(/\(\s*(\d{1,3})\s*\)/);
    const xCount = line.match(
      new RegExp(`(?:\\bx\\s*|,\\s*|[-–—]\\s*)(\\d{1,3})\\s*(?:${COUNT_WORDS})?\\s*$`, "i"),
    );
    const trailing = line.match(
      new RegExp(`\\b(\\d{1,3})\\s*(?:${COUNT_WORDS})\\b`, "i"),
    );
    const bareTrailing = line.match(/\s+(\d{1,3})\s*$/);
    const match = paren ?? trailing ?? xCount ?? bareTrailing;
    if (match) {
      const v = Number(match[1]);
      if (v === 0) zeroCount = true;
      else if (v > PARTY_SIZE_CAP) overCap = true;
      partySize = Math.max(1, Math.min(PARTY_SIZE_CAP, v));
      line = line.replace(match[0], " ");
    }
    // Remove a leftover trailing comma/dash and collapse whitespace.
    const name = line
      .replace(/[,–—-]+$/, "")
      .replace(/\s+/g, " ")
      .trim();

    const warnings: string[] = [];
    if (zeroCount) {
      warnings.push("Party size 0 doesn't make sense — counted as 1 seat.");
    }
    if (overCap) {
      warnings.push(
        `Party size over ${PARTY_SIZE_CAP} — capped at ${PARTY_SIZE_CAP} seats.`,
      );
    }

    if (!name) {
      rows.push({
        name: "",
        partySize: 1,
        group,
        phone,
        warning: "Could not read a name from this line.",
        source,
      });
      continue;
    }
    if (/^\d+$/.test(name)) {
      // A line that is only digits is a stray number, never a guest name.
      rows.push({
        name: "",
        partySize: 1,
        group,
        phone,
        warning: "This line is only a number — no name found.",
        source,
      });
      continue;
    }
    if (name.length < 2) {
      warnings.push("Name looks too short — please check it.");
    }
    rows.push({
      name,
      partySize,
      group,
      phone,
      warning: warnings.length > 0 ? warnings.join(" ") : null,
      source,
    });
  }

  // v2.5 (B): the same name twice is usually one guest typed twice —
  // warn on the 2nd and later occurrences, never silently merge.
  const seen = new Map<string, number>();
  for (const r of rows) {
    if (!r.name) continue;
    const key = r.name.toLowerCase().replace(/\s+/g, " ").trim();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count > 1) {
      const dup =
        "This name appears more than once — check it isn't the same guest twice.";
      r.warning = r.warning ? `${r.warning} ${dup}` : dup;
    }
  }
  return rows;
}

/**
 * Guest-file bounds (hardening slice C). The 5 MB cap used to live
 * only in the upload UI; the parser itself accepted anything, and
 * SheetJS will happily parse HTML tables, expand zip bombs and
 * materialise a million rows in the host's tab. The bounds now live
 * here, at the parser boundary, so every caller inherits them:
 * size, format sniff (xlsx zip / xls OLE / plain-text CSV only —
 * never HTML), zip expansion ceiling read from the central
 * directory BEFORE inflation, and row/column/cell caps after.
 * The library itself is SheetJS 0.20.3 (Apache-2.0, vendored —
 * see vendor/README.md): the npm registry copy is frozen at
 * 0.18.5 with CVE-2023-30533 (prototype pollution) and
 * CVE-2024-22363 (ReDoS); both are fixed in the vendored release.
 */
export const MAX_GUEST_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_GUEST_ROWS = 10_000;
const MAX_GUEST_COLUMNS = 16;
const MAX_CELL_CHARS = 500;
const MAX_ZIP_ENTRIES = 256;
const MAX_ZIP_EXPANDED_BYTES = 64 * 1024 * 1024;

/** Refuse a zip whose declared expansion is a bomb, pre-inflation. */
function assertZipExpansionBounded(bytes: Uint8Array): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // End-of-central-directory record: scan back over an optional
  // zip comment (max 64 KiB) for its signature.
  let eocd = -1;
  const floor = Math.max(0, bytes.length - 22 - 65_536);
  for (let i = bytes.length - 22; i >= floor; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error("Unsupported guest file format (damaged zip).");
  const entries = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (
    entries > MAX_ZIP_ENTRIES ||
    cdOffset + cdSize > bytes.length ||
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff
  ) {
    throw new Error("Guest file expands too large to import safely.");
  }
  let expanded = 0;
  let cursor = cdOffset;
  for (let n = 0; n < entries; n++) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error("Unsupported guest file format (damaged zip).");
    }
    const uncompressed = view.getUint32(cursor + 24, true);
    if (uncompressed === 0xffffffff) {
      throw new Error("Guest file expands too large to import safely.");
    }
    expanded += uncompressed;
    if (expanded > MAX_ZIP_EXPANDED_BYTES) {
      throw new Error("Guest file expands too large to import safely.");
    }
    cursor +=
      46 +
      view.getUint16(cursor + 28, true) +
      view.getUint16(cursor + 30, true) +
      view.getUint16(cursor + 32, true);
  }
}

function assertGuestFileShape(buffer: ArrayBuffer): void {
  if (buffer.byteLength === 0) throw new Error("Guest file is empty.");
  if (buffer.byteLength > MAX_GUEST_FILE_BYTES) {
    throw new Error(
      `Guest file is too large: ${buffer.byteLength} bytes (limit ${MAX_GUEST_FILE_BYTES}).`,
    );
  }
  const bytes = new Uint8Array(buffer);
  const isZip =
    bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  if (isZip) {
    assertZipExpansionBounded(bytes);
    return;
  }
  const isOleXls =
    bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  if (isOleXls) return;
  // Otherwise it must be plain-text CSV: no NUL bytes, and never
  // markup (SheetJS parses HTML tables — a renamed .html file is
  // not a guest list).
  const head = bytes.subarray(0, Math.min(bytes.length, 8192));
  const text = new TextDecoder("utf-8", { fatal: false }).decode(head);
  if (head.includes(0) || /^\uFEFF?\s*</.test(text)) {
    throw new Error(
      "Unsupported guest file format: expected Excel (.xlsx, .xls) or CSV.",
    );
  }
}

/** Parse an Excel file (first sheet, first column = name, optional second column = seats). */
export async function parseGuestListExcel(
  buffer: ArrayBuffer,
): Promise<ParsedGuestRow[]> {
  assertGuestFileShape(buffer);
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, {
    type: "array",
    // One row past the cap so overflow is detected, not truncated.
    sheetRows: MAX_GUEST_ROWS + 1,
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
    cellDates: false,
  });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return [];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
  });
  if (aoa.length > MAX_GUEST_ROWS) {
    throw new Error(
      `Guest file has too many rows (limit ${MAX_GUEST_ROWS}). Split the list and import in parts.`,
    );
  }
  const rows: ParsedGuestRow[] = [];
  for (const rawRow of aoa) {
    if (!Array.isArray(rawRow) || rawRow.length === 0) continue;
    // Column/cell caps: a guest list needs name/seats/group/phone;
    // anything past that is ignored, and no cell may be a novel.
    const row = rawRow
      .slice(0, MAX_GUEST_COLUMNS)
      .map((cell) => String(cell ?? "").slice(0, MAX_CELL_CHARS));
    const name = String(row[0] ?? "").trim();
    if (!name) continue;
    // Skip a header row ("Name" / "الاسم").
    if (/^(name|الاسم|guest|الضيف)$/i.test(name)) continue;
    const count = String(row[1] ?? "").trim();
    // v2.5 (A13): the Phone column (and any later column) is no
    // longer ignored — a phone-looking cell is the guest's phone, any
    // other text cell is their group.
    let phone: string | null = null;
    let group: string | null = null;
    for (const cell of row.slice(2)) {
      const text = String(cell ?? "").trim();
      if (!text) continue;
      if (/^\+?\d[\d\s-]{5,}\d$/.test(text)) {
        phone = phone ?? text.replace(/[\s-]/g, "");
      } else if (!group) {
        group = text;
      }
    }
    const parsed = parseGuestListText(count ? `${name}, ${count}` : name);
    const first = parsed[0];
    if (!first) continue;
    // A phone in the name cell itself ("010... Ahmed") is captured by
    // the text parser; a Phone column wins when both exist.
    rows.push({
      ...first,
      phone: phone ?? first.phone,
      group: group ?? first.group,
    });
  }
  // Duplicate-name warnings need the whole list, not one row at a time.
  const seen = new Map<string, number>();
  for (const r of rows) {
    if (!r.name) continue;
    const key = r.name.toLowerCase().replace(/\s+/g, " ").trim();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count > 1) {
      const dup =
        "This name appears more than once — check it isn't the same guest twice.";
      r.warning = r.warning ? `${r.warning} ${dup}` : dup;
    }
  }
  return rows;
}
