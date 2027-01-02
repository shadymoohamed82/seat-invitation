/**
 * Bilingual UI — English (primary) + Arabic, full RTL.
 *
 * BEST PRACTICE (researched): set `lang` and `dir` on <html> server-side
 * from the active locale (never in a useEffect — that paints LTR then
 * flips), and write spacing/position with Tailwind LOGICAL utilities
 * (ms-/me-/ps-/pe-/text-start), never physical ones (ml-/pl-/text-left).
 * Flex/grid rows flip automatically with dir. Numbers, codes and the QR
 * stay LTR (wrapped in dir="ltr" spans where they sit in Arabic text).
 */

import type { en } from "./i18n/en";
import { HALL_IDENTITIES } from "./shared/hall-identity";

export type Lang = "en" | "ar";

export const LANG_COOKIE = "seat-invitation-lang";

export type Dict = { [K in keyof typeof en]: string };

/**
 * S-16: the dictionary registry the count/plural helpers read
 * (`dicts[lang]` in formatSeatCount, formatGuestCount, countSeats...).
 *
 * The registry is populated, never constructed with data here - the
 * data lives in ./i18n/en + ./i18n/ar and stays out of the client
 * bundle. The server module registers both at import; the client
 * registers the active language from the LanguageProvider's
 * initialDict prop (during its first render, before any child
 * renders) and the other language when loadDict fetches it. A helper
 * called for a language that was never registered is a bug, not a
 * fallback case: the old code had the same shape (a module-level
 * dicts record), only the population moved.
 */
export const dicts = {} as Record<Lang, Dict>;

export function registerDict(lang: Lang, dict: Dict): void {
  dicts[lang] = dict;
}

/**
 * S-16: the three English draw-failure strings, for the one place
 * that must store them in raw English (useNewEventForm.drawHall).
 *
 * The v2.24 (F34) rule stores the notice in English and translates it
 * AT RENDER, so a host who switches language after a failed draw
 * still sees the notice in the new language. The client bundle no
 * longer carries the English dict (that is the point of this split),
 * so the three strings live here as constants instead of dicts.en -
 * pinned to the dictionary by tests/i18n-split-s16.test.ts, so a
 * wording change in the dict fails loudly instead of drifting.
 */
export const DRAW_FAILED_NOTICE_EN = {
  title: "We couldn't draw that hall",
  why: "Check the numbers — the hall may be too big for this version, or the long tables may not fit beside the round ones.",
  next: "Change the numbers below and draw again.",
} as const;

export function dirOf(lang: Lang): "ltr" | "rtl" {
  return lang === "ar" ? "rtl" : "ltr";
}

export function parseLang(value: string | null | undefined): Lang {
  return value === "ar" ? "ar" : "en";
}

/**
 * Venue names, cities and taglines in both languages (v1.2 — P1-3).
 * R2-2: derived from the one hall-identity registry
 * (src/lib/shared/hall-identity.ts) — this table can no longer
 * drift from the seed row or the picker card. A venue id with no
 * registry record (a custom hall) falls back to the stored text —
 * never to a blank. Retired halls keep their entry so an existing
 * event still renders under its own name.
 */
export const VENUE_I18N: Record<
  string,
  { name: Record<Lang, string>; city: Record<Lang, string>; tagline: Record<Lang, string> }
> = Object.fromEntries(
  HALL_IDENTITIES.map((h) => [
    h.id,
    {
      name: { en: h.nameEN, ar: h.nameAR },
      city: { en: h.cityEN, ar: h.cityAR },
      tagline: { en: h.taglineEN, ar: h.taglineAR },
    },
  ]),
);

/**
 * The demo event's display name (v2.6 UI, P2-5): the demo is a product
 * fixture, not a host's event, so in Arabic it carries an Arabic name
 * instead of reading as an English name inside an Arabic UI. Any other
 * event keeps its name exactly as the host typed it.
 */
export const DEMO_EVENT_ID_UI = "demo-meridian-labs-annual-dinner";
export function demoEventName(eventId: string, eventName: string, lang: Lang): string {
  if (eventId === DEMO_EVENT_ID_UI && lang === "ar") {
    return "العشاء السنوي لمختبرات ميريديان";
  }
  return eventName;
}

