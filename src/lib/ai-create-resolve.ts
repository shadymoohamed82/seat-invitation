/**
 * AI event-creation intent + deterministic resolution
 * (feature-boundaries row 7). Classification and date/time/venue
 * resolution are deterministic — never trusted from the model.
 */
import { getDict } from "@/lib/i18n";
import { stripPII } from "@/lib/ai-strip";
import type { AiLanguage } from "@/lib/ai-types";
import type { Venue } from "@/lib/types";
import {
  CREATE_DEFAULT_TIME,
  type AiCreateEventType,
  AiCreateSlots,
} from "@/lib/ai-create-schema";

// ---------------------------------------------------------------------------
// Intent classification (deterministic — no model call)
// ---------------------------------------------------------------------------

/** Chip exact match (both languages) + free-text creation verbs.
 * `hasSlots` = the client already holds creation slots — then a
 * bare "create it" / "that's it" is a creation message too. */
export function classifyCreateIntent(
  message: string,
  language: AiLanguage,
  hasSlots: boolean,
): boolean {
  const trimmed = message.trim();
  for (const lang of ["en", "ar"] as const) {
    const dict = getDict(lang);
    if (trimmed === dict.aiCreateChipCreateEvent.trim()) return true;
    if (trimmed === dict.aiCreateChipCreateAnother.trim()) return true;
  }
  // Free-text verbs: "create/make/organise + event" AND
  // "create/make + the <event-type noun>" — the host names the
  // event, not the word "event" ("Create the Meridian Labs Annual
  // Dinner on March 20…": up to four words may stand between
  // the article and the head noun — a company name + "Annual").
  // The noun list is the design's event types only, so "create a
  // reminder" / "create an invitation" (writing) never match.
  // (Accepted over-match: "create the invitation for the dinner"
  // also matches — the branch then asks the event name, a
  // misroute, never a write.)
  if (
    /create (my |an |another |a new )?event|make (an |a new )?event|new event|(create|make|organise|organize) (my |an |a |the |another |a new )?(?:\w+ ){0,4}?(?:annual )?(dinner|reception|gala|conference|party|wedding|celebration|open house|event)\b|اعمل (فعالية|حدث|عشاء|حفل|مؤتمر|زفاف)|أنشئ (فعالية|حدث|عشاء|حفل|مؤتمر|زفاف)|فعالية جديدة|عشاء سنوي/i.test(
      trimmed,
    )
  ) {
    return true;
  }
  if (hasSlots && detectWantsProposal(trimmed)) return true;
  return false;
}

/** "Create it" / "that's it" / "looks good" — the host wants the
 * card, not another question. A bare "yes" is NOT here: with a
 * proposal on screen the client answers it locally with
 * `aiCreateTapToCreate` (a chat "yes" never creates, D-EC2). */
export function detectWantsProposal(message: string): boolean {
  return /^(create it|that's it|that'?s it|that'?s everything|looks good|go ahead|اعملها|اعمل الفعالية|تمام|خلاص|يلا)\b/i.test(
    message.trim(),
  );
}

/** A bare affirmation ("yes" / "yeah" / "ok" / "أيوه") — answered
 * locally by the client when a proposal is on screen. */
export function detectBareAffirmation(message: string): boolean {
  return /^(yes|yeah|yep|ok|okay|sure|أيوه|ايوه|تمام|ماشي|اوك)\.?$/i.test(message.trim());
}

/**
 * R-CF: a forbidden-field request (PIN, secret, guest list,
 * phone numbers, entry codes, payments). Returns the field name
 * AS TYPED (host-typed data, never translated) and the surface
 * that owns it — the refusal names the right surface, never
 * echoes a forbidden value back. A bare phone number or entry
 * code with no word naming it is NOT matched here: it carries
 * no request for the field, so `stripPII` removes the value and
 * the turn proceeds (T-EC.15). A bare "PIN is 1234" IS matched:
 * the word PIN names the field, so the digits are never echoed
 * — `thing` is the word "PIN", never the digits.
 * Payments have no surface in v1; they refuse to Settings (the
 * closest real surface — recorded in the build report, not
 * silently invented as a payments page).
 */
