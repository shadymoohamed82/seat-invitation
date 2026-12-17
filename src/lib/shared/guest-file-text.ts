/**
 * Guest-file text decoding + delimited-text reading (all-inputs
 * slice B). Pure leaf beside parse-guest-list: no imports, so the
 * client bundle pays nothing for it until a file is chosen.
 *
 * Why not SheetJS for CSV/TSV/TXT? SheetJS reads text bytes as a
 * legacy code page, so a UTF-8 Arabic CSV with no BOM — exactly
 * what Google Sheets exports — opened as mojibake, and it turns
 * "01012345678" into a number, eating the phone's leading zero.
 * Text files are therefore decoded here, deliberately:
 *   BOM (UTF-8 / UTF-16LE / UTF-16BE / UTF-32) wins;
 *   NUL pattern detects BOM-less UTF-16 (Excel "Unicode text");
 *   strict UTF-8 next (the Google Sheets / modern Excel shape);
 *   legacy bytes fall to windows-1256 when they read as Arabic
 *   (old Excel on Arabic Windows) and windows-1252 otherwise.
 * Double-encoded UTF-8 mojibake (saved through a legacy code page
 * twice) is repaired only when the repair is provably clean.
 * Delimited reading is RFC-4180-shaped: quoted fields, quoted
 * newlines, doubled quotes, CRLF / CR / LF, an Excel `sep=` first
 * line, and delimiter sniffing across comma / semicolon (the
 * Arabic-locale Excel export) / tab / pipe. Cells stay strings —
 * nothing is evaluated, so a formula-shaped cell is data the
 * caller warns about, never code that runs. The header vocabulary
 * lives here too: it is file-shape knowledge, shared by the file
 * and pasted-header paths in parse-guest-list.
 */
import { normaliseDigits } from "./normalise-digits";

/** Shared refusal wording (translated at render, known-messages). */
export const TOO_MANY_ROWS_MESSAGE =
  "Guest file has too many rows (limit 10,000). Split the list and import in parts.";

const MOJIBAKE_HINT = /(?:Ã|Ø|Ù|Â|â€)[\u0080-\u00FF]/g;

function suspiciousCount(text: string): number {
  return text.match(MOJIBAKE_HINT)?.length ?? 0;
}

/** Reverse windows-1252: char -> byte, built from the decoder
 * itself so the table can never drift from the platform's. */
let cp1252Reverse: Map<string, number> | null = null;
function encodeCp1252(text: string): Uint8Array | null {
  if (!cp1252Reverse) {
    cp1252Reverse = new Map();
    const dec = new TextDecoder("windows-1252");
    for (let b = 0; b < 256; b++) {
      const ch = dec.decode(new Uint8Array([b]));
      if (!cp1252Reverse.has(ch)) cp1252Reverse.set(ch, b);
    }
  }
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const b = cp1252Reverse.get(text[i]);
    if (b === undefined) return null;
    out[i] = b;
  }
  return out;
}

/** Repair double-encoded UTF-8, only on proof: enough mojibake
 * hints, every char maps back to a byte, the bytes are strict
 * UTF-8, and the result carries fewer hints than the input. A
 * genuine "Ø" in a name never meets all four. */
function repairMojibake(text: string): string {
  const before = suspiciousCount(text);
  if (before < 2) return text;
  const bytes = encodeCp1252(text);
  if (!bytes) return text;
  try {
    const repaired = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return suspiciousCount(repaired) < before ? repaired : text;
  } catch {
    return text;
  }
}

function decodeUtf32(bytes: Uint8Array, littleEndian: boolean): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let out = "";
  for (let i = 4; i + 4 <= bytes.length; i += 4) {
    const cp = view.getUint32(i, littleEndian);
    if (cp <= 0x10ffff) out += String.fromCodePoint(cp);
  }
  return out;
}

/** BOM-less UTF-16 by NUL pattern (Excel "Unicode text" saves
 * UTF-16LE, sometimes stripped of its BOM by a mail client). */
