/**
 * /home division — pure leaf (Details Wave 2, Slice 4).
 *
 * The search half of the Upcoming | Finished division: an
 * Arabic-tolerant text match over an event's name, hall name and
 * date, consistent with the guest-search rules (audit Screen F):
 * ة/ه, ي/ى, hamza forms (إ أ آ → ا, ؤ → و, ئ → ي), diacritics and
 * tatweel forgiven, Arabic-Indic digits read as Western digits,
 * Latin case-insensitive, query tokens ANDed. No library: a host
 * lists tens of events, not thousands — own small code wins.
 *
 * Client-safe: no server imports, so HomeDivision (client) and
 * the page (server, building each card's search text) share the
 * one definition.
 */

/** Forgiving normal form for search text and queries alike. */
export function normalizeSearchText(text: string): string {
  return text
    .replace(/[ً-ٰٟ]/g, "") // diacritics (harakat, shadda…)
    .replace(/ـ/g, "") // tatweel
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * One card's searchable text: host-typed name and hall name as
 * typed, plus the event's calendar date as written (YYYY-MM-DD,
 * so "2027" and "2027-03" both find it). Never a secret, never a
 * guest name — the home search finds events, not people.
 */
export function homeEventSearchText(event: {
  name: string;
  venueName: string | null;
  date: string;
  clientLabel?: string | null;
}): string {
  const day = event.date.slice(0, 10);
  return normalizeSearchText(
    [event.name, event.venueName ?? "", day, event.clientLabel ?? ""].join(" "),
  );
}

/**
 * Does a card's search text match the query? Every query token
 * must appear (AND); an empty query matches everything. The
 * haystack is normalised here too, so callers may pass raw text.
 */
export function matchesSearchText(searchText: string, query: string): boolean {
  const tokens = normalizeSearchText(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = normalizeSearchText(searchText);
  return tokens.every((token) => haystack.includes(token));
}
