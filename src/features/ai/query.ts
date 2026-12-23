/**
 * AI Stage 3 — organizer data-query (slice 4, 2026-12-14;
 * expanded intents + phrasing contract same slice, premium round).
 *
 * Deterministic computation, no model in the number path (DESIGN.md
 * in the slice package): intent is classified by EN/AR keyword rules
 * (same pattern as the writing classifier), an allowlisted tool runs
 * parameterized SQL with the ownership predicate IN the query, and
 * the answer is rendered from templates. No raw SQL ever comes from
 * the user or a model; the only parameters are the server-resolved
 * scope ids. Numbers come from the same `eventStats` the dashboard
 * renders (via the registered `@/lib/events` shim, R3), so the
 * assistant can never disagree with the dashboard.
 *
 * Minimisation: named columns only; phones, tokens and entry codes
 * are never selected; guest NAMES appear only in name-list tools
 * and only in the organizer-facing answer. Sample guests are
 * excluded from name lists; demo scope never reaches here.
 * `body` + `protectedTerms` feed query-phrasing.ts, which replaces
 * every protected term (guest/event/meal name) with a placeholder
 * before any prompt is built — no guest data reaches the model —
 * then restores names deterministically after exact-number
 * validation; sources are appended deterministically, template
 * is the fallback.
 */
import { getDb, rows } from "@/lib/db";
import { eventStats } from "@/lib/events";
import type { AiLanguage } from "@/lib/ai-types";

export type OrgQueryIntent =
  | "counts"
  | "meals"
  | "pending-names"
  | "my-events"
  | "attendance"
  | "approvals"
  | "declined-names"
  | "arrived-names"
  | "confirmed-names"
  | "response-rate"
  | "upcoming"
  | "shortfalls"
  | "waitlist-names"
  | "vip-names";

/** Server-resolved scope only — never body-supplied authority. */
export interface OrgQueryScope {
  /** Signed-in account id, or null for a secret-link host. */
  accountId: string | null;
  /** The one authorized event, or null for account-wide scope. */
  eventId: string | null;
}

export interface OrgQueryAnswer {
  text: string;
  /** Deterministic body without source lines — the ONLY text the
   * phrasing model may see or rewrite (query-phrasing.ts). */
  body: string;
  sources: string[];
  /** Event/guest/meal names that must survive phrasing verbatim. */
  protectedTerms: string[];
}

const MAX_EVENTS = 50;
const MAX_NAMES = 20;

// ---------------------------------------------------------------------------
// Intent classification (deterministic; writing intent wins in the route)
// ---------------------------------------------------------------------------

