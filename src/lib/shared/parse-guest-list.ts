/**
 * Guest-list parsing — the hardest input problem in the product.
 * Hosts paste messy lists (WhatsApp, Notes, spreadsheets) or upload
 * a file. Deterministic and conservative: never guesses a name,
 * strips what is clearly not a name, and anything it cannot read
 * returns as a warning row for the review screen — never silently
 * dropped, never silently invented. Per line: "Ahmed Hassan",
 * "Ahmed Hassan, 4", "محمد علي ٣" (Arabic-Indic digits), "Mona Ali,
 * 3, Work", "Nour; 2", "Hana 2 seats", "Family of Omar (4) people",
 * "Sara Ali x2", "Mona | VIP", "01012345678 Ahmed" (phone captured),
 * tab-separated spreadsheet rows, and a pasted header row read by
 * column name. Client-safe pure leaf in src/lib/shared (feature
 * boundaries row 4, D-4-2): GuestManager imports it directly; it
 * must never sit behind the guests server barrel.
 */
import { normaliseDigits } from "./normalise-digits";
import {
  decodeGuestText, findGuestHeader, parseDelimitedText,
  TOO_MANY_ROWS_MESSAGE, type GuestField,
} from "./guest-file-text";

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

/** Paste cap warning — never a silent truncation. */
const PASTE_CAP_WARNING =
  "Too many rows — only the first 10,000 lines were read. Paste the rest separately.";

/** Attach a file/paste-level warning to a real row (no blank guest). */
function attachWarning(rows: ParsedGuestRow[], warning: string): void {
  const target = rows[rows.length - 1];
  if (!target) return;
  target.warning = target.warning ? `${target.warning} ${warning}` : warning;
}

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


/** Duplicate warnings over the whole list: same name twice, or the
 * same phone under two spellings of a name — warn, never merge. */
function warnDuplicates(rows: ParsedGuestRow[]): void {
  const seenName = new Map<string, number>();
  const seenPhone = new Map<string, number>();
  for (const r of rows) {
    const add = (msg: string) => { r.warning = r.warning ? `${r.warning} ${msg}` : msg; };
    if (r.name) {
      const key = r.name.toLowerCase().replace(/\s+/g, " ").trim();
      const n = (seenName.get(key) ?? 0) + 1;
      seenName.set(key, n);
      if (n > 1) add("This name appears more than once — check it isn't the same guest twice.");
    }
    if (r.phone) {
      const key = r.phone.replace(/\D/g, "").replace(/^20(?=1\d{9}$)/, "0");
      const n = (seenPhone.get(key) ?? 0) + 1;
      seenPhone.set(key, n);
      if (n > 1) add("This phone number appears more than once — check it isn't the same guest twice.");
    }
  }
}

/** Strip WhatsApp/Notes dressing (bold markers, confirmation
 * ticks) from a pasted line's ends only — inside is host data. */
