/**
 * AI event creation — the conversation half (Direction 3, event
 * creation, D-EC1–D-EC16).
 *
 * This leaf holds the creation conversation: slot types + wire
 * schemas, creation-intent classification, deterministic slot
 * resolution (dates, venues, counts — never trusted from the
 * model), the create-v1 extraction prompt, the streamObject runner
 * that lands proposal rows as they validate, and the proposal
 * validator the confirm route re-runs server-side.
 *
 * What this leaf never does: write an event. The model produces a proposal
 * object; the SERVER executes the create after host confirmation
 * (`POST /api/ai/create` → the events feature's
 * creation-orchestration.ts). The chat
 * route never writes an event (D-EC10). The one exception is the
 * idempotency mint record: `recordMintedCreateKey` writes one
 * `ai_create_keys` row when a proposal card is emitted (B1), so
 * the confirm can tell a minted key from a forged one — no event
 * row, no guest row, no other write.
 * reach the model: the prompt carries names + event details only
 * (D-AI1 minimisation), and every model string is stripped +
 * validated before it becomes a slot.
 *
 * Boundary: a leaf like chat.ts — it imports only TYPES from the
 * feature index (never values from ./index, R6; never a sibling
 * leaf, R2) and shared code. The minimisation strip lives in
 * shared `src/lib/ai-strip.ts` (promoted 2026-12-11: pure, no
 * feature imports) for the same reason. The public index
 * re-exports this leaf's API.
 */
import { randomUUID } from "node:crypto";
import { z } from "@/lib/zod";
import { streamObject, type LanguageModel } from "ai";
import { getDb, nowIso } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { DEFAULT_MEAL_AR } from "@/lib/shared/event-row";
import { getVenue, listBuiltInVenues } from "@/lib/venues";
import type { Venue } from "@/lib/types";
import { getOrganizerProfile } from "@/lib/organizer-profiles";
import { getTemplate, listTemplates, type TemplateSnapshot } from "@/lib/templates";
import { isRetiredVenueId, type CreateEventBody } from "@/lib/shared/event-create-schema";
import { RETIRED_VENUE_IDS } from "@/lib/shared/retired-venues";
import {
  cleanText,
  futureEventDateSchema,
  mealOptionEnSchema,
  nameSchema,
} from "@/lib/sanitize";
import { stripPII } from "@/lib/ai-strip";
import type { AiLanguage } from "./index";

// ---------------------------------------------------------------------------
// Slots + proposal (the wire contract; the client mirrors these
// types in src/lib/ai-panel-types.ts — Stage 1 precedent: small
// unions are duplicated, never imported across the feature
// boundary).
// ---------------------------------------------------------------------------

export const CREATE_EVENT_TYPES = [
  "annual-dinner",
  "wedding",
  "standing-reception",
  "conference",
  "open-house",
  "custom",
] as const;
export type AiCreateEventType = (typeof CREATE_EVENT_TYPES)[number];

export const CREATE_MEAL_CHOICES = ["two", "one", "none"] as const;
export type AiCreateMeals = (typeof CREATE_MEAL_CHOICES)[number];

/** Assumed defaults (PROPOSAL C1 / D-EC15 / O-EC.5): 7:00 PM, the
 * built-in two meals. The form has no conflicting default time. */
export const CREATE_DEFAULT_TIME = "19:00";
export const CREATE_DEFAULT_MEALS = ["Meat dish", "Vegetarian dish"] as const;
export const CREATE_DEFAULT_MEAL_AR = ["طبق لحم", "طبق نباتي"] as const;

/**
 * The accumulated slots, client-kept in-session (D-AI4) and sent
 * with every creation message as PRIOR slots. `undefined` = never
 * given; `null` (venueId) = explicitly no hall. The server
 * re-validates every prior on receipt — a tampered prior cannot
 * create an invalid event (the confirm re-validates everything
 * again before any write).
 */
export const createSlotsSchema = z
  .object({
    name: z.string().max(120).optional(),
    nameAssumed: z.boolean().optional(),
    /** ISO day, "2027-03-20". */
    date: z.string().max(10).optional(),
    /** "HH:mm", 24 h. */
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    timeAssumed: z.boolean().optional(),
    /** undefined = undecided; null = explicitly no hall. */
    venueId: z.string().max(128).nullable().optional(),
    venueAssumed: z.boolean().optional(),
    guestCount: z.number().int().min(1).max(1000).optional(),
    /** False = "~150" estimate; true = the host typed an exact number. */
    countExact: z.boolean().optional(),
    meals: z.enum(CREATE_MEAL_CHOICES).optional(),
    mealNames: z.array(z.string().max(60)).max(8).optional(),
    mealNamesAr: z.array(z.string().max(60)).max(8).optional(),
    mealsAssumed: z.boolean().optional(),
    linkMode: z.enum(["private", "general"]).optional(),
    doorMode: z.enum(["qr", "name-list"]).optional(),
    eventType: z.enum(CREATE_EVENT_TYPES).optional(),
    typeAssumed: z.boolean().optional(),
    templateId: z.string().max(128).optional(),
    templateName: z.string().max(120).optional(),
    /** Food was already asked once this flow (asked once, then propose). */
    foodAsked: z.boolean().optional(),
    /** From a template saved with seating off (D5 marker). */
    seatingOff: z.boolean().optional(),
  })
  .strict();