const INTENT_RULES: Array<{ intent: OrgQueryIntent; re: RegExp }> = [
  {
    intent: "pending-names",
    re: /who (hasn'?t|has not|didn'?t) (replied|responded|answered|confirmed)|still (haven'?t|hasn'?t) (replied|confirmed)|not confirmed yet|مين (لسه )?(مرد|ما رد|مأكدش|ما أكد)|لم يرد|لسه مردوش|لسه مأكدوش/i,
  },
  {
    intent: "approvals",
    re: /waiting for (my |your )?approval|pending approval|approval requests?|needs? (my |your )?approval|مستني(ين)? (ال)?موافقة|بانتظار الموافقة|طلبات الموافقة|محتاج(ين)? موافقتي|مين مستني موافقتي/i,
  },
  {
    intent: "declined-names",
    re: /who (has )?declined|who said no|who can'?t come|مين اعتذر|المعتذرين مين|مين مش جاي/i,
  },
  {
    intent: "arrived-names",
    re: /who (has )?(arrived|checked in|came)|who is here( already)?|مين (وصل|حضر|جه|موجود)/i,
  },
  {
    intent: "confirmed-names",
    re: /who (has )?confirmed|مين أكّ?د/i,
  },
  {
    intent: "waitlist-names",
    re: /waitlist|waiting list|قائمة الانتظار|مين في الانتظار|اللي في الانتظار/i,
  },
  {
    intent: "vip-names",
    re: /\bvips?\b|الضيوف المميزين|المميزين مين/i,
  },
  {
    intent: "shortfalls",
    re: /short of seats|still needs? (more )?seats|seat shortfalls?|ناقص(ه|هم) (كراسي|مقاعد)|محتاج(ين)? كراسي/i,
  },
  {
    intent: "response-rate",
    re: /response rate|reply rate|نسبة الرد/i,
  },
  {
    intent: "upcoming",
    re: /upcoming events?|next event|أقرب فعالية|الفعاليات (الجاية|القادمة)|المناسبات الجاية/i,
  },
  {
    intent: "attendance",
    re: /attendance|no[- ]?shows?|how many (came|showed up|attended)|نسبة الحضور|كام واحد (جه|حضر)|لم يحضر|الغياب/i,
  },
  {
    intent: "meals",
    re: /meals?|catering|food counts?|الوجبات|وجبة|الأكل/i,
  },
  {
    intent: "my-events",
    re: /my events|all (my )?events|across (my )?events|فعالياتي|كل الفعاليات|مناسباتي/i,
  },
  {
    intent: "counts",
    re: /how many|count|numbers?|confirmed|pending|declined|arrived|invited|كام|عدد|أكدوا|المؤكدين|المعتذرين|المدعوين|لسه مردوش|وصل/i,
  },
];

/** Classify a data question, or null when it is not one we can
 * answer from the allowlist (the route then falls through to the
 * writing classifier / honest notYet line — never a guessed number). */
export function classifyOrganizerQuery(message: string): OrgQueryIntent | null {
  const m = message.trim();
  if (!m) return null;
  for (const rule of INTENT_RULES) {
    if (rule.re.test(m)) return rule.intent;
  }
  return null;
}

/** Writing wins only on an explicit writing verb: noun rules in
 * the writing classifier ("invited" contains "invit") must not
 * hijack a data question like "How many invited?". */
const EXPLICIT_WRITING_RE =
  /write|draft|compose|remind|thank|اكتب|صياغة|مسودة|تذكير|ذكّر|شكر/i;

export function queryBeatsWriting(message: string, writingClassified: boolean): boolean {
  return !writingClassified || !EXPLICIT_WRITING_RE.test(message);
}

/** Cross-event intents need an account; a secret-link host gets the
 * sign-in line instead of data (route-enforced, pinned here). */
export function isCrossEventIntent(intent: OrgQueryIntent): boolean {
  return intent === "my-events" || intent === "upcoming";
}

// ---------------------------------------------------------------------------
// Scope resolution in SQL (ownership predicate, defence in depth: even
// if a caller passes another account's event id, the row never returns)
// ---------------------------------------------------------------------------

interface OwnEvent {
  id: string;
  name: string;
  date: string;
}

