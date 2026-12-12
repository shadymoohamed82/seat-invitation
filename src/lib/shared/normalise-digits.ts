/**
 * normaliseDigits — shared (row 3 (e), feature boundaries).
 *
 * Arabic-Indic digits (٠-٩) to Latin digits. Promoted here from
 * the guest-list parser (now src/lib/shared/parse-guest-list.ts,
 * row 4): that parser and the seating venue-description parser both
 * need it, so it belongs in shared with exactly one definition —
 * not in either feature's file.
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