function stripLineDressing(line: string): string {
  return line
    .replace(/[\u200B-\u200F\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/^[✅✔☑✓]\uFE0F?\s*/, "")
    .replace(/\s*[✅✔☑✓]\uFE0F?$/, "")
    .replace(/^[\s*_~]+/, "")
    .replace(/[\s*_~]+$/, "")
    .replace(/\s*[✅✔☑✓]\uFE0F?$/, "")
    .trim();
}

/** A pasted spreadsheet block carries its header row: read the
 * rest by header (any order) via the file grid path, instead of
 * importing "Name" as a guest. */
function parseHeaderDelimitedPaste(lines: string[]): ParsedGuestRow[] | null {
  const first = lines.findIndex((l) => l.trim());
  if (first === -1 || lines.filter((l) => l.trim()).length < 2) return null;
  for (const delimiter of ["\t", ";", ",", "|"]) {
    if (!lines[first].includes(delimiter)) continue;
    const grid = lines
      .slice(first)
      .filter((l) => l.trim())
      .map((l) => l.split(delimiter).map((c) => stripLineDressing(c)));
    if (findGuestHeader(grid)) return gridToRows(grid).rows;
  }
  return null;
}

export function parseGuestListText(input: string): ParsedGuestRow[] {
  const allLines = input.split(/\r\n|\r|\n/);
  const capped = allLines.length > MAX_GUEST_ROWS;
  const lines = capped ? allLines.slice(0, MAX_GUEST_ROWS) : allLines;
  const headerRows = parseHeaderDelimitedPaste(lines);
  if (headerRows) {
    if (capped) attachWarning(headerRows, PASTE_CAP_WARNING);
    warnDuplicates(headerRows);
    return headerRows;
  }
  const rows: ParsedGuestRow[] = [];

  for (const rawLine of lines) {
    const source = rawLine.trim();
    if (!source) continue;

    // Tabs are spreadsheet columns pasted as text; the Arabic comma
    // is a separator too. Both read like the comma form below.
    let line = normaliseDigits(stripLineDressing(source))
      .replace(/\t/g, ", ")
      .replace(/،/g, ",");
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
        const plus = seg.match(/^\+\s*(\d{1,3})$/);
        if (plus) {
          const v = Number(plus[1]) + 1;
          if (v > PARTY_SIZE_CAP) overCap = true;
          partySize = Math.min(PARTY_SIZE_CAP, v);
          continue;
        }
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
    const plusTrailing = line.match(/\+\s*(\d{1,3})\s*$/);
    const paren = line.match(/\(\s*(\d{1,3})\s*\)/);
    const xCount = line.match(
      new RegExp(`(?:\\bx\\s*|,\\s*|[-–—]\\s*)(\\d{1,3})\\s*(?:${COUNT_WORDS})?\\s*$`, "i"),
    );
    const trailing = line.match(
      new RegExp(`\\b(\\d{1,3})\\s*(?:${COUNT_WORDS})\\b`, "i"),
    );
    const bareTrailing = line.match(/\s+(\d{1,3})\s*$/);
    const match = plusTrailing ?? paren ?? trailing ?? xCount ?? bareTrailing;
    if (match) {
      // "+1" is one MORE person than the named guest (wedding/occasion
      // lists write it that way); every other form is the total.
      const v = Number(match[1]) + (match === plusTrailing ? 1 : 0);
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

  if (capped) attachWarning(rows, PASTE_CAP_WARNING);
  warnDuplicates(rows);
  return rows;
}

/**
 * Guest-file bounds (hardening C, widened all-inputs B) live at the
 * parser boundary: size, content sniff (never file name), zip
 * expansion ceiling from the central directory BEFORE inflation,
 * row/column/cell caps after. Workbooks (xlsx/xlsb/ods/xls) go
 * through vendored SheetJS 0.20.3 (Apache-2.0; npm 0.18.5 carries
 * CVE-2023-30533 + CVE-2024-22363, both fixed there). Text
 * (csv/tsv/txt, every encoding/delimiter) is decoded in
 * guest-file-text — SheetJS misreads UTF-8 Arabic as mojibake and
 * eats phone leading zeros. Every refusal names its reason in a
 * known message; cut columns/cells and unread sheets warn on a row.
 */
export const MAX_GUEST_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_GUEST_ROWS = 10_000;
const MAX_GUEST_COLUMNS = 16;
const MAX_CELL_CHARS = 500;
const MAX_ZIP_ENTRIES = 256;
const MAX_ZIP_EXPANDED_BYTES = 64 * 1024 * 1024;

const UNSUPPORTED_MESSAGE =
  "Unsupported guest file format: expected a spreadsheet (.xlsx, .xls, .xlsb, .ods), CSV, TSV or a text list.";
const DAMAGED_MESSAGE = "That file is damaged and could not be read.";
const NO_GUESTS_MESSAGE = "No guests found in that file — check it holds the guest list.";
const PASSWORD_MESSAGE =
  "That workbook is password-protected. Remove the password, or export it as CSV, and try again.";
const NUMBERS_MESSAGE =
  "That is an Apple Numbers file, which we cannot read yet. In Numbers, export it as Excel (.xlsx) or CSV and try again.";
const EXTRA_SHEETS_MESSAGE =
  "This file has more than one sheet with guests — only the first was read. Import the other sheets separately.";
const CUT_MESSAGE =
  "Some columns or very long cells were cut to fit — check the imported rows.";

/** Zip central directory: names + expansion bound, pre-inflation. */
function readZipDirectory(bytes: Uint8Array): string[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  const floor = Math.max(0, bytes.length - 22 - 65_536);
  for (let i = bytes.length - 22; i >= floor; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error(DAMAGED_MESSAGE);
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
  const names: string[] = [];
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let expanded = 0;
  let cursor = cdOffset;
  for (let n = 0; n < entries; n++) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error(DAMAGED_MESSAGE);
    }
    const uncompressed = view.getUint32(cursor + 24, true);
    if (uncompressed === 0xffffffff) {
      throw new Error("Guest file expands too large to import safely.");
    }
    expanded += uncompressed;
    if (expanded > MAX_ZIP_EXPANDED_BYTES) {
      throw new Error("Guest file expands too large to import safely.");
    }
    const nameLength = view.getUint16(cursor + 28, true);
    names.push(decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength)));
    cursor +=
      46 +
      nameLength +
      view.getUint16(cursor + 30, true) +
      view.getUint16(cursor + 32, true);
  }
  return names;
}