async function ownEvents(scope: OrgQueryScope, order: "ASC" | "DESC" = "DESC"): Promise<OwnEvent[]> {
  const db = await getDb();
  const clauses: string[] = [];
  const params: string[] = [];
  if (scope.accountId) {
    clauses.push("owner_account_id = ?");
    params.push(scope.accountId);
  }
  if (scope.eventId) {
    clauses.push("id = ?");
    params.push(scope.eventId);
  }
  if (clauses.length === 0) return [];
  const found = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT id, name, date FROM events WHERE ${clauses.join(" AND ")}
         ORDER BY date ${order} LIMIT ${MAX_EVENTS}`,
      )
      .all(...params),
  );
  return found.map((r) => ({
    id: String(r.id),
    name: String(r.name ?? ""),
    date: String(r.date ?? ""),
  }));
}

function sourceLine(lang: AiLanguage, tool: string, ev: OwnEvent): string {
  const day = ev.date.slice(0, 10);
  return lang === "ar"
    ? `المصدر: ${tool} · ${ev.name} · ${day}`
    : `Source: ${tool} · ${ev.name} · ${day}`;
}

function withSources(
  body: string,
  sources: string[],
  protectedTerms: string[] = [],
): OrgQueryAnswer {
  const text = sources.length > 0 ? `${body}\n${sources.join("\n")}` : body;
  return { text, body, sources, protectedTerms: [...new Set(protectedTerms.filter(Boolean))] };
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

async function countsAnswer(
  events: OwnEvent[],
  lang: AiLanguage,
): Promise<OrgQueryAnswer> {
  if (events.length === 1) {
    const ev = events[0];
    const s = await eventStats(ev.id);
    const body =
      lang === "ar"
        ? `في «${ev.name}»: المدعوون ${s.invited}، المؤكدون ${s.confirmed}، لسه مردّوش ${s.pending}، المعتذرون ${s.declined}، واللي وصلوا ${s.arrived}.`
        : `For ${ev.name}: ${s.invited} invited, ${s.confirmed} confirmed, ${s.pending} still to reply, ${s.declined} declined, ${s.arrived} arrived.`;
    return withSources(body, [sourceLine(lang, lang === "ar" ? "أعداد الفعالية" : "event counts", ev)], [ev.name]);
  }
  return myEventsAnswer(events, lang);
}

async function myEventsAnswer(
  events: OwnEvent[],
  lang: AiLanguage,
): Promise<OrgQueryAnswer> {
  const lines: string[] = [];
  const sources: string[] = [];
  let invited = 0;
  let confirmed = 0;
  let pending = 0;
  for (const ev of events) {
    const s = await eventStats(ev.id);
    invited += s.invited;
    confirmed += s.confirmed;
    pending += s.pending;
    lines.push(
      lang === "ar"
        ? `«${ev.name}» (${ev.date.slice(0, 10)}): مدعوون ${s.invited}، مؤكدون ${s.confirmed}، لسه مردّوش ${s.pending}.`
        : `${ev.name} (${ev.date.slice(0, 10)}): ${s.invited} invited, ${s.confirmed} confirmed, ${s.pending} still to reply.`,
    );
    sources.push(sourceLine(lang, lang === "ar" ? "أعداد الفعالية" : "event counts", ev));
  }
  const head =
    lang === "ar"
      ? `عندك ${events.length} فعالية: إجمالي المدعوين ${invited}، المؤكدين ${confirmed}، واللي لسه مردّوش ${pending}.`
      : `You have ${events.length} events: ${invited} invited in total, ${confirmed} confirmed, ${pending} still to reply.`;
  return withSources([head, ...lines].join("\n"), sources, events.map((e) => e.name));
}

async function mealsAnswer(ev: OwnEvent, lang: AiLanguage): Promise<OrgQueryAnswer> {
  const s = await eventStats(ev.id);
  const entries = Object.entries(s.meals).filter(([, n]) => n > 0);
  const body =
    entries.length === 0
      ? lang === "ar"
        ? `لسه مفيش اختيارات وجبات متسجلة في «${ev.name}».`
        : `No meal choices recorded yet for ${ev.name}.`
      : lang === "ar"
        ? `وجبات «${ev.name}»: ${entries.map(([m, n]) => `${m} × ${n}`).join("، ")}.`
        : `Meals for ${ev.name}: ${entries.map(([m, n]) => `${m} × ${n}`).join(", ")}.`;
  return withSources(body, [sourceLine(lang, lang === "ar" ? "أعداد الوجبات" : "meal counts", ev)], [ev.name, ...entries.map(([m]) => m)]);
}

type NamesIntent =
  | "pending-names"
  | "approvals"
  | "declined-names"
  | "arrived-names"
  | "confirmed-names"
  | "waitlist-names"
  | "vip-names";

/** Allowlisted status predicates — literals chosen by intent in
 * code, never from the user or a model. Approvals mirrors the
 * dashboard pendingApproval filter exactly (stats.ts). */
const NAMES_PREDICATE: Record<NamesIntent, string> = {
  "pending-names": "g.status = 'INVITED' AND g.approved = 1",
  approvals: "g.status IN ('INVITED', 'CONFIRMED') AND g.approved = 0",
  "declined-names": "g.status = 'DECLINED' AND g.approved = 1",
  "arrived-names": "g.status = 'ARRIVED' AND g.approved = 1",
  // Dashboard rule: confirmed includes arrived.
  "confirmed-names": "g.status IN ('CONFIRMED', 'ARRIVED') AND g.approved = 1",
  "waitlist-names": "g.waitlist_at IS NOT NULL AND g.approved = 1",
  "vip-names": "g.is_vip = 1 AND g.approved = 1",
};

function namesBody(
  intent: NamesIntent,
  ev: OwnEvent,
  names: string[],
  more: boolean,
  people: number,
  lang: AiLanguage,
): string {
  const list = names.join(lang === "ar" ? "، " : ", ") + (more ? (lang === "ar" ? "، وغيرهم" : ", and more") : "");
  if (lang === "ar") {
    if (names.length === 0) {
      return {
        "pending-names": `كل المدعوين في «${ev.name}» ردّوا خلاص.`,
        approvals: `مفيش حد مستني موافقتك في «${ev.name}».`,
        "declined-names": `لسه محدش اعتذر عن «${ev.name}».`,
        "arrived-names": `لسه محدش وصل «${ev.name}».`,
        "confirmed-names": `لسه محدش أكّد حضور «${ev.name}».`,
        "waitlist-names": `مفيش حد في قائمة الانتظار في «${ev.name}».`,
        "vip-names": `مفيش ضيوف مميزين متعلمين في «${ev.name}».`,
      }[intent];
    }
    return {
      "pending-names": `اللي لسه مردّوش في «${ev.name}»: ${list}.`,
      approvals: `المستنيين موافقتك في «${ev.name}»: ${list} (${people} شخص).`,
      "declined-names": `المعتذرون عن «${ev.name}»: ${list}.`,
      "arrived-names": `اللي وصلوا «${ev.name}»: ${list}.`,
      "confirmed-names": `المؤكدون في «${ev.name}»: ${list}.`,
      "waitlist-names": `اللي في قائمة الانتظار في «${ev.name}»: ${list}.`,
      "vip-names": `الضيوف المميزون في «${ev.name}»: ${list}.`,
    }[intent];
  }
  if (names.length === 0) {
    return {
      "pending-names": `Everyone invited to ${ev.name} has replied.`,
      approvals: `No one is waiting for your approval for ${ev.name}.`,
      "declined-names": `No one has declined ${ev.name} yet.`,
      "arrived-names": `No one has arrived at ${ev.name} yet.`,
      "confirmed-names": `No one has confirmed ${ev.name} yet.`,
      "waitlist-names": `No one is on the waitlist for ${ev.name}.`,
      "vip-names": `No VIP guests are marked for ${ev.name}.`,
    }[intent];
  }
  return {
    "pending-names": `Still to reply for ${ev.name}: ${list}.`,
    approvals: `Waiting for your approval for ${ev.name}: ${list} (${people} people).`,
    "declined-names": `Declined for ${ev.name}: ${list}.`,
    "arrived-names": `Arrived at ${ev.name}: ${list}.`,
    "confirmed-names": `Confirmed for ${ev.name}: ${list}.`,
    "waitlist-names": `On the waitlist for ${ev.name}: ${list}.`,
    "vip-names": `VIP guests for ${ev.name}: ${list}.`,
  }[intent];
}

async function namesAnswer(
  intent: NamesIntent,
  scope: OrgQueryScope,
  ev: OwnEvent,
  lang: AiLanguage,
): Promise<OrgQueryAnswer> {
  const db = await getDb();
  // Ownership predicate repeated in THIS query (join), names only.
  const ownerClause = scope.accountId ? "AND e.owner_account_id = ?" : "";
  const params = scope.accountId ? [ev.id, scope.accountId] : [ev.id];
  const found = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT g.name AS name FROM guests g
         JOIN events e ON e.id = g.event_id
         WHERE g.event_id = ? ${ownerClause}
           AND ${NAMES_PREDICATE[intent]} AND g.is_sample = 0
         ORDER BY g.name ASC LIMIT ${MAX_NAMES + 1}`,
      )
      .all(...params),
  );
  const names = found.slice(0, MAX_NAMES).map((r) => String(r.name));
  const people =
    intent === "approvals" ? (await eventStats(ev.id)).pendingApproval : 0;
  const body = namesBody(intent, ev, names, found.length > MAX_NAMES, people, lang);
  return withSources(
    body,
    [sourceLine(lang, lang === "ar" ? "قائمة الضيوف" : "guest list", ev)],
    [ev.name, ...names],
  );
}

