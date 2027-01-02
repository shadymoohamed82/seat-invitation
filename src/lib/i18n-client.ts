/**
 * Bilingual UI - client entry point (S-16 / S3 split).
 *
 * Same helpers as "@/lib/i18n" (re-exported from ./i18n-core), but
 * NO dictionary data: each language's dict lives in its own module
 * (./i18n/en, ./i18n/ar) and loads on demand via loadDict, so the
 * first-load client bundle ships one language instead of both.
 * Perf slice 2026-12-19: the ACTIVE language also loads through
 * loadDict (LanguageProvider `use()`s it) - a cacheable static
 * chunk the browser keeps across pages, instead of the full dict
 * serialised into every page's RSC payload (measured 210,460 B of
 * the invitation's 236,302 B HTML; ~25 rps vs the preview API's
 * ~225). The other language loads on toggle intent only
 * (2026-12-23 cost slice), never idle-preloaded for everyone.
 * Every client component must import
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


const cache = new Map<Lang, Dict>();
const promises = new Map<Lang, Promise<Dict>>();

/**
 * Load a language's dict (dynamic import = its own cacheable
 * chunk), cached. The PROMISE identity is stable per language so
 * React `use()` in LanguageProvider never re-suspends on a fresh
 * promise; a rejected load clears itself so a retry can succeed.
 */
export function loadDict(lang: Lang): Promise<Dict> {
  // Stored promise first, forever: minting Promise.resolve(hit) on
  // a cache hit broke the stable-identity contract `use()` relies
  // on and crashed the language toggle after router.refresh()
  // (2026-12-20). The promise created at first load is the one
  // every later caller gets.
  const pending = promises.get(lang);
  if (pending) return pending;
  const hit = cache.get(lang);
  if (hit) {
    const resolved = Promise.resolve(hit);
    promises.set(lang, resolved);
    return resolved;
  }
  const loaded =
    lang === "ar"
      ? import("./i18n/ar").then((m) => m.ar)
      : import("./i18n/en").then((m) => m.en);
  const promise = loaded.then(
    (dict) => {
      cache.set(lang, dict);
      // The count/plural helpers read dicts[lang] - a loaded
      // language is a registered language, on the client as on
      // the server.
      registerDict(lang, dict);
      return dict;
    },
    (err: unknown) => {
      promises.delete(lang);
      throw err;
    },
  );
  promises.set(lang, promise);
  return promise;
}

/** The dict loadDict already fetched, if any (never triggers a load). */
export function getCachedDict(lang: Lang): Dict | undefined {
  return cache.get(lang);
}