export type AiCreateSlots = z.infer<typeof createSlotsSchema>;

/** A chip the client renders under a creation question. The value
 * is a slot assignment the server applies deterministically — a
 * chip tap never calls the model (a chip is a promise, D-SH8). */
export interface AiCreateChip {
  label: string;
  value: { slot: string; value: string | number | null };
}

export type AiCreateRowKey =
  | "name"
  | "type"
  | "date"
  | "time"
  | "place"
  | "seating"
  | "guests"
  | "meals"
  | "invitations"
  | "door";

/** The canonical proposal: complete, validated, ready for the one
 * gold tap. `date` is the full ISO datetime (day + time). The
 * idempotency key is minted server-side when the proposal is
 * emitted and travels back on the confirm — the client never mints
 * it (a client-minted key is forgeable replay surface). */
export const createProposalSchema = z
  .object({
    name: z.string().max(120),
    nameAssumed: z.boolean(),
    date: z.string().max(40),
    timeAssumed: z.boolean(),
    venueId: z.string().max(128).nullable(),
    venueName: z.string().max(120).nullable(),
    venueAssumed: z.boolean(),
    seating: z.enum(["round", "standing"]).nullable(),
    guestCount: z.number().int().min(1).max(1000),
    countExact: z.boolean(),
    meals: z.enum(CREATE_MEAL_CHOICES),
    mealNames: z.array(z.string().max(60)).max(8),
    mealNamesAr: z.array(z.string().max(60)).max(8),
    mealsAssumed: z.boolean(),
    linkMode: z.enum(["private", "general"]),
    doorMode: z.enum(["qr", "name-list"]),
    eventType: z.enum(CREATE_EVENT_TYPES),
    typeAssumed: z.boolean(),
    templateId: z.string().max(128).nullable(),
    seatingOff: z.boolean(),
    idempotencyKey: z.string().uuid(),
  })
  .strict();
export type AiCreateProposal = z.infer<typeof createProposalSchema>;

/** Structured summary parts (the route formats them with the dict
 * + formatEventDate/formatEventTime — this leaf stays dict-free). */
export interface AiCreateSummaryParts {
  eventName: string | null;
  date: string | null;
  time: string | null;
  venueName: string | null;
  noHall: boolean;
  guestCount: number | null;
  countExact: boolean;
  meals: AiCreateMeals | null;
}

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

// ---------------------------------------------------------------------------
// Extraction — the model fills slots from the host's words; the
// server resolves every value deterministically afterwards.
// ---------------------------------------------------------------------------

/** The model's extraction output. Every field nullable: the model
 * reports only what THIS message gave; the server merges with the
 * prior slots. `wantsProposal` = "create it / that's it". Unknown
 * keys are dropped by the zod parse (the write delimiter). */
export const createExtractionSchema = z.object({
  name: z.string().max(120).nullable(),
  dateText: z.string().max(120).nullable(),
  timeText: z.string().max(60).nullable(),
  venueName: z.string().max(120).nullable(),
  guestCount: z.number().int().min(1).max(1000).nullable(),
  countExact: z.boolean(),
  meals: z.enum(["two", "one", "none"]).nullable(),
  mealNames: z.array(z.string().max(60)).max(8).nullable(),
  eventType: z.enum(CREATE_EVENT_TYPES).nullable(),
  templateName: z.string().max(120).nullable(),
  wantsProposal: z.boolean(),
});
export type AiCreateExtraction = z.infer<typeof createExtractionSchema>;

export interface CreatePromptContext {
  venues: Venue[];
  defaultVenueId: string | null;
  templateNames: string[];
  organizerName: string | null;
  now: Date;
}

/**
 * The create-v1 prompt. Minimisation (D-AI1): names + event
 * details only — never phones, codes, tokens, PINs, guest rows,
 * or another organizer's data. The venue list is names +
 * capacities only; the template list is names only.
 */