async function responseRateAnswer(ev: OwnEvent, lang: AiLanguage): Promise<OrgQueryAnswer> {
  const s = await eventStats(ev.id);
  const replied = s.invited - s.pending;
  const pct = s.invited === 0 ? 0 : Math.round((replied / s.invited) * 100);
  const body =
    lang === "ar"
      ? `«${ev.name}»: ردّ ${replied} من ${s.invited} (${pct}٪)، ولسه ${s.pending} مردّوش.`
      : `${ev.name}: ${replied} of ${s.invited} replied (${pct}%), ${s.pending} still to reply.`;
  return withSources(
    body,
    [sourceLine(lang, lang === "ar" ? "أعداد الفعالية" : "event counts", ev)],
    [ev.name],
  );
}

async function shortfallsAnswer(ev: OwnEvent, lang: AiLanguage): Promise<OrgQueryAnswer> {
  const s = await eventStats(ev.id);
  // Cost bound (2026-12-23): cap the list like namesAnswer
  // (MAX_NAMES + and-more). This body is the phrasing model's
  // prompt; joining every shortfall guest made prompt size — and
  // the protectedTerms validation scan — grow with the guest
  // count for a cosmetic reword. The total stays stated so the
  // organizer still sees the full scale; the dashboard list
  // (eventStats) is untouched and remains complete.
  const shown = s.shortfalls.slice(0, MAX_NAMES);
  const more = s.shortfalls.length > MAX_NAMES;
  const body =
    s.shortfalls.length === 0
      ? lang === "ar"
        ? `مفيش حد ناقصه كراسي في «${ev.name}».`
        : `No one is short of seats for ${ev.name}.`
      : lang === "ar"
        ? `الناقصهم كراسي في «${ev.name}»: ${shown.map((x) => `${x.guestName} ناقصه ${x.missing}`).join("، ")}${more ? `، وغيرهم (${s.shortfalls.length} ضيف إجمالاً)` : ""}.`
        : `Short of seats for ${ev.name}: ${shown.map((x) => `${x.guestName} needs ${x.missing} more`).join(", ")}${more ? `, and more (${s.shortfalls.length} guests in total)` : ""}.`;
  return withSources(
    body,
    [sourceLine(lang, lang === "ar" ? "أعداد الكراسي" : "seat counts", ev)],
    [ev.name, ...shown.map((x) => x.guestName)],
  );
}