export function venueName(venue: { id: string; name: string }, lang: Lang): string {
  return VENUE_I18N[venue.id]?.name[lang] ?? venue.name;
}
export function venueCity(venue: { id: string; city: string }, lang: Lang): string {
  return VENUE_I18N[venue.id]?.city[lang] ?? venue.city;
}
export function venueTagline(venue: { id: string; tagline: string }, lang: Lang): string {
  return VENUE_I18N[venue.id]?.tagline[lang] ?? venue.tagline;
}

/**
 * The meal name to show in a locale: the host's Arabic name when the UI
 * is Arabic and the host entered one, otherwise the English name.
 * Used everywhere a meal is shown (invite, QR card, dashboard chips).
 */
export function mealDisplayName(
  mealOptions: string[],
  mealOptionsAr: string[],
  meal: string,
  lang: Lang,
): string {
  if (lang !== "ar") return meal;
  const i = mealOptions.indexOf(meal);
  if (i >= 0 && mealOptionsAr[i]) return mealOptionsAr[i];
  return meal;
}

/**
 * The meal options as one language-pure line (v2.28): each option in
 * the UI language, joined with " · ". The duplicate review used to
 * render "Meat (لحوم)" in BOTH languages — Arabic inside the English
 * UI and English inside the Arabic UI. Every other meal surface
 * already goes through mealDisplayName; this one does now too.
 */
export function mealOptionsLine(
  mealOptions: string[],
  mealOptionsAr: string[],
  lang: Lang,
): string {
  return mealOptions
    .map((m) => mealDisplayName(mealOptions, mealOptionsAr, m, lang))
    .join(" · ");
}

/**
 * Dates and times — ONE format on every screen (v1.3).
 *
 * Before, each screen formatted dates inline: most used the same
 * options, but the home page and check-in used the browser-default
 * locale, so the same event could read differently on two screens.
 * Everything now goes through these two helpers — the format cannot
 * drift again. English: "Friday, March 12, 2027 · 7:00 PM". Arabic:
 * the same shape in ar-EG (Arabic-Indic digits, as the rest of the
 * Arabic UI already uses).
 */
/** Counts in the same digits as the dates beside them. */
export function formatCount(n: number, lang: Lang): string {
  return n.toLocaleString(lang === "ar" ? "ar-EG" : "en-US");
}