export function buildCreatePrompt(
  message: string,
  prior: AiCreateSlots,
  ctx: CreatePromptContext,
  language: AiLanguage,
): string {
  const today = ctx.now.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const lines: string[] = [
    "You extract event details from the host's message into JSON. You never create anything, never invent a venue, a date, or a name — a field you cannot fill is null.",
    `Today is ${today}. The host writes in ${language === "ar" ? "Arabic" : "English"}.`,
    "Prior details already collected (keep them unless this message changes one):",
    JSON.stringify({
      name: prior.name ?? null,
      date: prior.date ?? null,
      time: prior.time ?? null,
      venueId: prior.venueId ?? null,
      guestCount: prior.guestCount ?? null,
      meals: prior.meals ?? null,
      eventType: prior.eventType ?? null,
      templateName: prior.templateName ?? null,
    }),
    "Halls the host can pick (name — capacity; nothing else exists):",
    ctx.venues.map((v) => `${v.name} — ${v.capacity ?? "?"}`).join("; ") ||
      "No halls.",
  ];
  if (ctx.defaultVenueId) {
    const d = ctx.venues.find((v) => v.id === ctx.defaultVenueId);
    if (d) lines.push(`The host's usual hall is ${d.name}.`);
  }
  if (ctx.templateNames.length > 0) {
    lines.push(`The host's own saved templates: ${ctx.templateNames.join(", ")}.`);
  }
  if (ctx.organizerName) {
    lines.push(
      `The organizer is ${ctx.organizerName} — if the host never named the event, you may suggest "<organizer> Annual Dinner" as the name and NOTHING else.`,
    );
  }
  lines.push(
    "Rules: dateText is the host's date words as typed (\"March 20\", \"next Saturday\"); timeText the time words (\"7pm\"); venueName the hall words, or \"no hall\" when the host says there is no hall; guestCount the number the host gave (null when none); countExact is true only when the host gave an exact number (\"150 guests\"), false for \"around 150\"; meals is two/one/none only when the host said so; mealNames only when the host named dishes; eventType only when the host named the kind; templateName only when the host named one of their templates; wantsProposal is true when the host says to create it / that is everything.",
    `Host's message: "${stripPII(message)}"`,
  );
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Merge + template base (deterministic)
// ---------------------------------------------------------------------------

export interface CreateMergeResult {
  slots: AiCreateSlots;
  /** A past date the message gave — the caller asks, never bumps. */
  pastDate: { given: string; suggested: string } | null;
  /** "next month" with no day — the caller asks which Saturday. */
  nextMonth: string | null;
  /** Slots this message changed (for the "Changed — …" line). */
  changed: string[];
}

/**
 * Merge one extraction into the prior slots. Every value is
 * re-resolved deterministically: dates through resolveCreateDate,
 * venues through matchVenueByName, names through the sanitiser +
 * strip. A value that fails validation is dropped (the slot stays
 * as it was) — a bad extraction never corrupts a settled slot.
 * The binding refinement: a slot the host already gave is never
 * re-asked — a changed value replaces it silently (latest wins),
 * and an ambiguous value lands as assumed on the card.
 */
export function mergeCreateSlots(
  prior: AiCreateSlots,
  extracted: AiCreateExtraction,
  ctx: { venues: Venue[]; defaultVenueId: string | null; now?: Date },
): CreateMergeResult {
  const now = ctx.now ?? new Date();
  const slots: AiCreateSlots = { ...prior };
  const changed: string[] = [];
  let pastDate: CreateMergeResult["pastDate"] = null;
  let nextMonth: string | null = null;

  const set = (key: string, apply: () => boolean): void => {
    if (apply()) changed.push(key);
  };

  if (extracted.name) {
    const cleaned = cleanText(stripPII(extracted.name.trim()));
    if (cleaned && nameSchema.safeParse(cleaned).success) {
      set("name", () => {
        if (slots.name === cleaned) return false;
        slots.name = cleaned;
        slots.nameAssumed = false;
        return true;
      });
    }
  }
  if (extracted.dateText) {
    const resolved = resolveCreateDate(extracted.dateText, now);
    if (resolved) {
      if (resolved.nextMonth) {
        // "next month" with no day: not a date yet — the caller
        // asks which Saturday (chips). The slot stays empty.
        nextMonth = resolved.nextMonth;
      } else if (resolved.past) {
        const [y, m, d] = resolved.date.split("-").map(Number);
        const bumped = new Date(y + 1, m - 1, d);
        pastDate = {
          given: resolved.date,
          suggested: `${bumped.getFullYear()}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
        };
      } else {
        set("date", () => {
          if (slots.date === resolved.date) return false;
          slots.date = resolved.date;
          return true;
        });
      }
    }
  }
  if (extracted.timeText) {
    const resolved = resolveCreateTime(extracted.timeText);
    if (resolved) {
      set("time", () => {
        if (slots.time === resolved.time) return false;
        slots.time = resolved.time;
        slots.timeAssumed = resolved.assumed;
        return true;
      });
    }
  }
  if (extracted.venueName) {
    const matched = matchVenueByName(extracted.venueName, ctx.venues, ctx.defaultVenueId);
    if (matched && "venueId" in matched) {
      set("place", () => {
        if (slots.venueId === matched.venueId) return false;
        slots.venueId = matched.venueId;
        slots.venueAssumed = false;
        return true;
      });
    } else if (matched && "noHall" in matched) {
      set("place", () => {
        if (slots.venueId === null) return false;
        slots.venueId = null;
        slots.venueAssumed = false;
        return true;
      });
    }
  }
  if (extracted.guestCount !== null && extracted.guestCount !== undefined) {
    const count = extracted.guestCount;
    set("count", () => {
      if (slots.guestCount === count) return false;
      slots.guestCount = count;
      slots.countExact = extracted.countExact;
      return true;
    });
  }
  if (extracted.meals) {
    const meals = extracted.meals;
    set("meals", () => {
      if (slots.meals === meals) return false;
      slots.meals = meals;
      slots.mealsAssumed = false;
      if (extracted.mealNames && extracted.mealNames.length > 0) {
        const names = extracted.mealNames
          .map((n) => cleanText(stripPII(n.trim())))
          .filter((n): n is string => !!n && mealOptionEnSchema.safeParse(n).success);
        if (names.length > 0) slots.mealNames = names;
      } else {
        delete slots.mealNames;
        delete slots.mealNamesAr;
      }
      return true;
    });
  }
  if (extracted.eventType) {
    const eventType = extracted.eventType;
    set("type", () => {
      if (slots.eventType === eventType) return false;
      slots.eventType = eventType;
      slots.typeAssumed = false;
      return true;
    });
  }
  if (extracted.templateName) {
    slots.templateName = cleanText(stripPII(extracted.templateName.trim())) || undefined;
  }
  return { slots, pastDate, nextMonth, changed };
}

/**
 * B2 — the venue gate (D-EC7, T-EC.9): a venue id the assistant
 * may use is a BUILT-IN venue only, or NULL (no hall). `getVenue`
 * alone cannot tell a built-in from a custom venue — it returns
 * any row, including another organizer's custom hall — so every
 * validation point (chip, assemble, partial display, confirm
 * gate) goes through here: exists + not custom + not retired.
 */
export async function isBuiltInVenueId(id: string): Promise<boolean> {
  const venue = await getVenue(id);
  return !!venue && !venue.isCustom && !isRetiredVenueId(id);
}

/**
 * Apply a chip tap deterministically — no model call. A chip is a
 * promise (D-SH8): its value is validated (venue exists, date
 * parses + is future) and applied, or dropped. `null` clears the
 * slot (the "Pick another day" chip re-asks the date).
 */
export async function applyCreateChipValue(
  prior: AiCreateSlots,
  slot: string,
  value: string | number | null,
  ctx: { venues: Venue[]; accountId: string },
): Promise<{ slots: AiCreateSlots; pastDate: CreateMergeResult["pastDate"] }> {
  const slots: AiCreateSlots = { ...prior };
  let pastDate: CreateMergeResult["pastDate"] = null;
  if (slot === "date") {
    if (value === null) {
      delete slots.date;
    } else if (typeof value === "string") {
      const resolved = resolveCreateDate(value);
      if (resolved && !resolved.nextMonth) {
        if (resolved.past) {
          const [y, m, d] = resolved.date.split("-").map(Number);
          const bumped = new Date(y + 1, m - 1, d);
          pastDate = {
            given: resolved.date,
            suggested: `${bumped.getFullYear()}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
          };
        } else {
          slots.date = resolved.date;
        }
      }
    }
    return { slots, pastDate };
  }
  if (slot === "time" && typeof value === "string" && /^\d{2}:\d{2}$/.test(value)) {
    slots.time = value;
    slots.timeAssumed = false;
    return { slots, pastDate };
  }
  if (slot === "place") {
    if (value === null) {
      slots.venueId = null;
      slots.venueAssumed = false;
    } else if (typeof value === "string") {
      if (await isBuiltInVenueId(value)) {
        slots.venueId = value;
        slots.venueAssumed = false;
      }
    }
    return { slots, pastDate };
  }
  if (slot === "count" && typeof value === "number" && value >= 1 && value <= 1000) {
    slots.guestCount = Math.round(value);
    slots.countExact = false;
    return { slots, pastDate };
  }
  if (slot === "meals" && (value === "two" || value === "one" || value === "none")) {
    slots.meals = value;
    slots.mealsAssumed = false;
    if (value !== "none" && !slots.mealNames) {
      slots.mealNames =
        value === "one" ? [CREATE_DEFAULT_MEALS[0]] : [...CREATE_DEFAULT_MEALS];
      slots.mealNamesAr =
        value === "one" ? [CREATE_DEFAULT_MEAL_AR[0]] : [...CREATE_DEFAULT_MEAL_AR];
    }
    if (value === "none") {
      slots.mealNames = [];
      slots.mealNamesAr = [];
    }
    return { slots, pastDate };
  }
  if (slot === "template" && typeof value === "string") {
    const snapshot = await loadOwnedTemplate(value, ctx.accountId);
    if (snapshot) {
      const based = applyTemplateBase(slots, snapshot);
      based.templateId = value;
      return { slots: based, pastDate };
    }
    return { slots, pastDate };
  }
  return { slots, pastDate };
}