async function upcomingAnswer(
  scope: OrgQueryScope,
  lang: AiLanguage,
): Promise<OrgQueryAnswer> {
  const all = await ownEvents(scope, "ASC");
  const now = Date.now();
  const upcoming = all
    .filter((ev) => {
      const t = new Date(ev.date).getTime();
      return !Number.isNaN(t) && t >= now;
    })
    .slice(0, 10);
  if (upcoming.length === 0) {
    // No numbers, nothing to cite — honest empty, never invented.
    return withSources(
      lang === "ar" ? "مفيش فعاليات جاية عندك." : "You have no upcoming events.",
      [],
      [],
    );
  }
  const lines: string[] = [];
  const sources: string[] = [];
  for (const ev of upcoming) {
    const s = await eventStats(ev.id);
    lines.push(
      lang === "ar"
        ? `«${ev.name}» (${ev.date.slice(0, 10)}): مدعوون ${s.invited}، مؤكدون ${s.confirmed}، لسه مردّوش ${s.pending}.`
        : `${ev.name} (${ev.date.slice(0, 10)}): ${s.invited} invited, ${s.confirmed} confirmed, ${s.pending} still to reply.`,
    );
    sources.push(sourceLine(lang, lang === "ar" ? "أعداد الفعالية" : "event counts", ev));
  }
  const head =
    lang === "ar"
      ? `أقرب فعالية جاية: «${upcoming[0].name}» يوم ${upcoming[0].date.slice(0, 10)}.`
      : `Your next event is ${upcoming[0].name} on ${upcoming[0].date.slice(0, 10)}.`;
  return withSources([head, ...lines].join("\n"), sources, upcoming.map((e) => e.name));
}

