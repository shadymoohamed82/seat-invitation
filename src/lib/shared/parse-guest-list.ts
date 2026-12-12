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

/** Parse an Excel file (first sheet, first column = name, optional second column = seats). */
export async function parseGuestListExcel(
  buffer: ArrayBuffer,
): Promise<ParsedGuestRow[]> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return [];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
  });
  const rows: ParsedGuestRow[] = [];
  for (const row of aoa) {
    if (!Array.isArray(row) || row.length === 0) continue;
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