export function formatEventDate(date: Date, lang: Lang): string {
  return date.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function formatEventTime(date: Date, lang: Lang): string {
  // Details Wave 1 (audit S4 / Wave 0 §4): hour "numeric", never
  // "2-digit" — the invitation read "07:00 PM" on the homepage,
  // dashboard and guest invitation. "7:00 PM" / "٧:٠٠ م".
  return date.toLocaleTimeString(lang === "ar" ? "ar-EG" : "en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatEventDateTime(date: Date, lang: Lang): string {
  return `${formatEventDate(date, lang)} · ${formatEventTime(date, lang)}`;
}

/**
 * Step 6 (integration round, E P6/P7): the SHORT date a template
 * row shows ("Saved 12 Dec 2026") — the long formatEventDate
 * (weekday + full month) is too long for a list meta line. Same
 * locale rule as the other helpers (ar-EG / en-US).
 */
export function formatShortDate(date: Date, lang: Lang): string {
  return date.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * How a guest count reads on a home card (v1.5 P1-7): "1 guest",
 * "12 guests". Arabic plural rules are not one-form-fits-all — 1 and 2
 * have their own words, 3–10 take the plural, 11+ take the accusative
 * singular — so the words live in the dictionary and this helper picks
 * the right one by the count.
 */
/**
 * Seat / table counts with a real singular (v2.5.1, 5a): a 1-seat hall
 * used to read "1 Seats" — the "{seats} seats" template has no
 * singular. One seat is "1 seat" / "مقعد واحد", one table is
 * "1 table" / "طاولة واحدة".
 */
export function formatSeatCount(seats: number, lang: Lang): string {
  // Details Wave 1 (audit S2): ONE seat-count derivation. This used
  // to special-case only 1, so Arabic read "2 مقعد" / "5 مقعد" here
  // while countSeats said "مقعدان" / "5 مقاعد" on the guest row —
  // the same count, two stories. countSeats owns the forms now.
  return countSeats(seats, lang);
}

/**
 * Rules count with a real singular (Wave 4 D4): "1 rule — 1 hard,
 * 0 soft" / "قاعدة واحدة — 1 ملزمة، 0 تفضيلية", never "1 rules".
 * Same pattern as formatSeatCount — the singular lives in the
 * dictionary (rulesCountOne) and the helper picks it at count 1;
 * 0 and 2+ keep the plural template.
 */
export function formatRulesCount(count: number, hard: number, soft: number, lang: Lang): string {
  const d = dicts[lang];
  const template = count === 1 ? d.rulesCountOne : d.rulesCount;
  return template
    .replace("{count}", String(count))
    .replace("{hard}", String(hard))
    .replace("{soft}", String(soft));
}

/**
 * "Needs you" counts with a real singular (Step 3, C#5): "1 guest
 * hasn't replied" / "ضيف واحد لسه مردّش", never "1 guests". Same
 * pattern as formatRulesCount — the singular lives in the
 * dictionary (needsApprovalsOne et al.) and the helper picks it at
 * count 1; 0 and 2+ keep the plural template.
 *
 * Why a whole singular sentence, not formatGuestCount: that helper
 * returns a bare count phrase ("1 guest" / "ضيف واحد") and the verb
 * after it inflects by count in Arabic — "مستني" for one,
 * "مستنيين" for many — so no single suffix composes correctly in
 * both languages at every count. The dictionary holds both forms.
 */
export function formatNeedsCount(count: number, one: string, many: string): string {
  return count === 1 ? one : many.replace("{count}", String(count));
}

/**
 * The counted noun, singular-aware (v2.5.1, 5a): "1 seats" rendered
 * from several templates, not just the capacity line — the meal-delete
 * warning ("chosen by 1 seats"), the guest-count note ("1 guests"),
 * the VIP explain ("assign 1 seats"). EN: seat/seats, guest/guests.
 * AR: 1 مقعد, 2 مقعدان, 3+ مقاعد. The AR guest-count note carries no
 * guest noun, so guestNoun's AR branch is never rendered (it returns
 * the plural as a safe fallback).
 */
export function seatNoun(n: number, lang: Lang): string {
  if (lang === "ar") return n === 1 ? "مقعد" : n === 2 ? "مقعدان" : "مقاعد";
  return n === 1 ? "seat" : "seats";
}

export function guestNoun(n: number, lang: Lang): string {
  if (lang === "ar") return "ضيوف";
  return n === 1 ? "guest" : "guests";
}

export function formatTableCount(tables: number, lang: Lang): string {
  const d = dicts[lang];
  if (tables === 1) return d.capacityTableOne;
  // Details Wave 1 (audit S2): Arabic table forms by count, same
  // shape as countSeats — dual for 2, plural 3–10, singular 11+.
  // The "{tables} طاولة" template alone read "10 طاولة".
  if (lang === "ar") {
    if (tables === 2) return "طاولتان";
    if (tables >= 3 && tables <= 10) return `${tables} طاولات`;
    if (tables === 0) return "0 طاولات";
    return `${tables} طاولة`;
  }
  return d.capacityTables.replace("{tables}", String(tables));
}

export function formatGuestCount(count: number, lang: Lang): string {
  const d = dicts[lang];
  if (count === 0) return d.guestCountZero;
  if (count === 1) return d.guestCountOne;
  if (count === 2 && lang === "ar") return d.guestCountTwo;
  if (lang === "ar" && count >= 3 && count <= 10) return d.guestCountFew.replace("{count}", String(count));
  if (lang === "ar") return d.guestCountMany.replace("{count}", String(count));
  return d.guestCountMany.replace("{count}", String(count));
}

/**
 * Venue + city on one line (v2.5 B): the " · " separator is dropped
 * when the city is empty — "QA Hall · ·" was a separator with nothing
 * after it. Used everywhere a venue line is shown.
 */
export function venueLine(
  venue: { id: string; name: string; city: string },
  lang: Lang,
): string {
  const city = venueCity(venue, lang).trim();
  return city ? `${venueName(venue, lang)} · ${city}` : venueName(venue, lang);
}

/**
 * Seat and check-in counts with real plurals (v2.5 B): "1 seat" /
 * "2 seats", never "1 Seats"; Arabic uses the dual for 2 ("مقعدان").
 */
export function countSeats(count: number, lang: Lang): string {
  const d = dicts[lang];
  if (lang === "ar") {
    if (count === 1) return "مقعد واحد";
    if (count === 2) return "مقعدان";
    if (count >= 3 && count <= 10) return `${count} ${d.seatMany}`;
    // 0 takes the plural ("0 مقاعد"), 11+ the accusative singular.
    if (count === 0) return `0 ${d.seatMany}`;
    return `${count} مقعداً`;
  }
  return `${count} ${count === 1 ? d.seatOne : d.seatMany}`;
}

export function countCheckins(count: number, lang: Lang): string {
  const d = dicts[lang];
  if (lang === "ar") {
    if (count === 1) return "تسجيل دخول واحد";
    if (count === 2) return "تسجيلا دخول";
    if (count >= 3 && count <= 10) return `${count} ${d.checkinMany}`;
    return `${count} ${d.checkinOne}`;
  }
  return `${count} ${count === 1 ? d.checkinOne : d.checkinMany}`;
}

/**
 * How a booked seat reads to a human: "T-03 · 4" at a round table,
 * "Row C · Seat 12" in a cinema row. Used by the QR card, dashboard
 * and check-in.
 */
export function seatDisplayLabel(
  tableKind: string,
  tableLabel: string,
  seatLabel: string,
  dict: Dict,
): string {
  if (tableKind === "row") return `${dict.row} ${tableLabel} · ${dict.seat} ${seatLabel}`;
  return `${tableLabel} · ${seatLabel}`;
}

/**
 * Guest status, as a human word in the UI language (v1.3.1).
 *
 * The database stores statuses as English codes (INVITED, CONFIRMED,
 * …) and the guests page used to render the raw code as the badge —
 * English in the middle of the Arabic UI. Every code maps to a dict
 * word here; an unknown code falls back to "invited", never to the raw
 * code.
 */
export function guestStatusLabel(status: string, dict: Dict): string {
  switch (status) {
    case "CONFIRMED":
      return dict.confirmed;
    case "DECLINED":
      return dict.declined;
    case "PENDING_APPROVAL":
      return dict.waitingApproval;
    case "ARRIVED":
      return dict.arrived;
    default:
      return dict.invited;
  }
}

/**
 * Hall feature label in the current language (v2.23).
 *
 * The seat map stores features as English geometry labels
 * ("AUCTION", "PERFORMANCE FLOOR") — the map must never render the
 * raw label in the Arabic UI. The three built-in labels reuse the
 * existing stage / dance-floor / entrance keys; the six extra zones
 * have their own feature* keys. An unknown label passes through
 * unchanged (an older or custom feature the dictionary does not know
 * yet renders as-is rather than vanishing).
 */
export function featureLabel(label: string, dict: Dict): string {
  switch (label) {
    case "STAGE":
      return dict.stage;
    case "DANCE FLOOR":
      return dict.danceFloor;
    case "ENTRANCE":
      return dict.entrance;
    case "AUCTION":
      return dict.featureAuction;
    case "SCREEN":
      return dict.featureScreen;
    case "PERFORMANCE FLOOR":
      return dict.featurePerformanceFloor;
    case "TREES":
      return dict.featureTrees;
    case "PATH":
      return dict.featurePath;
    case "COVERED AREA":
      return dict.featureCoveredArea;
    default:
      return label;
  }
}

// translateKnownMessage lives in ./i18n-known-messages (extracted
// verbatim for the file-size ratchet; type-only import there, so no
// cycle) and is re-exported here — the public surface is unchanged.
export { translateKnownMessage } from "./i18n-known-messages";
