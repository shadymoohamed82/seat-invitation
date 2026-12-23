/**
 * AI shared types + vocabulary (feature-boundaries row 7, D-FB3).
 *
 * ONE source for the kind/tone/language/refusal unions, the scope
 * shape, caps, AiError and the draft/writing fact shapes: the AI
 * feature leaves, the assistant shell (type-only) and the routes
 * all read them here, so no leaf imports a sibling leaf (R2) and
 * no leaf imports the feature index (the old type-only cycle).
 * Client components import TYPES only from this file (erased);
 * values (crypto scope hash, AiError) are server-only.
 *
 * Direction 3 AI, stage 1 — shared types.
 *
 * Stage 1 is the writing assistant only: the host drafts invitations,
 * reminders and thank-yous, edits, approves, and sends via WhatsApp.
 * NEVER automatic sending. No per-guest bulk personalisation, no
 * recipient choosing by the AI, no learning from past messages, no
 * free-form chat box, no draft history/library.
 */
import crypto from "node:crypto";

export const WRITE_PROMPT_VERSION = "write-v1" as const;

/** 15 s bound on the text call (decided, PROPOSAL §2.1) — NOT the
 * 30 s vision timeout. Three layers: provider abort, route race,
 * client-side abort in the sheet. */
export const AI_TEXT_TIMEOUT_MS = 15_000 as const;

export type AiKind =
  | "invitation"
  | "reminder"
  | "thank-you"
  | "note"
  | "story"
  | "programme";
export type AiTone = "warm" | "formal" | "joyful";
export type AiLanguage = "en" | "ar";

/** Word caps, counted after stripping the `[Guest Name]` placeholder
 * token (brief §9e rule 3). Invitation drafts additionally fit the
 * 200-char `events.invite_text` column (INVITATION_MAX_CHARS).
 * `note` is the assistant-panel kind for the door-mode team note
 * (2026-12-11): a short explanatory note, no placeholder, no
 * 200-char cap — it lands via clipboard, never in a guest field. */
export const DRAFT_WORD_CAPS: Record<AiKind, number> = {
  invitation: 120,
  reminder: 50,
  "thank-you": 40,
  note: 120,
  // Slice C: the editor's own fields. A story is a short paragraph;
  // a programme is at most six timed lines.
  story: 90,
  programme: 60,
};
export const INVITATION_MAX_CHARS = 200 as const;

/** Stage-1 content refusals (HTTP 200, never 403/404 — status codes
 * are an oracle). R-QUOTA / R-MODEL are transport states, not content
 * refusals, and ride on 429 / 400 instead. */
export type AiRefusalCode = "R-1X" | "R-1G" | "R-EMPTY" | "R-INJ";

/**
 * The scope everything hangs on. Server-side only, resolved before
 * any model call and before any retrieval; a missing scope fails
 * closed (403 AI_SCOPE_MISSING, no model call). Scope narrows, never
 * widens, down the call chain — it is a required, non-nullable first
 * argument to the context builder, the prompt builder and the
 * telemetry writer.
 *
 * `preview` is the one scope the brief did not name: event creation
 * has no event row yet, so there is nothing to scope to — the sheet
 * drafts from the host's own typed facts only (name/date/venue as
 * typed in the form). A preview scope reads NO database row, carries
 * NO tenant data, and is rate-limited per identity like every other
 * scope. It exists only so the creation entry point (§1b) can draft
 * before the event is saved; the moment the event exists, drafting
 * uses the `event` scope. Recorded as a deviation in the build report.
 *
 * `account` is the assistant-panel scope for /home (2026-12-11):
 * the signed-in organizer, across their own events. Writing with
 * an account scope always names an event first (the panel asks
 * which event — PICK_EVENT) and then narrows to that event's scope;
 * the account scope itself never reaches the model.
 *
 * `guest` is the stage-2 scope (guest token, one guest row). The
 * kind exists from the shell step so the union is complete; no code
 * path resolves it yet, and the chat route refuses guest tokens
 * with 403 (T-SH.1).
 */
export type AiScope =
  | {
      kind: "event";
      eventId: string;
      accountId: string | null;
      via: "account" | "secret";
      scopeHash: string;
    }
  | {
      kind: "demo";
      eventId: string;
      accountId: null;
      via: "demo";
      scopeHash: string;
    }
  | {
      kind: "preview";
      eventId: null;
      accountId: string | null;
      via: "preview";
      scopeHash: string;
    }
  | {
      kind: "account";
      eventId: null;
      accountId: string;
      via: "account";
      scopeHash: string;
    }
  | {
      kind: "guest";
      eventId: string;
      accountId: null;
      via: "guest";
      scopeHash: string;
    };