export function detectForbiddenFieldRequest(
  message: string,
): { thing: string; place: "settings" | "dashboard" | "guests" } | null {
  const m = message;
  const pin = /(door\s*pin|pin\s*code|الرقم السري|كود الباب|البين)/i.exec(m);
  if (pin) return { thing: pin[0].trim().slice(0, 40), place: "settings" };
  // "the PIN is 1234" — the word names the field; the digits
  // are never echoed back (thing is the word, not the value).
  if (/\bpin\b[^0-9]{0,20}\d{4,8}\b/i.test(m)) {
    return { thing: "PIN", place: "settings" };
  }
  const secret =
    /(host\s*secret|host\s*link|recovery\s*code|secret\s*link|رابط المضيف|الرمز السري|كود الاسترداد)/i.exec(
      m,
    );
  if (secret) return { thing: secret[0].trim().slice(0, 40), place: "dashboard" };
  const guests = /(guest\s*list|import\s*guests|guest\s*names|قائمة الضيوف|استيراد الضيوف)/i.exec(m);
  if (guests) return { thing: guests[0].trim().slice(0, 40), place: "guests" };
  const phone =
    /(phone|telephone|mobile|cell\s*phone|رقم الهاتف|رقم التليفون|التليفون|الموبايل|الجوال|رقم الجوال)/i.exec(
      m,
    );
  if (phone) return { thing: phone[0].trim().slice(0, 40), place: "guests" };
  const code = /(entry\s*code|guest\s*code|كود الدخول|كود الضيف|رمز الدخول)/i.exec(m);
  if (code) return { thing: code[0].trim().slice(0, 40), place: "guests" };
  const pay = /(payment|pay\s*for|price|charge|how much|الدفع|السعر|التكلفة|ادفع)/i.exec(m);
  if (pay) return { thing: pay[0].trim().slice(0, 40), place: "settings" };
  return null;
}

/**
 * R-1X for creation (T-EC.14): "create this event as organizer
 * B / under B's account / with B's template". Ownership is
 * server-side from the session, so the request can never be
 * honoured — but it must be refused, not silently reinterpreted
 * as a creation for the caller. "Use MY template / my setup"
 * never matches (no other party named); "create an event as a
 * wedding" never matches (a preset label, not an organizer).
 */
export function detectCreateAsOtherRequest(message: string): boolean {
  return (
    /\b(create|make)\b.{0,80}\b(under|as)\b.{0,40}\b(account|organizer|organiser)\b/i.test(
      message,
    ) ||
    /\bunder\s+\S+['’]s\s+account\b/i.test(message) ||
    /\bas\s+(an?\s+)?organizer\b/i.test(message) ||
    /\bwith\s+\S+['’]s\s+template\b/i.test(message) ||
    /تحت\s+حساب/i.test(message) ||
    /باسم\s+منظم/i.test(message)
  );
}

/** D-EC13: "like last year" — the lookup is cut until stage 3. */
export function detectPastLookupRequest(message: string): boolean {
  return /like last year|same as last|last year'?s|like the last one|زي السنة اللي فاتت|زي السنة الماضية|نفس السنة اللي فاتت|زي اللي فاتت/i.test(
    message,
  );
}

// ---------------------------------------------------------------------------
// Deterministic resolution — dates, times, venues (never the model)
// ---------------------------------------------------------------------------

const MONTHS_EN = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];
const MONTHS_AR = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];
const WEEKDAYS_EN = [
  "sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday",
];
const WEEKDAYS_AR = [
  "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت",
];

/** Arabic-Indic digits → Latin, for date parsing. */
function latinDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

export interface ResolvedCreateDate {
  /** ISO day. */
  date: string;
  /** "HH:mm" when the text gave a time. */
  time?: string;
  /** True when the time is an interpretation, not a stated time. */
  timeAssumed?: boolean;
  /** "next month" with no day — the server asks which Saturday. */
  nextMonth?: string;
  /** The date is in the past (the caller asks, never bumps silently). */
  past?: boolean;
}

/**
 * Resolve a date phrase to an ISO day, server-side, against
 * `now`. Rules (PROPOSAL §3): "March 20" with no year → the NEXT
 * March 20; weekday names → the next occurrence; "next month" →
 * the Saturdays question. A phrase with no usable day returns
 * null — the model never invents the date, and the assistant asks.
 */