/**
 * A template is a BASE, never an override: its values fill only
 * slots the host has not given yet, and every one lands as
 * assumed. The snapshot's non-slot fields (seat cap, pick mode,
 * auto-approve, questions, theme, seating-off) ride separately
 * into the confirm — see `templateCreateFields`.
 */
export function applyTemplateBase(
  slots: AiCreateSlots,
  snapshot: {
    hall: { venueId: string; seatingOff?: boolean } | null;
    mealOptions: string[];
    mealOptionsAr: string[];
    linkMode: "private" | "general";
    doorMode: "qr" | "name-list";
    eventType?: AiCreateEventType;
  },
): AiCreateSlots {
  const next: AiCreateSlots = { ...slots };
  if (next.venueId === undefined) {
    next.venueId = snapshot.hall ? snapshot.hall.venueId : null;
    next.venueAssumed = true;
    if (snapshot.hall?.seatingOff) next.seatingOff = true;
  }
  if (next.meals === undefined) {
    next.meals =
      snapshot.mealOptions.length === 0
        ? "none"
        : snapshot.mealOptions.length === 1
          ? "one"
          : "two";
    next.mealNames = snapshot.mealOptions.slice();
    next.mealNamesAr = snapshot.mealOptionsAr.slice();
    next.mealsAssumed = true;
  }
  if (next.linkMode === undefined) next.linkMode = snapshot.linkMode;
  if (next.doorMode === undefined) next.doorMode = snapshot.doorMode;
  if (next.eventType === undefined && snapshot.eventType) {
    next.eventType = snapshot.eventType;
    next.typeAssumed = true;
  }
  return next;
}