export function scopeHashFor(kind: "event" | "demo" | "preview" | "account" | "guest", id: string): string {
  return crypto.createHash("sha256").update(`${kind}:${id}`, "utf8").digest("hex");
}

/** Error taxonomy (mirrors VisionError, text-shaped). Every message
 * ends with the manual path — the draft box stays usable underneath. */
export class AiError extends Error {
  code: "NO_KEY" | "PROVIDER_ERROR" | "TIMEOUT" | "BAD_RESPONSE";
  /** True when the provider refused on its daily (RPD) limit — the
   * route answers 429 R-QUOTA, never a generic model error. */
  quota?: boolean;
  constructor(
    code: AiError["code"],
    message: string,
    opts?: { quota?: boolean },
  ) {
    super(message);
    this.name = "AiError";
    this.code = code;
    if (opts?.quota) this.quota = true;
  }
}

/** The `[Guest Name]` / `[اسم الضيف]` placeholder is literal text,
 * never replaced by the model with a guessed name. */
export function guestPlaceholder(language: AiLanguage): string {
  return language === "ar" ? "[اسم الضيف]" : "[Guest Name]";
}

/** The 90% budget guard: the configured per-project daily budget
 * (AI_DAILY_BUDGET_RPD, default 500 until the AI Studio check lands)
 * trips at 90% — 450 at the default. Stage 1 never sheds host
 * drafting (D-AI2); the guard only marks the response degraded. */
export function aiDailyBudgetRpd(): number {
  const raw = Number(process.env.AI_DAILY_BUDGET_RPD);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 500;
}

export function aiBudgetGuardThreshold(): number {
  return Math.floor(aiDailyBudgetRpd() * 0.9);
}

export interface DraftFacts {
  /** Event name as typed (an allowed exception to purity scans). */
  eventName: string;
  /** Venue name as typed, when there is one. */
  venueName?: string | null;
  /** Organizer display name as typed — the prompt signs off with
   * it as typed, so a Latin organizer name inside an AR draft (the
   * UX spec's own example ends "…مع أطيب التحيات، Meridian Labs")
   * is not a purity violation, and vice versa. */
  organizerName?: string | null;
  /** Meal names as served in the draft's language — host-typed,
   * never translated, so they are allowed exceptions too. */
  mealOptions?: string[];
  /** Formatted date/time strings as they appear in the draft, e.g.
   * "Saturday, March 14, 2027" / "7:00 PM" — facts the model must
   * copy, never rephrase into a different date. */
  dateText?: string | null;
  timeText?: string | null;
  /** Year + month name of the event, for the facts check. */
  year?: number | null;
  monthNameEn?: string | null;
}

export interface WritingFacts {
  eventName: string;
  dateText: string | null;
  timeText: string | null;
  venueName: string | null;
  venueCity: string | null;
  mealOptions: string[];
  inviteText: string | null;
  organizerName: string | null;
  /** Host-typed "Anything to add?" line, quoted as given. */
  extraLine: string | null;
  /** Length instruction from Shorter/Longer ("shorter" | "longer"). */
  lengthHint?: "shorter" | "longer" | null;
  /** Door mode for the `note` kind only ("qr" | "name-list") — the
   * team note explains it. Omitted for every other kind. */
  doorMode?: "qr" | "name-list" | null;
}

/**
 * Output-token bound for every text-model call (cost lane
 * 2026-12-23). Output tokens are the expensive side ($2.50/1M vs
 * $0.30 input for the current model, agent-brain MODEL_COSTS) and
 * burn free-tier quota, so no call may generate without a ceiling
 * sized to its own validated output shape. A caller that forgets
 * still gets the default; no caller may exceed the ceiling. The
 * floor keeps thinking/headroom room so a cap can never strangle
 * a legitimate short answer into an empty response.
 */
export const AI_TEXT_DEFAULT_MAX_OUTPUT_TOKENS = 1024 as const;
export const AI_TEXT_MAX_OUTPUT_TOKENS_CEILING = 4096 as const;
export const AI_TEXT_MIN_OUTPUT_TOKENS = 64 as const;

export interface TextProvider {
  name: string;
  model: string;
  generateText(
    prompt: string,
    opts?: { maxOutputTokens?: number },
  ): Promise<{ text: string; latencyMs: number }>;
}