/** A seats cell readable as a count ("3", "+1", "3.0", "3 people"). */
function readableCount(cell: string): string | null {
  const text = normaliseDigits(cell).trim();
  if (!text) return "";
  const plain = text.match(/^(\+?\d{1,3})(?:\.0+)?$/);
  if (plain) return plain[1];
  if (new RegExp(`^\\d{1,3}\\s*${COUNT_WORDS}$`, "i").test(text)) return text;
  return null;
}

/** Name cell: strip the spreadsheet text-marker apostrophe; a
 * formula-shaped name is kept as data but warned, never silent. */
function cleanNameCell(raw: string): { name: string; warning: string | null } {
  let name = raw.trim();
  if (/^'[=+@-]/.test(name)) name = name.slice(1);
  const warning = /^[=+@]/.test(name) || /^[-+][^0-9\s]/.test(name)
    ? "This name looks like a spreadsheet formula — check it before saving."
    : null;
  return { name, warning };
}

function cleanPhoneCell(raw: string): string | null {
  const phone = normaliseDigits(raw).trim().replace(/^'/, "").replace(/[\s-]/g, "");
  return phone || null;
}

/** Grid -> rows, shared by workbook / delimited / pasted-header
 * paths. Header-mapped, else positional. Data rows with no name
 * stay as warning rows. */
function gridToRows(rawGrid: string[][]): { rows: ParsedGuestRow[]; cut: boolean } {
  let cut = false;
  const grid = rawGrid.map((rawRow) => {
    if (rawRow.slice(MAX_GUEST_COLUMNS).some((c) => c.trim())) cut = true;
    return rawRow.slice(0, MAX_GUEST_COLUMNS).map((cell) => {
      if (cell.length > MAX_CELL_CHARS) cut = true;
      return cell.slice(0, MAX_CELL_CHARS);
    });
  });
  const header = findGuestHeader(grid);
  const rows: ParsedGuestRow[] = [];
  for (let i = header ? header.index + 1 : 0; i < grid.length; i++) {
    const row = grid[i];
    if (row.every((c) => !c.trim())) continue;
    const cellOf = (field: GuestField): string => {
      if (!header) return "";
      const at = header.fields.indexOf(field);
      return at >= 0 ? (row[at] ?? "").trim() : "";
    };
    let rawName: string, count: string, phone: string | null, group: string | null;
    let seatsWarning: string | null = null;
    if (header) {
      rawName = cellOf("name") || [cellOf("first"), cellOf("last")].filter(Boolean).join(" ");
      const read = readableCount(cellOf("seats"));
      if (read === null) {
        count = "";
        seatsWarning = "The seats value could not be read — counted as 1 seat.";
      } else count = read;
      phone = cleanPhoneCell(cellOf("phone"));
      group = cellOf("group") || cellOf("company") || null;
    } else {
      rawName = (row[0] ?? "").trim();
      const read = readableCount(row[1] ?? "");
      count = read ?? "";
      phone = null;
      group = read === null ? (row[1] ?? "").trim() || null : null;
      for (const cell of row.slice(2)) {
        const text = cell.trim();
        if (!text) continue;
        if (/^\+?\d[\d\s-]{5,}\d$/.test(normaliseDigits(text))) {
          phone = phone ?? cleanPhoneCell(text);
        } else if (!group && !text.includes("@")) {
          group = text;
        }
      }
    }
    const { name, warning: formulaWarning } = cleanNameCell(rawName);
    if (!name) {
      rows.push({
        name: "", partySize: 1, group, phone,
        warning: "Could not read a name from this line.",
        source: row.filter((c) => c.trim()).join(", "),
      });
      continue;
    }
    // A separator inside a name CELL is data ("Ali, Mona"), not a
    // segment break — shield it from the text parser, then restore.
    const shielded = name.replace(/[,;|\t]/g, "\u0001");
    const parsed = parseGuestListText(count ? `${shielded}, ${count}` : shielded);
    const first = parsed[0];
    if (!first) continue;
    first.name = first.name.replace(/\u0001/g, ",");
    const extra = [formulaWarning, seatsWarning].filter(Boolean).join(" ");
    rows.push({
      ...first,
      phone: phone ?? first.phone,
      group: group ?? first.group,
      warning: [first.warning, extra].filter(Boolean).join(" ") || null,
      source: row.filter((c) => c.trim()).join(", "),
    });
  }
  return { rows, cut };
}

function finishRows(rows: ParsedGuestRow[], warnings: string[]): ParsedGuestRow[] {
  if (rows.length === 0) throw new Error(NO_GUESTS_MESSAGE);
  if (rows.length > MAX_GUEST_ROWS) throw new Error(TOO_MANY_ROWS_MESSAGE);
  for (const warning of warnings) attachWarning(rows, warning);
  warnDuplicates(rows);
  return rows;
}

/** Workbook path: first sheet holding data; others warn. */
async function parseWorkbook(buffer: ArrayBuffer): Promise<ParsedGuestRow[]> {
  const XLSX = await import("xlsx");
  let workbook;
  try {
    workbook = XLSX.read(buffer, {
      type: "array",
      // One row past the cap so overflow is detected, not truncated.
      sheetRows: MAX_GUEST_ROWS + 1,
      cellFormula: false,
      cellHTML: false,
      cellStyles: false,
      cellDates: false,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    throw new Error(/password/i.test(message) ? PASSWORD_MESSAGE : DAMAGED_MESSAGE);
  }
  let chosen: string[][] | null = null;
  let extraSheets = false;
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
    const grid = aoa.map((rawRow) =>
      (Array.isArray(rawRow) ? rawRow : []).map((cell) =>
        typeof cell === "number" && Number.isInteger(cell)
          ? String(cell)
          : String(cell ?? ""),
      ),
    );
    if (!grid.some((row) => row.some((c) => c.trim()))) continue;
    if (chosen) extraSheets = true;
    else chosen = grid;
  }
  if (!chosen) throw new Error(NO_GUESTS_MESSAGE);
  if (chosen.length > MAX_GUEST_ROWS) throw new Error(TOO_MANY_ROWS_MESSAGE);
  const { rows, cut } = gridToRows(chosen);
  const warnings = [
    ...(extraSheets ? [EXTRA_SHEETS_MESSAGE] : []),
    ...(cut ? [CUT_MESSAGE] : []),
  ];
  return finishRows(rows, warnings);
}

/** Text path: delimited grid, else one-guest-per-line. */
function parseTextFile(text: string): ParsedGuestRow[] {
  if (!text.trim()) throw new Error(NO_GUESTS_MESSAGE);
  const trimmed = text.replace(/^\uFEFF/, "").trimStart();
  // Markup and JSON are not guest lists, however they are named.
  if (trimmed.startsWith("<") || trimmed.startsWith("{") || trimmed.startsWith("[")) {
    throw new Error(UNSUPPORTED_MESSAGE);
  }
  const delimited = parseDelimitedText(text, MAX_GUEST_ROWS + 1);
  if (!delimited) {
    if (text.split(/\r\n|\r|\n/).filter((l) => l.trim()).length > MAX_GUEST_ROWS) {
      throw new Error(TOO_MANY_ROWS_MESSAGE);
    }
    const rows = parseGuestListText(text);
    if (rows.length === 0) throw new Error(NO_GUESTS_MESSAGE);
    return rows;
  }
  if (delimited.grid.length > MAX_GUEST_ROWS + 1) {
    throw new Error(TOO_MANY_ROWS_MESSAGE);
  }
  const { rows, cut } = gridToRows(delimited.grid);
  return finishRows(rows, cut || delimited.cutColumns ? [CUT_MESSAGE] : []);
}

/** Parse a guest-list file by content, never by name. Numbers,
 * PDF, photos, markup, password and damaged files refuse by name. */
export async function parseGuestListExcel(
  buffer: ArrayBuffer,
): Promise<ParsedGuestRow[]> {
  if (buffer.byteLength === 0) throw new Error("Guest file is empty.");
  if (buffer.byteLength > MAX_GUEST_FILE_BYTES) {
    throw new Error(
      `Guest file is too large: ${buffer.byteLength} bytes (limit ${MAX_GUEST_FILE_BYTES}).`,
    );
  }
  const bytes = new Uint8Array(buffer);
  const startsWith = (...magic: number[]) =>
    magic.every((b, i) => bytes[i] === b);
  if (startsWith(0x50, 0x4b, 0x03, 0x04)) {
    const entries = readZipDirectory(bytes);
    const isNumbers = entries.some(
      (n) => n.startsWith("Index/") || n.startsWith("Metadata/") || n.endsWith(".iwa"),
    );
    if (isNumbers) throw new Error(NUMBERS_MESSAGE);
    const isWorkbook = entries.some(
      (n) =>
        n.startsWith("xl/") ||
        n === "content.xml" ||
        n === "mimetype" ||
        n.startsWith("META-INF/"),
    );
    if (!isWorkbook) throw new Error(UNSUPPORTED_MESSAGE);
    return parseWorkbook(buffer);
  }
  if (startsWith(0xd0, 0xcf, 0x11, 0xe0)) {
    // Encrypted OOXML and legacy .xls share the OLE container; the
    // EncryptionInfo stream (UTF-16LE name) names the password case.
    const label = "EncryptionInfo";
    const needle = new Uint8Array(label.length * 2);
    for (let i = 0; i < label.length; i++) needle[i * 2] = label.charCodeAt(i);
    const scan = bytes.subarray(0, 262_144);
    const hasEncryption = scan.some((_, i) =>
      needle.every((b, j) => scan[i + j] === b),
    );
    if (hasEncryption) throw new Error(PASSWORD_MESSAGE);
    return parseWorkbook(buffer);
  }
  if (startsWith(0x25, 0x50, 0x44, 0x46)) {
    throw new Error(
      "That is a PDF file, not a guest list. Export the list as a spreadsheet or CSV and try again.",
    );
  }
  if (
    startsWith(0x89, 0x50, 0x4e, 0x47) ||
    startsWith(0xff, 0xd8, 0xff) ||
    startsWith(0x47, 0x49, 0x46, 0x38)
  ) {
    throw new Error(
      "That is a photo, not a guest list. Choose a spreadsheet, CSV or text file instead.",
    );
  }
  const text = decodeGuestText(bytes);
  if (text === null) throw new Error(UNSUPPORTED_MESSAGE);
  return parseTextFile(text);
}