async function attendanceAnswer(
  events: OwnEvent[],
  lang: AiLanguage,
): Promise<OrgQueryAnswer | null> {
  const now = Date.now();
  const past = events.filter((ev) => {
    const t = new Date(ev.date).getTime();
    return !Number.isNaN(t) && t < now;
  });
  if (past.length === 0) return null;
  const lines: string[] = [];
  const sources: string[] = [];
  for (const ev of past) {
    const s = await eventStats(ev.id);
    const base = s.invited - s.declined;
    const noShow = Math.max(0, base - s.arrived);
    lines.push(
      lang === "ar"
        ? `«${ev.name}»: حضر ${s.arrived} من ${base} (${s.attendancePct}٪)، واللي مجوش ${noShow}.`
        : `${ev.name}: ${s.arrived} of ${base} attended (${s.attendancePct}%), ${noShow} did not come.`,
    );
    sources.push(sourceLine(lang, lang === "ar" ? "أعداد الحضور" : "attendance counts", ev));
  }
  return withSources(lines.join("\n"), sources, past.map((e) => e.name));
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export type OrgQueryResult =
  | { kind: "answer"; answer: OrgQueryAnswer }
  | { kind: "pick-event" }
  | { kind: "none" };

/**
 * Run one allowlisted query for a server-resolved scope. Returns
 * "none" when the scope owns no matching event (cross-account ids
 * land here — empty, never another tenant's numbers) and
 * "pick-event" when a single-event tool has no single event.
 */
export async function runOrganizerQuery(
  intent: OrgQueryIntent,
  scope: OrgQueryScope,
  language: AiLanguage,
): Promise<OrgQueryResult> {
  const events = await ownEvents(scope);
  if (events.length === 0) return { kind: "none" };
  switch (intent) {
    case "counts":
      return { kind: "answer", answer: await countsAnswer(events, language) };
    case "my-events":
      return { kind: "answer", answer: await myEventsAnswer(events, language) };
    case "attendance": {
      const answer = await attendanceAnswer(events, language);
      return answer ? { kind: "answer", answer } : { kind: "none" };
    }
    case "upcoming":
      return { kind: "answer", answer: await upcomingAnswer(scope, language) };
    case "meals":
    case "pending-names":
    case "approvals":
    case "declined-names":
    case "arrived-names":
    case "confirmed-names":
    case "waitlist-names":
    case "vip-names":
    case "response-rate":
    case "shortfalls": {
      if (events.length !== 1) return { kind: "pick-event" };
      const ev = events[0];
      const answer =
        intent === "meals"
          ? await mealsAnswer(ev, language)
          : intent === "response-rate"
            ? await responseRateAnswer(ev, language)
            : intent === "shortfalls"
              ? await shortfallsAnswer(ev, language)
              : await namesAnswer(intent, scope, ev, language);
      return { kind: "answer", answer };
    }
  }
}
