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
 * The venue is a product choice, not user input, so it has fixed
 * translations here. A venue id with no entry falls back to the stored
 * English text — never to a blank.
 */
export const VENUE_I18N: Record<
  string,
  { name: Record<Lang, string>; city: Record<Lang, string>; tagline: Record<Lang, string> }
> = {
  "grand-hall": {
    name: { en: "The Grand Hall", ar: "القاعة الكبرى" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Round tables · Wooden dance floor · White drapery",
      ar: "طاولات مستديرة · حلبة رقص خشبية · ستائر بيضاء",
    },
  },
  "metropolitan-ballroom": {
    name: { en: "Metropolitan Ballroom", ar: "قاعة متروبوليتان" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Black & gold · Chandeliers · Gala",
      ar: "أسود وذهبي · ثريات · حفل رسمي",
    },
  },
  "garden-terrace": {
    name: { en: "The Garden Terrace", ar: "شرفة الحديقة" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Outdoor · Evening · String lights",
      ar: "في الهواء الطلق · مساءً · أضواء معلّقة",
    },
  },
  "gala-hall": {
    name: { en: "Charity Gala", ar: "حفل خيري" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Gala — sponsors at the front, auction at the side",
      ar: "حفل خيري — الرعاة في الأمام، والمزاد على الجنب",
    },
  },
  "cabaret-hall": {
    name: { en: "Cabaret Hall", ar: "قاعة الكباريه" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Cabaret — every table faces the stage",
      ar: "كباريه — كل طاولة بتواجه المسرح",
    },
  },
  "garden-hall": {
    name: { en: "Garden Hall", ar: "قاعة الحديقة" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Garden — clusters under the trees, paths between",
      ar: "حديقة — مجموعات تحت الشجر، وممرات بينها",
    },
  },
  "banquet-hall": {
    name: { en: "Banquet Hall", ar: "قاعة الوليمة" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Banquet — long tables, head table at the front",
      ar: "وليمة — طاولات طويلة، وطاولة رئيسية في الأمام",
    },
  },
  "summit-hall": {
    name: { en: "The Summit Hall", ar: "قاعة القمة" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Straight rows · Main screen · Keynotes",
      ar: "صفوف مستقيمة · شاشة رئيسية · مؤتمرات",
    },
  },
};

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

/**
 * Messages produced in English OUTSIDE the dictionary, translated at
 * render time (v1.3.1).
 *
 * Three producers write plain English strings that used to reach the
 * screen untouched: the guest-list parser (row warnings), the server
 * (skipped-row reasons, general-link registration errors, photo-upload
 * errors) and the photo validator/resizer on the device. Changing
 * those producers to return keys would change their contracts and
 * their tests, so instead this table translates each KNOWN English
 * string to the dict entry that says the same thing — the UI never
 * shows the English original. An unknown string is handled by
 * the wrapper below: in the English UI it is returned as-is (it is already
 * English), but in the Arabic UI it would read as untranslated English, so
 * the generic in-language message is shown instead — the clue itself stays
 * in the server logs. Keep this table in step with the producers: if a
 * producer gains a new message, add its translation here
 * (tests/language-purity.test.ts fails otherwise).
 */