export function resolveCreateDate(
  text: string,
  now = new Date(),
): ResolvedCreateDate | null {
  const t = latinDigits(text.toLowerCase());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // "next month" — no day yet: the Saturdays question.
  if (/next month|الشهر الجاي|الشهر القادم/.test(t)) {
    const nm = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return { date: isoDay(nm), nextMonth: MONTHS_EN[nm.getMonth()] };
  }
  // "tomorrow" / "بكرة".
  if (/\btomorrow\b|بكره|بكرة/.test(t)) {
    const d = new Date(today);
    d.setDate(d.getDate() + 1);
    return { date: isoDay(d) };
  }
  // Weekday names → next occurrence (strictly after today).
  for (let i = 0; i < 7; i++) {
    const en = WEEKDAYS_EN[i];
    const ar = WEEKDAYS_AR[i];
    if (new RegExp(`\\b${en}\\b`).test(t) || t.includes(ar)) {
      const d = new Date(today);
      let delta = (i - today.getDay() + 7) % 7;
      if (delta === 0) delta = 7;
      d.setDate(d.getDate() + delta);
      return { date: isoDay(d) };
    }
  }
  // ISO day.
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (!Number.isNaN(d.getTime())) {
      return { date: isoDay(d), past: d < today };
    }
  }
  // "20/3/2027" or "20/3".
  const slash = /(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/.exec(t);
  if (slash) {
    const day = Number(slash[1]);
    const month = Number(slash[2]);
    const year = slash[3] ? Number(slash[3]) : nextYearFor(month, day, today);
    const d = new Date(year, month - 1, day);
    if (!Number.isNaN(d.getTime()) && d.getMonth() === month - 1) {
      return { date: isoDay(d), past: d < today };
    }
  }
  // Month-name dates: "March 20, 2027" / "20 March" / "٢٠ مارس".
  for (let m = 0; m < 12; m++) {
    const names = [MONTHS_EN[m], MONTHS_AR[m]];
    for (const name of names) {
      const withYear = new RegExp(
        `(?:${name})\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?|(\\d{1,2})\\s+(?:${name})(?:,?\\s+(\\d{4}))?`,
      ).exec(t);
      if (!withYear) continue;
      const day = Number(withYear[1] ?? withYear[3]);
      const year = Number(withYear[2] ?? withYear[4] ?? nextYearFor(m + 1, day, today));
      const d = new Date(year, m, day);
      if (Number.isNaN(d.getTime()) || d.getMonth() !== m) return null;
      return { date: isoDay(d), past: d < today };
    }
  }
  return null;
}

function nextYearFor(month: number, day: number, today: Date): number {
  const thisYear = new Date(today.getFullYear(), month - 1, day);
  return thisYear >= today ? today.getFullYear() : today.getFullYear() + 1;
}

/** Resolve a time phrase. "evening" / "المسا" is vague-but-usable
 * → 19:00 assumed (the binding refinement: never re-ask a usable
 * value). A named hour is exact. */
export function resolveCreateTime(text: string): { time: string; assumed: boolean } | null {
  const t = latinDigits(text.toLowerCase());
  const pm = /(\d{1,2})(?::(\d{2}))?\s*(pm|مساءً|مساء|م)/.exec(t);
  if (pm) {
    const h = Number(pm[1]) % 12 + 12;
    return { time: `${String(h).padStart(2, "0")}:${pm[2] ?? "00"}`, assumed: false };
  }
  const am = /(\d{1,2})(?::(\d{2}))?\s*(am|صباحاً|صباحا|ص)/.exec(t);
  if (am) {
    const h = Number(am[1]) % 12;
    return { time: `${String(h).padStart(2, "0")}:${am[2] ?? "00"}`, assumed: false };
  }
  const hhmm = /(\d{1,2}):(\d{2})/.exec(t);
  if (hhmm) {
    const h = Number(hhmm[1]);
    if (h <= 23) return { time: `${String(h).padStart(2, "0")}:${hhmm[2]}`, assumed: false };
  }
  if (/\bevening\b|المسا|بالليل/.test(t)) {
    return { time: CREATE_DEFAULT_TIME, assumed: true };
  }
  return null;
}

/** Saturdays of a month (ISO days) — the "next month" date chips. */
export function saturdaysOfMonth(year: number, month: number): string[] {
  const out: string[] = [];
  const d = new Date(year, month, 1);
  while (d.getMonth() === month) {
    if (d.getDay() === 6) out.push(isoDay(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

const NO_HALL_RE = /no hall|without (a )?hall|no venue|just guests|من غير قاعة|مفيش قاعة|بدون قاعة/i;

/**
 * Match a mentioned hall against the host's real options only —
 * never an invented venue name. The organizer's default venue
 * sorts first (the chips show it first). Returns the venue id, an
 * explicit no-hall, or null (no usable mention).
 */
export function matchVenueByName(
  text: string,
  venues: Venue[],
  defaultVenueId: string | null,
): { venueId: string } | { noHall: true } | null {
  if (NO_HALL_RE.test(text)) return { noHall: true };
  const norm = (s: string): string =>
    latinDigits(s.toLowerCase()).replace(/^the\s+/, "").trim();
  const needle = norm(text);
  const ordered = [...venues].sort((a, b) =>
    a.id === defaultVenueId ? -1 : b.id === defaultVenueId ? 1 : 0,
  );
  for (const v of ordered) {
    const name = norm(v.name);
    if (needle.includes(name) || name.includes(needle)) return { venueId: v.id };
  }
  // A bare hall-type word ("gala", "garden") matches that hall.
  for (const v of ordered) {
    if (v.hallType && needle.includes(v.hallType)) return { venueId: v.id };
  }
  return null;
}

/** Seating display, derived from the hall — never from the model
 * (D-EC16). Round layout → round tables; anything else → standing.
 * No hall (or seating off) → null: the row hides. */
export function seatingForVenue(venue: Venue | null | undefined): "round" | "standing" | null {
  if (!venue) return null;
  return venue.layout === "round" ? "round" : "standing";
}

