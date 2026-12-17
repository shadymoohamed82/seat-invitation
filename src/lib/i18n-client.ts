/**
 * Bilingual UI - client entry point (S-16 / S3 split).
 *
 * Same helpers as "@/lib/i18n" (re-exported from ./i18n-core), but
 * NO dictionary data: each language's dict lives in its own module
 * (./i18n/en, ./i18n/ar) and loads on demand via loadDict, so the
 * first-load client bundle ships one language instead of both. The
 * active language arrives with the first render as the
 * LanguageProvider's initialDict prop (serialised in the RSC
 * payload, the same object the server rendered with - no flash, no
 * mismatch); the other language is preloaded after first paint, so
 * the toggle is a cache hit. Every client component must import
 * from here, never from "@/lib/i18n".
 */
// S-16 FIX (dicts split-brain - see ./i18n.ts): exactly ONE
// reference to ./i18n-core in this file: a single static import,
// re-exported by name. `export *` + a named import of the same
// module resolved to two instances of i18n-core under vitest's
// SSR transform, so helpers read an empty dicts.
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


const cache = new Map<Lang, Dict>();

/** Load a language's dict (dynamic import = its own chunk), cached. */
export function loadDict(lang: Lang): Promise<Dict> {
  const hit = cache.get(lang);
  if (hit) return Promise.resolve(hit);
  const loaded =
    lang === "ar"
      ? import("./i18n/ar").then((m) => m.ar)
      : import("./i18n/en").then((m) => m.en);
  return loaded.then((dict) => {
    cache.set(lang, dict);
    // The count/plural helpers read dicts[lang] - a loaded language
    // is a registered language, on the client as on the server.
    registerDict(lang, dict);
    return dict;
  });
}

/** The dict loadDict already fetched, if any (never triggers a load). */
export function getCachedDict(lang: Lang): Dict | undefined {
  return cache.get(lang);
}
