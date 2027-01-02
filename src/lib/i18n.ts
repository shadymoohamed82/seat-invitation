/**
 * Bilingual UI - server + test entry point (S-16 / S3 split).
 *
 * This module statically imports BOTH dictionaries, so it belongs
 * to the SERVER bundle (and to tests) only: every server page calls
 * getDict(lang) synchronously, and the dictionary tests read dicts
 * directly. Client code must import from "@/lib/i18n-client"
 * instead - it carries the same helpers (re-exported from
 * ./i18n-core) but loads each language's dict as its own chunk, so
 * a first load ships one language, not both. Importing this module
 * from a client component would silently re-bundle both dicts.
 *
 * DO NOT APPEND KEYS HERE: the dictionary strings live in
 * ./i18n/en.ts + ./i18n/ar.ts now. Append a new key to BOTH files
 * (same key, both languages) - this file only re-exports them.
 * Rebuilding this file from the remote head would wipe every
 * unpushed key appended since; the split pieces are the source of
 * truth for the dictionary.
 *
 * S-16 FIX (dicts split-brain): this file used to do BOTH a named
 * import of { dicts, registerDict } AND `export *` from
 * ./i18n-core. Under vitest's SSR transform those two references
 * resolved to TWO instances of i18n-core - the named import's
 * dicts was registered (en+ar) while the `export *` helpers read
 * an empty dicts, so formatSeatCount/formatGuestCount/
 * formatRulesCount threw "Cannot read properties of undefined".
 * There is now exactly ONE reference to ./i18n-core in this file:
 * a single static import, re-exported by name below. A helper
 * added to i18n-core must be added to BOTH lists here (and in
 * i18n-client.ts) - the i18n-split test pins the export sets.
 */
import { en } from "./i18n/en";
import { ar } from "./i18n/ar";
import {
  LANG_COOKIE,
  dicts,
  registerDict,
  DRAW_FAILED_NOTICE_EN,
  dirOf,
  parseLang,
  VENUE_I18N,
  DEMO_EVENT_ID_UI,
  demoEventName,
  formatCount,
  venueName,
  venueCity,
  venueTagline,
  mealDisplayName,
  mealOptionsLine,
  formatEventDate,
  formatEventTime,
  formatEventDateTime,
  formatShortDate,
  formatSeatCount,
  formatRulesCount,
  formatNeedsCount,
  seatNoun,
  guestNoun,
  formatTableCount,
  formatGuestCount,
  venueLine,
  countSeats,
  countCheckins,
  seatDisplayLabel,
  guestStatusLabel,
  featureLabel,
  translateKnownMessage,
} from "./i18n-core";
import { formatPartyEcho, formatPartyPeople, formatDaysToGo } from "./i18n-party";
import type { Lang, Dict } from "./i18n-core";

export {
  LANG_COOKIE,
  dicts,
  registerDict,
  DRAW_FAILED_NOTICE_EN,
  dirOf,
  parseLang,
  VENUE_I18N,
  DEMO_EVENT_ID_UI,
  demoEventName,
  formatCount,
  venueName,
  venueCity,
  venueTagline,
  mealDisplayName,
  mealOptionsLine,
  formatEventDate,
  formatEventTime,
  formatEventDateTime,
  formatShortDate,
  formatSeatCount,
  formatRulesCount,
  formatNeedsCount,
  seatNoun,
  guestNoun,
  formatTableCount,
  formatGuestCount,
  venueLine,
  countSeats,
  countCheckins,
  formatPartyEcho,
  formatPartyPeople,
  formatDaysToGo,
  seatDisplayLabel,
  guestStatusLabel,
  featureLabel,
  translateKnownMessage,
};
export type { Lang, Dict };

// The server registers both dictionaries at import, so getDict and
// the count/plural helpers (which read dicts[lang]) work
// synchronously here, exactly as before the split.
registerDict("en", en);
registerDict("ar", ar);

export function getDict(lang: Lang): Dict {
  return dicts[lang] ?? dicts.en;
}
