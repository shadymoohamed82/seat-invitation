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
 *   "Family of Omar (4) people"      -> { name: "Family of Omar", partySize: 4 }
 *   "Sara Ali x2" / "Sara Ali - 2"   -> partySize 2
 *   "Mona | VIP"                     -> group "VIP"
 *   "01012345678 Ahmed"              -> phone stripped, name "Ahmed"
 *   "1. Ahmed" / "- Ahmed" / "• Ahmed" -> numbering/bullets stripped
 * Arabic-Indic digits (٠-٩) are converted to Latin digits first.
 */
export interface ParsedGuestRow {
  name: string;
  partySize: number;
  group: string | null;
  /** Non-empty when the row needs the host's attention. */
  warning: string | null;
  /** The original line, for the review screen. */
  source: string;
}

const ARABIC_DIGITS: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
};

export function normaliseDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => ARABIC_DIGITS[d] ?? d);
}

function stripPhones(text: string): string {
  // Long digit runs (7+ digits, optionally spaced/dashed/+-prefixed) are
  // phone numbers, not names. Remove them.
  return text
    .replace(/\+?\d[\d\s-]{6,}\d/g, " ")
    .replace(/\b\d{7,}\b/g, " ");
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
    line = stripPhones(line);

    // Party size: "(4)", "x4", "4 people", ", 4", " - 4", "أفراد 4".
    let partySize = 1;
    const paren = line.match(/\(\s*(\d{1,2})\s*\)/);
    const xCount = line.match(/(?:\bx\s*|,\s*|[-–—]\s*)(\d{1,2})\s*(?:people|persons|أفراد|فرد)?\s*$/i);
    const trailing = line.match(/\b(\d{1,2})\s*(?:people|persons|أفراد|فرد)\b/i);
    const match = paren ?? trailing ?? xCount;
    if (match) {
      partySize = Math.max(1, Math.min(20, parseInt(match[1], 10)));
      line = line.replace(match[0], " ");
    }
    // Remove a leftover trailing comma/dash and collapse whitespace.
    const name = line
      .replace(/[,–—-]+$/, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!name) {
      rows.push({
        name: "",
        partySize: 1,
        group,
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
        warning: "This line is only a number — no name found.",
        source,
      });
      continue;
    }
    if (name.length < 2) {
      rows.push({
        name,
        partySize,
        group,
        warning: "Name looks too short — please check it.",
        source,
      });
      continue;
    }
    rows.push({ name, partySize, group, warning: null, source });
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
  const lines: string[] = [];
  for (const row of aoa) {
    if (!Array.isArray(row) || row.length === 0) continue;
    const name = String(row[0] ?? "").trim();
    if (!name) continue;
    // Skip a header row ("Name" / "الاسم").
    if (/^(name|الاسم|guest|الضيف)$/i.test(name)) continue;
    const count = String(row[1] ?? "").trim();
    lines.push(count ? `${name}, ${count}` : name);
  }
  return parseGuestListText(lines.join("\n"));
}