function translateKnown(text: string, dict: Dict): string | null {
  switch (text) {
    // Guest-list parser (src/lib/shared/parse-guest-list.ts).
    case "Could not read a name from this line.":
      return dict.warnNoName;
    case "This line is only a number — no name found.":
      return dict.warnOnlyNumber;
    case "Name looks too short — please check it.":
      return dict.warnShortName;
    case "Party size 0 doesn't make sense — counted as 1 seat.":
      return dict.warnPartyZero;
    case "Party size over 20 — capped at 20 seats.":
      return dict.warnPartyCap;
    case "This name appears more than once — check it isn't the same guest twice.":
      return dict.warnDuplicateName;
    // Guest import, skipped rows (src/app/api/events/[id]/guests/route.ts).
    case "Name is too long — at most 120 characters":
      return dict.guestNameTooLong;
    // Step 4 (integration round): the organizer-profile save
    // (src/lib/organizer-profiles.ts + the sanitize.ts meal
    // schemas). The PUT route returns these zod messages verbatim
    // in `error`, and the profile editor renders them through
    // translateKnownMessage — without a case here the Arabic UI
    // would show the generic error instead of the reason. Count:
    // 15 distinct messages reach the client this way; "Name is too
    // long" above was already covered, the other 14 are new here.
    // The profile name-script messages are the same English
    // sentences as mealNameEnScript / mealNameArScript, so they
    // reuse those entries (the English UI passes them through
    // unchanged via the dict-value guard; the case is what the
    // Arabic UI needs).
    case "The brand colour must be a hex colour like #C9A227":
      return dict.profileColourHex;
    case "That colour is too dark on black — pick a brighter accent":
      return dict.profileColourLow;
    case "The English name must use English letters — Arabic text would show up in the English invitation.":
      return dict.mealNameEnScript;
    case "The Arabic name must use Arabic letters — English text would show up in the Arabic invitation.":
      return dict.mealNameArScript;
    case "Contact is too long — at most 120 characters":
      return dict.profileContactTooLong;
    case "Logo is too large — at most 400,000 characters":
      return dict.profileLogoTooLargeServer;
    case "Logo must be an image data URL":
      return dict.profileLogoNotDataUrl;
    case "That default hall could not be found — pick it from the list.":
      return dict.profileDefaultHallNotFound;
    case "A meal option needs a name":
      return dict.mealOptionNeedsName;
    case "A meal option is too long — at most 40 characters":
      return dict.mealOptionTooLong;
    case "The English meal name must use English letters — Arabic text would show up in the English invitation.":
      return dict.mealOptionEnScript;
    case "An Arabic meal name is too long — at most 40 characters":
      return dict.mealOptionArTooLong;
    case "The Arabic meal name must use Arabic letters — English text would show up in the Arabic invitation.":
      return dict.mealOptionArScript;
    case "Too many meal options (max 8)":
      return dict.mealOptionsTooMany;
    // Step 4, server-side logo gates (src/lib/shared/organizer-logo-server.ts):
    // the dimension / type / unreadable refusals use the editor's
    // own dict sentences verbatim, so the same entries translate
    // them back in both languages.
    case "That logo is too small — at least 256 px on the short side, or it turns blurry.":
      return dict.profileLogoTooSmall;
    case "That logo is too wide or too tall to read as a mark — a square-ish image works best.":
      return dict.profileLogoTooWide;
    case "That file is not an image. Choose a PNG, JPG, WebP or SVG file.":
      return dict.profileLogoWrongType;
    case "That image could not be read. Try another file.":
      return dict.profileLogoUnreadable;
    case "The name is empty or unreadable after removing markup — fix it on the review screen.":
      return dict.skippedNameReason;
    // Demo template-save refusal (POST /api/templates, Wave 1 slice 3):
    // the 400's message becomes the dashboard's inline notice.
    case "Templates cannot be saved from the demo event.":
      return dict.templatesDemoRefusal;
    // General-link registration (src/features/guests/guests.ts).
    case "General link is closed for this event":
      return dict.generalLinkClosedWhy;
    case "This event is full":
      return dict.eventFull;
    case "Event not found":
      return dict.invalidLinkWhy;
    // Venue photo (src/lib/photo.ts, src/app/api/venues/[id]/photo/route.ts).
    case "No photo was uploaded. Choose a JPG, PNG or WebP image.":
      return dict.photoNoUpload;
    case "That file is not a photo. Please choose a JPG, PNG or WebP image.":
    case "That file is not a photo. Please upload a JPG, PNG or WebP image.":
      return dict.photoNotPhoto;
    case "That photo is over 5 MB. Please choose a smaller one.":
      return dict.photoTooBig;
    case "That photo is too big (over 2 MB). Please choose a smaller one.":
      return dict.photoTooBigServer;
    case "Could not process this photo.":
      return dict.photoProcessFailed;
    // Custom venue (v2.3): the description parser + the generator.
    case "That description is too long — at most 500 characters.":
      return dict.venueDescTooLong;
    case "No dance floor fits with this many tables.":
      return dict.noDanceFloorNote;
    // v2.24 (F34): the draw-failure notice itself — the title, the
    // generic why and the action. drawHall stores these in English
    // and the render sites translate them (see translateKnownMessage
    // + StepReview / EventDetails / StepDescribe), so switching
    // language after a failed draw re-translates the notice instead
    // of leaving the English strings on screen.
    case "We couldn't draw that hall":
      return dict.customDrawFailed;
    case "Check the numbers — the hall may be too big for this version, or the long tables may not fit beside the round ones.":
      return dict.customDrawFailedWhy;
    case "Change the numbers below and draw again.":
      return dict.customDrawFailedNext;
    // v2.5 (A1): the hall generator's refusal reasons.
    case "Round tables hold 6 to 12 seats.":
      return dict.hallRoundSeats;
    case "Long tables hold 8 to 20 seats.":
      return dict.hallLongSeats;
    case "VIP tables must be between 0 and 4.":
      return dict.hallVipRange;
    case "Dance floor must be on or off.":
      return dict.hallDanceFloorBool;
    case "A hall needs at least one table.":
      return dict.hallNeedsTable;
    case "There are more VIP tables than round tables.":
      return dict.hallVipMore;
    case "Long tables do not fit beside 17 or more round tables — the five columns fill the room. Use 16 round tables or fewer, or drop the long tables.":
      return dict.hallLongNoFit17;
    case "Only one long table fits beside 9 to 16 round tables — it lies along the bottom of the hall. Use 8 round tables or fewer for more long tables, or keep just one.":
      return dict.hallLongOneOnly;
    case "Seat and meal changes closed at the venue-numbers deadline — ask the host to change them for you":
      return dict.frozenChange;
    case "That table holds a guest you must not sit with — please pick another table, or ask the host":
      return dict.keepApartRefusal;
    case "That seat is kept free for a guest who asked for step-free access — please pick another seat":
      return dict.accessibleHeld;
    case "That recovery code does not match this event — check it and try again, or ask the deputy for the host link.":
      return dict.recoveryCodeWrong;
    case "That meal is not on this event's menu — please choose one of the listed meals.":
      return dict.mealNotOnMenu;
    case "The photo did not show any tables clearly — try a photo taken from the entrance, with the whole room in one shot, or describe the hall instead.":
      return dict.visionUnavailable;
    case "That photo could not be read — choose a JPG, PNG or WebP image.":
      return dict.photoNotPhoto;
    case "No invitation matches those details — check the name and entry code, or ask the host for your link.":
      return dict.resendNoMatch;
    case "Those long tables are too tall to stack two on one side — use fewer seats per long table (18 or fewer fits two per side), or fewer long tables.":
      return dict.hallLongTooTall;
    // v2.28: the new validateHallSpec reasons.
    case "Those long tables are too tall to stand four rows deep — use 8 seats per long table (four rows of 10-seat tables do not fit), or fewer long tables.":
      return dict.hallLongTooTallFourRows;
    case "Those long tables are too tall to stack three or more on one side — use fewer seats per long table, or fewer long tables.":
      return dict.hallLongTooTallThree;
    case "Square tables hold 4 to 8 seats.":
      return dict.hallSquareSeats;
    case "Oval tables hold 6 to 10 seats.":
      return dict.hallOvalSeats;
    case "Oval tables need room to breathe — with ovals in the hall, 15 tables fit at most (3 columns). Use fewer tables, or drop the ovals.":
      return dict.hallOvalBreathe;
    case "Long tables hold 8 to 20 seats, an even number.":
      return dict.hallLongSeatsEven;
    // v2.24 (small fixes): the head-table / table-group / clearing
    // refusal reasons — exact validateHallSpec strings.
    case "A head table leaves room for 20 round tables at most — use fewer round tables, or drop the head table.":
      return dict.hallHeadMax;
    case "A head table holds 8 to 20 seats.":
      return dict.hallHeadSeats;
    case "Table groups must list at least one group.":
      return dict.hallGroupEmpty;
    case "Each table group must hold 1 to 30 tables.":
      return dict.hallGroupCount;
    case "A dance-floor clearing needs a dance floor — turn the dance floor on first.":
      return dict.hallClearingNeedsFloor;
    case "The centre clearing fits halls of 9 to 12 round tables — with 8 or fewer the dance floor already fits, and with 13 or more the room is too full to clear.":
      return dict.hallClearingRange;
    default:
      // v2.5 (A1): three refusal reasons carry numbers baked in —
      // match them by shape and rebuild from the dictionary, so the
      // Arabic UI shows Arabic instead of the English sentence.
      const roundRange = text.match(
        /^Round tables must be between 0 and (\d+)\.$/,
      );
      if (roundRange) {
        return dict.hallRoundRange.replace("{max}", roundRange[1]);
      }
      const longRange = text.match(/^Long tables must be 0 to (\d+)\.$/);
      if (longRange) {
        return dict.hallLongRange.replace("{max}", longRange[1]);
      }
      const squareRange = text.match(
        /^Square tables must be between 0 and (\d+)\.$/,
      );
      if (squareRange) {
        return dict.hallSquareRange.replace("{max}", squareRange[1]);
      }
      const ovalRange = text.match(
        /^Oval tables must be between 0 and (\d+)\.$/,
      );
      if (ovalRange) {
        return dict.hallOvalRange.replace("{max}", ovalRange[1]);
      }
      // v2.28: the per-table seat limit — "Table T-01 must hold 4
      // to 8 seats." The label is data (same in both languages);
      // the numbers are rebuilt from the dictionary.
      const tableSeats = text.match(
        /^Table (.+) must hold (\d+) to (\d+) seats\.$/,
      );
      if (tableSeats) {
        return dict.tableSeatsRange
          .replace("{label}", tableSeats[1])
          .replace("{min}", tableSeats[2])
          .replace("{max}", tableSeats[3]);
      }
      // v2.28: the long-table even-count reason — "Long table T-03
      // needs an even seat count — seats run down both sides."
      const longEven = text.match(
        /^Long table (.+) needs an even seat count — seats run down both sides\.$/,
      );
      if (longEven) {
        return dict.longTableEvenSeats.replace("{label}", longEven[1]);
      }
      // v2.28: the custom-layout gate prefixes — translate the
      // reason inside and keep the prefix in-language. An unknown
      // inner reason (e.g. an overlap at a pixel width) stays
      // untranslated, so the whole string falls back to the generic
      // error in Arabic, exactly as before.
      const cannotDraw = text.match(/^This hall cannot be drawn — (.+)$/);
      if (cannotDraw) {
        const inner = translateKnown(cannotDraw[1], dict);
        if (inner !== null) {
          return dict.hallCannotDraw.replace("{reason}", inner);
        }
      }
      const doesNotFit = text.match(/^This hall does not fit — (.+)$/);
      if (doesNotFit) {
        const inner = translateKnown(doesNotFit[1], dict);
        if (inner !== null) {
          return dict.hallDoesNotFit.replace("{reason}", inner);
        }
      }
      const tooMany = text.match(
        /^This version draws up to (\d+) seats — this hall would have (\d+)\. Use fewer tables or fewer seats per table\.$/,
      );
      if (tooMany) {
        return dict.hallTooManySeats
          .replace("{max}", tooMany[1])
          .replace("{total}", tooMany[2]);
      }
      // Vision count clamp (full-team round, Phase 2, feature #1):
      // "Your photo showed 10 long tables — the hall holds at most
      // 8, so we kept the 8 clearest. Left out: … . If your hall
      // really has more than 8, add the rest in the editor. Check
      // this one." The dropped list ({dropped}) is model vocabulary
      // (position + confidence) and stays English in both languages,
      // like the vision notes. NOTE: the review screen renders
      // vision warnings raw today (StepReview.tsx) — this case makes
      // the warning translatable wherever translateKnownMessage is
      // applied; the one-line render-site change is recorded in the
      // coordinator's report, not made here.
      const longClamp = text.match(
        /^Your photo showed (\d+) long tables — the hall holds at most (\d+), so we kept the (\d+) clearest\. Left out: (.+)\. If your hall really has more than (\d+), add the rest in the editor\. Check this one\.$/,
      );
      if (longClamp) {
        return dict.visionLongCountClamp
          .replace("{shown}", longClamp[1])
          .replaceAll("{max}", longClamp[2])
          .replace("{kept}", longClamp[3])
          .replace("{dropped}", longClamp[4]);
      }
      return null;
  }
}