function sniffUtf16(bytes: Uint8Array): "utf-16le" | "utf-16be" | null {
  const sample = Math.min(bytes.length, 1024);
  if (sample < 4) return null;
  let evenZero = 0;
  let oddZero = 0;
  let pairs = 0;
  for (let i = 0; i + 1 < sample; i += 2) {
    pairs++;
    if (bytes[i] === 0) evenZero++;
    if (bytes[i + 1] === 0) oddZero++;
  }
  if (oddZero > pairs * 0.6 && evenZero < pairs * 0.1) return "utf-16le";
  if (evenZero > pairs * 0.6 && oddZero < pairs * 0.1) return "utf-16be";
  return null;
}

/**
 * Decode a guest file's bytes as text, or null when the bytes are
 * not text at all (binary the caller refuses by name). Never
 * guesses a legacy code page when strict UTF-8 already reads.
 */
export function decodeGuestText(bytes: Uint8Array): string | null {
  if (bytes.length >= 4) {
    const [a, b, c, d] = bytes;
    if (a === 0xff && b === 0xfe && c === 0x00 && d === 0x00) {
      return decodeUtf32(bytes, true);
    }
    if (a === 0x00 && b === 0x00 && c === 0xfe && d === 0xff) {
      return decodeUtf32(bytes, false);
    }
  }
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return repairMojibake(new TextDecoder("utf-8").decode(bytes.subarray(3)));
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  }
  const utf16 = sniffUtf16(bytes);
  if (utf16) return new TextDecoder(utf16).decode(bytes);
  // Any remaining NUL means binary, not a guest list.
  if (bytes.includes(0)) return null;
  try {
    return repairMojibake(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
  } catch {
    // Legacy bytes: Arabic legacy (windows-1256) when the bytes
    // read as Arabic words, Western legacy (windows-1252) when
    // they do not — a lone accented letter is not Arabic text.
    const arabic = new TextDecoder("windows-1256").decode(bytes);
    const arabicLetters = arabic.match(/[\u0621-\u064A]/g)?.length ?? 0;
    return arabicLetters >= 2
      ? arabic
      : new TextDecoder("windows-1252").decode(bytes);
  }
}

export interface DelimitedGrid {
  grid: string[][];
  /** True when a row carried more columns than the bound kept. */
  cutColumns: boolean;
}

const DELIMITERS = [",", ";", "\t", "|"] as const;
const MAX_PARSED_COLUMNS = 64;

/** Count a delimiter outside quotes on one line. */
function countOutsideQuotes(line: string, delimiter: string): number {
  let count = 0;
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (ch === delimiter && !quoted) count++;
  }
  return count;
}

function sniffDelimiter(lines: string[]): string | null {
  let best: string | null = null;
  let bestScore = 0;
  for (const delimiter of DELIMITERS) {
    const counts = lines.map((l) => countOutsideQuotes(l, delimiter));
    const present = counts.filter((c) => c > 0);
    if (present.length === 0) continue;
    // Reward presence on many lines and a consistent column count;
    // a delimiter inside one name ("Ali, Mona" in a txt list) must
    // not outvote the real separator on every other line.
    const score = present.length * 100 + Math.min(...present);
    if (score > bestScore) {
      bestScore = score;
      best = delimiter;
    }
  }
  return best;
}

/**
 * Read delimited text into a string grid, or null when no
 * delimiter structure exists (a plain one-guest-per-line list the
 * caller reads as text). Throws the shared too-many-rows refusal
 * past `maxRows` instead of materialising an unbounded grid.
 */