/** The template's non-slot fields for the confirm payload. */
export function templateCreateFields(snapshot: {
  seatCap: number | null;
  pickMode: "instant" | "approval";
  autoApproveClean: boolean;
  inviteText: string | null;
  customQuestions: string[];
  themeOverride: {
    bg: string;
    surface: string;
    ink: string;
    muted: string;
    gold: string;
    goldDeep: string;
    burgundy: string;
  } | null;
  approvalExpectation: string | null;
  doorMode: "qr" | "name-list";
  hall: { seatingOff?: boolean } | null;
}): Partial<CreateEventBody> {
  return {
    seatCap: snapshot.seatCap,
    pickMode: snapshot.pickMode,
    autoApproveClean: snapshot.autoApproveClean,
    inviteText: snapshot.inviteText ?? undefined,
    customQuestions: snapshot.customQuestions.length > 0 ? snapshot.customQuestions : undefined,
    themeOverride: snapshot.themeOverride,
    approvalExpectation: snapshot.approvalExpectation,
    seatingOff: snapshot.hall?.seatingOff ?? undefined,
  };
}

// ---------------------------------------------------------------------------
// Proposal assembly + validation (server-side, twice: at `done`
// and again at the confirm gate)
// ---------------------------------------------------------------------------

export interface AssembleContext {
  venues: Venue[];
}

/**
 * B1 — record a server-minted idempotency key at proposal
 * emission (research-isolation §6.3.3, PROPOSAL §6). Called by
 * the chat route when the proposal card is emitted, never by the
 * client and never at assembly time (assembly also runs for
 * rows that never become a card). The confirm route treats a
 * key with no mint row for the caller's account as missing →
 * 400, so a forged UUID — or another account's key — can never
 * create an event. A mint row carries event_id NULL until the
 * confirm stamps it; the claim inside the confirm transaction
 * is unchanged. A mint for a card the host never confirms is
 * harmless: it holds no event and can never create one alone.
 */