/**
 * Whether this dictionary is the Arabic one (v2.23, F34): the
 * translator only has the dict, not the language, so the Arabic
 * script in a known key tells it.
 */
function dictIsArabic(dict: Dict): boolean {
  return /[\u0600-\u06FF]/.test(dict.loading);
}

export function translateKnownMessage(text: string, dict: Dict): string {
  // v2.24 (F34): a string that is ALREADY a value in the current
  // dictionary is in-language — pass it through unchanged. The
  // render sites now translate stored errors at render time, and
  // most stored errors were translated when they were set; without
  // this guard an Arabic reason would fall through to the generic
  // message below (it matches no English pattern).
  if (Object.values(dict).includes(text)) return text;
  const translated = translateKnown(text, dict);
  if (translated !== null) return translated;
  // v2.5 (B): the parser joins several warnings into one string
  // ("Party size 0… This name appears…") — translate it sentence
  // by sentence, but only when EVERY sentence is known: a half
  // translated warning still leaks English into the Arabic UI.
  if (text.includes(". ")) {
    const parts = text.split(/(?<=\.) /);
    if (parts.length > 1) {
      const translatedParts = parts.map((p) => translateKnown(p, dict));
      if (translatedParts.every((t): t is string => t !== null)) {
        return translatedParts.join(" ");
      }
    }
  }
  // v2.23 (F34): an unknown server message is already English, so
  // the English UI shows it as-is — but in the Arabic UI it would
  // surface as untranslated English. Show the generic in-language
  // message instead; the original stays in the server logs.
  return dictIsArabic(dict) ? dict.error : text;
}
