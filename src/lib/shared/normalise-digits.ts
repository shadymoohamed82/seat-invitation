/**
 * normaliseDigits — shared (row 3 (e), feature boundaries).
 *
 * Arabic-Indic digits (٠-٩) to Latin digits. Promoted here from
 * src/lib/parse-guest-list.ts: the guests parser and the seating
 * venue-description parser both need it, so it belongs in shared
 * with exactly one definition — not in either feature's file.
 * parse-guest-list.ts imports it from here and re-exports it, so
 * its old import path keeps working.
 */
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