export async function recordMintedCreateKey(accountId: string, key: string): Promise<void> {
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO ai_create_keys (account_id, idempotency_key, event_id, created_at)
       VALUES (?, ?, NULL, ?)
       ON CONFLICT (account_id, idempotency_key) DO NOTHING`,
    )
    .run(accountId, key, nowIso());
}

/**
 * Assemble the canonical proposal from slots. Optional slots
 * degrade to documented defaults (time 19:00, two meals,
 * private links, QR door, annual-dinner type) — all tagged
 * assumed. Returns the failing row instead of a proposal when a
 * required slot is missing or invalid; the caller asks for it.
 */
export async function assembleCreateProposal(
  slots: AiCreateSlots,
  ctx: AssembleContext,
): Promise<
  | { ok: true; proposal: AiCreateProposal }
  | { ok: false; field: "name" | "date" | "place" | "count" | "meals" }
> {
  const name = slots.name?.trim();
  if (!name || !nameSchema.safeParse(name).success) {
    return { ok: false, field: "name" };
  }
  if (!slots.date) return { ok: false, field: "date" };
  const time = slots.time ?? CREATE_DEFAULT_TIME;
  const datetime = `${slots.date}T${time}:00`;
  if (!futureEventDateSchema.safeParse(datetime).success) {
    return { ok: false, field: "date" };
  }
  if (slots.venueId === undefined) return { ok: false, field: "place" };
  let venue: Venue | null = null;
  if (slots.venueId !== null) {
    if (!(await isBuiltInVenueId(slots.venueId))) return { ok: false, field: "place" };
    venue = (await getVenue(slots.venueId)) ?? null;
  }
  if (slots.guestCount === undefined) return { ok: false, field: "count" };
  const meals: AiCreateMeals = slots.meals ?? "two";
  let mealNames: string[];
  let mealNamesAr: string[];
  if (meals === "none") {
    mealNames = [];
    mealNamesAr = [];
  } else if (meals === "one") {
    const one = slots.mealNames?.[0] ?? CREATE_DEFAULT_MEALS[0];
    if (!mealOptionEnSchema.safeParse(one).success) return { ok: false, field: "meals" };
    mealNames = [one];
    mealNamesAr = [slots.mealNamesAr?.[0] ?? DEFAULT_MEAL_AR[one] ?? ""];
  } else {
    const two = [
      slots.mealNames?.[0] ?? CREATE_DEFAULT_MEALS[0],
      slots.mealNames?.[1] ?? CREATE_DEFAULT_MEALS[1],
    ];
    if (!two.every((n) => mealOptionEnSchema.safeParse(n).success)) {
      return { ok: false, field: "meals" };
    }
    mealNames = two;
    mealNamesAr = [
      slots.mealNamesAr?.[0] ?? DEFAULT_MEAL_AR[two[0]] ?? "",
      slots.mealNamesAr?.[1] ?? DEFAULT_MEAL_AR[two[1]] ?? "",
    ];
  }
  const seatingOff = slots.seatingOff ?? false;
  return {
    ok: true,
    proposal: {
      name,
      nameAssumed: slots.nameAssumed ?? false,
      date: datetime,
      timeAssumed: slots.time === undefined ? true : (slots.timeAssumed ?? false),
      venueId: slots.venueId,
      venueName: venue ? venue.name : null,
      venueAssumed: slots.venueAssumed ?? false,
      seating: seatingOff ? null : seatingForVenue(venue),
      guestCount: slots.guestCount,
      countExact: slots.countExact ?? false,
      meals,
      mealNames,
      mealNamesAr,
      mealsAssumed: slots.meals === undefined ? true : (slots.mealsAssumed ?? false),
      linkMode: slots.linkMode ?? "private",
      doorMode: slots.doorMode ?? "qr",
      eventType: slots.eventType ?? "annual-dinner",
      typeAssumed: slots.eventType === undefined ? true : (slots.typeAssumed ?? false),
      templateId: slots.templateId ?? null,
      seatingOff,
      idempotencyKey: randomUUID(),
    },
  };
}

/** The partial proposal the client renders while rows land: only
 * fields that have validated so far. Defaults land in the final
 * proposal, never in a partial. */
export async function assemblePartialProposal(
  slots: AiCreateSlots,
  ctx: AssembleContext,
): Promise<Partial<AiCreateProposal>> {
  const partial: Partial<AiCreateProposal> = {};
  const name = slots.name?.trim();
  if (name && nameSchema.safeParse(name).success) {
    partial.name = name;
    partial.nameAssumed = slots.nameAssumed ?? false;
  }
  if (slots.date) {
    const time = slots.time ?? CREATE_DEFAULT_TIME;
    partial.date = `${slots.date}T${time}:00`;
    partial.timeAssumed = slots.time === undefined ? true : (slots.timeAssumed ?? false);
  }
  if (slots.venueId !== undefined) {
    partial.venueId = slots.venueId;
    partial.venueAssumed = slots.venueAssumed ?? false;
    if (slots.venueId !== null) {
      if (await isBuiltInVenueId(slots.venueId)) {
        const venue = (await getVenue(slots.venueId)) ?? null;
        if (venue) {
          partial.venueName = venue.name;
          partial.seating = slots.seatingOff ? null : seatingForVenue(venue);
        }
      }
    } else {
      partial.venueName = null;
      partial.seating = null;
    }
  }
  if (slots.guestCount !== undefined) {
    partial.guestCount = slots.guestCount;
    partial.countExact = slots.countExact ?? false;
  }
  if (slots.meals) {
    partial.meals = slots.meals;
    partial.mealNames = slots.mealNames ?? [];
    partial.mealNamesAr = slots.mealNamesAr ?? [];
    partial.mealsAssumed = slots.mealsAssumed ?? false;
  }
  if (slots.eventType) {
    partial.eventType = slots.eventType;
    partial.typeAssumed = slots.typeAssumed ?? false;
  }
  return partial;
}

/** Which required slots are still missing, in question order
 * (what → when → where → how many → food). */
export function missingCreateSlots(slots: AiCreateSlots): Array<"name" | "date" | "place" | "count" | "meals"> {
  const missing: Array<"name" | "date" | "place" | "count" | "meals"> = [];
  if (!slots.name?.trim()) missing.push("name");
  if (!slots.date) missing.push("date");
  if (slots.venueId === undefined) missing.push("place");
  if (slots.guestCount === undefined) missing.push("count");
  if (slots.meals === undefined) missing.push("meals");
  return missing;
}

/** Structured summary parts for the running receipt. */
export function summarizeCreateSlots(
  slots: AiCreateSlots,
  venues: { id: string; name: string }[],
): AiCreateSummaryParts {
  const venue =
    slots.venueId !== undefined && slots.venueId !== null
      ? (venues.find((v) => v.id === slots.venueId)?.name ?? null)
      : null;
  return {
    eventName: slots.name ?? null,
    date: slots.date ?? null,
    time: slots.time ?? null,
    venueName: venue,
    noHall: slots.venueId === null,
    guestCount: slots.guestCount ?? null,
    countExact: slots.countExact ?? false,
    meals: slots.meals ?? null,
  };
}

// ---------------------------------------------------------------------------
// Context loading (account-scoped, own data only)
// ---------------------------------------------------------------------------

export interface CreateContext {
  venues: Venue[];
  defaultVenueId: string | null;
  defaultMealOptions: string[] | null;
  organizerName: string | null;
  /** The organizer's OWN templates (ids included, for chips). */
  templateNames: { id: string; name: string }[];
}

/** The host's own creation context: built-in halls, organizer
 * defaults, organizer name (for a suggested event name), and the
 * names of their OWN templates. Never another organizer's data. */
export async function loadCreateContext(accountId: string): Promise<CreateContext> {
  const venues = await listBuiltInVenues();
  const profile = await getOrganizerProfile(accountId);
  const templates = await listTemplates(accountId, null);
  return {
    venues,
    defaultVenueId: profile?.defaultVenueId ?? null,
    defaultMealOptions: profile?.defaultMealOptions ?? null,
    organizerName: profile?.displayName ?? profile?.organizationName ?? null,
    templateNames: templates.map((t) => ({ id: t.id, name: t.name })),
  };
}

/**
 * Resolve a template by name among the caller's OWN templates
 * only. A name that matches nothing is null — the caller asks
 * which template (chips of their own), never another organizer's
 * template as a candidate (isolation §7).
 */
export async function resolveOwnTemplateByName(
  name: string,
  accountId: string,
): Promise<
  | { id: string; name: string; snapshot: Parameters<typeof applyTemplateBase>[1] }
  | null
> {
  const templates = await listTemplates(accountId, null);
  const norm = (s: string): string => s.trim().toLowerCase();
  const want = norm(name);
  const found = templates.find(
    (t) => norm(t.name) === want || norm(t.name).includes(want) || want.includes(norm(t.name)),
  );
  if (!found) return null;
  return { id: found.id, name: found.name, snapshot: found.snapshot };
}

/** Load an owned template by id (confirm path) — ownership
 * re-checked server-side, never trusted from the client. The
 * FULL snapshot is returned: the chat path needs the slot base
 * (applyTemplateBase takes a subset) and the confirm path needs
 * the non-slot fields (templateCreateFields). */
export async function loadOwnedTemplate(
  templateId: string,
  accountId: string,
): Promise<TemplateSnapshot | null> {
  const template = await getTemplate(templateId);
  if (!template || template.ownerAccountId !== accountId) return null;
  return template.snapshot;
}

// ---------------------------------------------------------------------------
// Proposal stream runner (streamObject — rows land as they validate)
// ---------------------------------------------------------------------------

export type CreateStreamOutcome =
  | {
      outcome: "done";
      slots: AiCreateSlots;
      proposal: AiCreateProposal | null;
      pastDate: { given: string; suggested: string } | null;
      nextMonth: string | null;
      changed: string[];
      /** The host said to create it / that is everything. */
      wantsProposal: boolean;
      latencyMs: number;
    }
  | { outcome: "error"; errorCode: "R-MODEL" | "TIMEOUT" | "BUSY"; latencyMs: number };

export interface CreateStreamInput {
  prompt: string;
  prior: AiCreateSlots;
  venues: Venue[];
  defaultVenueId: string | null;
  signal: AbortSignal;
  model?: LanguageModel;
  now?: Date;
  /** Called with the partial proposal each time a new row validates. */
  onRow?: (partial: Partial<AiCreateProposal>) => void;
}

function mapCreateStreamError(err: unknown): "R-MODEL" | "TIMEOUT" | "BUSY" {
  const haystack = err instanceof Error ? `${err.name} ${err.message}` : "";
  const statusCode = (err as { statusCode?: number } | null)?.statusCode;
  if (statusCode === 429 || /(^|[^0-9])429([^0-9]|$)/.test(haystack)) return "BUSY";
  if (/timed? ?out/i.test(haystack)) return "TIMEOUT";
  return "R-MODEL";
}

/**
 * Stream the extraction, merging each partial into the slots and
 * emitting newly-validated rows. A row is emitted only when its
 * value fully validates server-side (the same validators the
 * manual form runs); a partial that fails validation yields
 * nothing. The final object is merged once more and assembled —
 * `proposal` is set only when every required slot validates.
 * No silent restart on a mid-stream failure (D-B6): the caller
 * renders the error screen + Try again.
 */
export async function runCreateProposalStream(
  input: CreateStreamInput,
  model: LanguageModel,
): Promise<CreateStreamOutcome> {
  const started = Date.now();
  const now = input.now ?? new Date();
  let slots: AiCreateSlots = { ...input.prior };
  let pastDate: CreateMergeResult["pastDate"] = null;
  let nextMonth: string | null = null;
  let changed: string[] = [];
  let lastEmitted = "";
  // `streamObject` in ai 7.1.4 does not accept the `timeout`
  // option (`streamText` does — its call type carries it), so the
  // same budgets are enforced here with timers on an owned
  // AbortController: 15 s first chunk / 15 s between chunks /
  // 30 s total. A client abort propagates through the same
  // controller (T-ST.5 pattern from runChatStream).
  const controller = new AbortController();
  let timedOut = false;
  const totalTimer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 30_000);
  let chunkTimer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 15_000);
  const onClientAbort = (): void => controller.abort();
  input.signal.addEventListener("abort", onClientAbort);
  try {
    const result = streamObject({
      model,
      schema: createExtractionSchema,
      prompt: input.prompt,
      maxRetries: 0,
      abortSignal: controller.signal,
    });
    for await (const partial of result.partialObjectStream) {
      clearTimeout(chunkTimer);
      chunkTimer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 15_000);
      if (input.signal.aborted) break;
      const merged = mergeCreateSlots(
        slots,
        {
          name: partial.name ?? null,
          dateText: partial.dateText ?? null,
          timeText: partial.timeText ?? null,
          venueName: partial.venueName ?? null,
          guestCount: partial.guestCount ?? null,
          countExact: partial.countExact ?? false,
          meals: partial.meals ?? null,
          mealNames: partial.mealNames
            ? partial.mealNames.filter((n): n is string => !!n)
            : null,
          eventType: partial.eventType ?? null,
          templateName: partial.templateName ?? null,
          wantsProposal: partial.wantsProposal ?? false,
        },
        { venues: input.venues, defaultVenueId: input.defaultVenueId, now },
      );
      slots = merged.slots;
      if (merged.pastDate) pastDate = merged.pastDate;
      if (merged.nextMonth) nextMonth = merged.nextMonth;
      changed = [...new Set([...changed, ...merged.changed])];
      if (input.onRow) {
        const partialProposal = await assemblePartialProposal(slots, {
          venues: input.venues,
        });
        const key = JSON.stringify(partialProposal);
        if (key !== lastEmitted) {
          lastEmitted = key;
          input.onRow(partialProposal);
        }
      }
    }
    const final = await result.object;
    const merged = mergeCreateSlots(
      slots,
      {
        name: final.name ?? null,
        dateText: final.dateText ?? null,
        timeText: final.timeText ?? null,
        venueName: final.venueName ?? null,
        guestCount: final.guestCount ?? null,
        countExact: final.countExact ?? false,
        meals: final.meals ?? null,
        mealNames: final.mealNames ?? null,
        eventType: final.eventType ?? null,
        templateName: final.templateName ?? null,
        wantsProposal: final.wantsProposal ?? false,
      },
      { venues: input.venues, defaultVenueId: input.defaultVenueId, now },
    );
    slots = merged.slots;
    if (merged.pastDate) pastDate = merged.pastDate;
    if (merged.nextMonth) nextMonth = merged.nextMonth;
    changed = [...new Set([...changed, ...merged.changed])];
    const assembled = await assembleCreateProposal(slots, { venues: input.venues });
    return {
      outcome: "done",
      slots,
      proposal: assembled.ok ? assembled.proposal : null,
      pastDate,
      nextMonth,
      changed,
      wantsProposal: final.wantsProposal ?? false,
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    if (timedOut || input.signal.aborted) {
      return { outcome: "error", errorCode: "TIMEOUT", latencyMs: Date.now() - started };
    }
    return { outcome: "error", errorCode: mapCreateStreamError(err), latencyMs: Date.now() - started };
  } finally {
    clearTimeout(totalTimer);
    clearTimeout(chunkTimer);
    input.signal.removeEventListener("abort", onClientAbort);
  }
}

// ---------------------------------------------------------------------------
// Confirm-side validation — the proposal the client sends back is
// re-validated in full before any write (client validation is
// cosmetic; the confirm gate is the authority).
// ---------------------------------------------------------------------------

/** Map a validated proposal (+ template extras) to the shared
 * create input. Guest count is a planning number — never stored,
 * never mapped (D-EC8). */
export function proposalToCreateInput(
  proposal: AiCreateProposal,
  templateFields: Partial<CreateEventBody> = {},
): CreateEventBody {
  return {
    name: proposal.name,
    date: proposal.date,
    venueId: proposal.venueId ?? undefined,
    eventType: proposal.eventType,
    linkMode: proposal.linkMode,
    doorMode: proposal.doorMode,
    mealOptions: proposal.meals === "none" ? [] : proposal.mealNames,
    mealOptionsAr: proposal.meals === "none" ? [] : proposal.mealNamesAr,
    ...templateFields,
    // The proposal's own values win over the template base (the
    // host may have changed every row on the card after the base
    // was applied — the card is the correction surface).
    seatingOff: proposal.seatingOff ? true : templateFields.seatingOff,
  };
}

/**
 * Validate a client-sent proposal for the confirm gate: schema,
 * then the same checks `assembleCreateProposal` runs (name, future
 * date, venue exists + not retired, count, meal names). Returns
 * the create input on success, the failing row otherwise.
 */
export async function validateCreateProposal(
  raw: unknown,
): Promise<
  | { ok: true; proposal: AiCreateProposal; input: CreateEventBody }
  | { ok: false; field: "name" | "date" | "place" | "count" | "meals" | "proposal" }
> {
  const parsed = createProposalSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, field: "proposal" };
  const proposal = parsed.data;
  const name = proposal.name.trim();
  if (!name || !nameSchema.safeParse(name).success) return { ok: false, field: "name" };
  if (!futureEventDateSchema.safeParse(proposal.date).success) {
    return { ok: false, field: "date" };
  }
  if (proposal.venueId !== null) {
    if (!(await isBuiltInVenueId(proposal.venueId))) return { ok: false, field: "place" };
  }
  if (proposal.guestCount < 1 || proposal.guestCount > 1000) {
    return { ok: false, field: "count" };
  }
  if (
    proposal.meals !== "none" &&
    !proposal.mealNames.every((n) => mealOptionEnSchema.safeParse(n).success)
  ) {
    return { ok: false, field: "meals" };
  }
  return { ok: true, proposal, input: proposalToCreateInput(proposal) };
}
