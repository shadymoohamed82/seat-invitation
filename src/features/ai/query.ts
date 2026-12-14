/**
 * AI Stage 3 — organizer data-query (slice 4, 2026-12-14).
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
 * are never selected; guest NAMES appear only in the pending-names
 * tool (names/event details are the allowed boundary). Sample
 * guests (`is_sample = 1`, demo only) are excluded from name lists,
 * and demo scope never reaches here (route refuses first).
 */
import { getDb, rows } from "@/lib/db";
import { eventStats } from "@/lib/events";
import type { AiLanguage } from "@/lib/ai-types";

export type OrgQueryIntent =
  | "counts"
  | "meals"
  | "pending-names"
  | "my-events"
  | "attendance";

/** Server-resolved scope only — never body-supplied authority. */
export interface OrgQueryScope {
  /** Signed-in account id, or null for a secret-link host. */
  accountId: string | null;
  /** The one authorized event, or null for account-wide scope. */
  eventId: string | null;
}

export interface OrgQueryAnswer {
  text: string;
  sources: string[];
}

const MAX_EVENTS = 50;
const MAX_NAMES = 20;

// ---------------------------------------------------------------------------
// Intent classification (deterministic; writing intent wins in the route)
// ---------------------------------------------------------------------------

const INTENT_RULES: Array<{ intent: OrgQueryIntent; re: RegExp }> = [
  {
    intent: "pending-names",
    re: /who (hasn'?t|has not|didn'?t) (replied|responded|answered)|still (haven'?t|hasn'?t) replied|مين (لسه )?(مرد|ما رد)|لم يرد|لسه مردوش/i,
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
  return intent === "my-events";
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

async function ownEvents(scope: OrgQueryScope): Promise<OwnEvent[]> {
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
         ORDER BY date DESC LIMIT ${MAX_EVENTS}`,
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

function withSources(lang: AiLanguage, body: string, sources: string[]): OrgQueryAnswer {
  return { text: `${body}\n${sources.join("\n")}`, sources };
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
    return withSources(lang, body, [sourceLine(lang, lang === "ar" ? "أعداد الفعالية" : "event counts", ev)]);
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
  return withSources(lang, [head, ...lines].join("\n"), sources);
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
  return withSources(lang, body, [sourceLine(lang, lang === "ar" ? "أعداد الوجبات" : "meal counts", ev)]);
}

async function pendingNamesAnswer(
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
           AND g.status = 'INVITED' AND g.approved = 1 AND g.is_sample = 0
         ORDER BY g.name ASC LIMIT ${MAX_NAMES + 1}`,
      )
      .all(...params),
  );
  const names = found.slice(0, MAX_NAMES).map((r) => String(r.name));
  const more = found.length > MAX_NAMES;
  const body =
    names.length === 0
      ? lang === "ar"
        ? `كل المدعوين في «${ev.name}» ردّوا خلاص.`
        : `Everyone invited to ${ev.name} has replied.`
      : lang === "ar"
        ? `اللي لسه مردّوش في «${ev.name}»: ${names.join("، ")}${more ? "، وغيرهم" : ""}.`
        : `Still to reply for ${ev.name}: ${names.join(", ")}${more ? ", and more" : ""}.`;
  return withSources(lang, body, [sourceLine(lang, lang === "ar" ? "قائمة الضيوف" : "guest list", ev)]);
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
  return withSources(lang, lines.join("\n"), sources);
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
    case "meals":
    case "pending-names": {
      if (events.length !== 1) return { kind: "pick-event" };
      const answer =
        intent === "meals"
          ? await mealsAnswer(events[0], language)
          : await pendingNamesAnswer(scope, events[0], language);
      return { kind: "answer", answer };
    }
  }
}