export function parseDelimitedText(
  text: string,
  maxRows: number,
): DelimitedGrid | null {
  let body = text.replace(/^\uFEFF/, "");
  let forced: string | null = null;
  const sep = body.match(/^sep=(.)\r\n|^sep=(.)\r|^sep=(.)\n/i);
  if (sep) {
    forced = sep[1] ?? sep[2] ?? sep[3];
    body = body.slice(sep[0].length);
  }
  const sampleLines = body
    .split(/\r\n|\r|\n/)
    .filter((l) => l.trim())
    .slice(0, 10);
  const delimiter = forced ?? sniffDelimiter(sampleLines);
  if (!delimiter) return null;

  const grid: string[][] = [];
  let cutColumns = false;
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let cellStarted = false;
  const pushCell = () => {
    if (row.length < MAX_PARSED_COLUMNS) row.push(cell);
    else if (cell.trim()) cutColumns = true;
    cell = "";
    cellStarted = false;
  };
  const pushRow = () => {
    pushCell();
    grid.push(row);
    row = [];
    if (grid.length > maxRows) throw new Error(TOO_MANY_ROWS_MESSAGE);
  };
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"') {
        if (body[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && !cellStarted) {
      quoted = true;
      cellStarted = true;
    } else if (ch === delimiter) {
      pushCell();
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && body[i + 1] === "\n") i++;
      pushRow();
    } else {
      cell += ch;
      if (ch.trim()) cellStarted = true;
    }
  }
  if (cellStarted || cell || row.length > 0) pushRow();
  return { grid, cutColumns };
}

/**
 * Column headers the import understands, English and Arabic. Hosts
 * bring the sheet they already have (family wedding list phone-first,
 * company sheet with first/last + email + company, conference export)
 * — columns are read by header name in any order, never by position
 * alone. Unmapped/known-but-unused columns (email, meal, hall, note,
 * status, table) are ignored, never folded into the group label.
 * Meal/hall values are NOT imported yet: the review/save path has no
 * field for them today (named leftover in docs/worlds-forgotten-details.md).
 */
export type GuestField = "name" | "first" | "last" | "seats" | "phone" | "group" | "company" | "ignore";
const HEADER_FIELDS: Record<string, GuestField> = {};
function mapHeaders(field: GuestField, names: string[]): void {
  for (const n of names) HEADER_FIELDS[n] = field;
}
mapHeaders("name", ["name", "guest", "guest name", "full name", "attendee", "الاسم", "اسم الضيف", "الضيف", "اسم المدعو", "المدعو"]);
mapHeaders("first", ["first", "first name", "given name", "الاسم الاول", "الاسم الأول"]);
mapHeaders("last", ["last", "last name", "surname", "family name", "اسم العائلة", "اللقب"]);
mapHeaders("seats", ["seats", "seat", "party size", "guests", "count", "quantity", "عدد الأفراد", "عدد الافراد", "العدد", "المقاعد", "عدد المقاعد", "عدد الضيوف", "الأفراد", "الافراد"]);
mapHeaders("phone", ["phone", "mobile", "cell", "whatsapp", "telephone", "phone number", "mobile number", "رقم الهاتف", "الهاتف", "الموبايل", "رقم الموبايل", "واتساب", "رقم الواتساب", "الجوال", "رقم الجوال"]);
mapHeaders("group", ["group", "category", "side", "tag", "المجموعة", "الفئة", "التصنيف", "الجهة"]);
mapHeaders("company", ["company", "organization", "organisation", "org", "الشركة", "المؤسسة", "جهة العمل"]);
mapHeaders("ignore", ["email", "e mail", "email address", "البريد الإلكتروني", "البريد الالكتروني", "الإيميل", "الايميل", "meal", "الوجبة", "hall", "القاعة", "note", "notes", "الملاحظات", "ملاحظة", "status", "rsvp", "response", "الحالة", "table", "الطاولة", "الترابيزة", "seat number", "رقم المقعد", "title", "المسمى الوظيفي", "الوظيفة"]);

function headerField(cell: string): GuestField | null {
  const key = normaliseDigits(cell).toLowerCase()
    .replace(/[\u0640\u064B-\u0652]/g, "")
    .replace(/[_\-./]+/g, " ").replace(/\s+/g, " ").trim();
  return HEADER_FIELDS[key] ?? null;
}

/** The header row within the first rows (a title row above it is not
 * a guest), or null for a headerless sheet read positionally. A row
 * qualifies only when it names the guest column (name or first). */
export function findGuestHeader(rows: string[][]): { index: number; fields: (GuestField | null)[] } | null {
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    const fields = rows[i].map(headerField);
    if (fields.includes("name") || fields.includes("first")) return { index: i, fields };
  }
  return null;
}

