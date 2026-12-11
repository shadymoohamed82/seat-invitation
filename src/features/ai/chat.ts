/**
 * Assistant panel — chat backend (Direction 3, shell step,
 * 2026-12-11). The streaming half of the panel: model factory,
 * writing-request classifier, split validator + stream runner,
 * typed SSE frames, D-AI2 shedding, and the 90-day ai_requests
 * prune (D-SH13).
 *
 * This leaf imports NO values from ./index — only types. The
 * boundary checker (R6) forbids a value cycle inside src/features,
 * and the index re-exports this leaf's API, so a value import from
 * the index would close a chat → index → chat loop. The validators
 * this leaf needs (strip / injection scan / terminal draft
 * validation / scope hashing) arrive as parameters from the caller
 * (the chat route, which imports them from the public index) —
 * dependency injection at the composition root, not a second copy
 * of the logic. The chat route (`src/app/api/ai/chat/route.ts`) is
 * the only caller of the HTTP-adjacent pieces; the runner is
 * written so tests can drive it directly with a MockLanguageModelV4,
 * no HTTP at all (the tests pass the real validators in).
 *
 * Transport decision (D-B3): the SDK is used server-side
 * (`streamText` + an EXPLICIT Google provider instance built from
 * `geminiApiKey()`), but the client transport is custom typed SSE
 * frames read by `fetch` + a ReadableStream reader — NOT `useChat`
 * + the UI-message stream. `toUIMessageStream` cannot intercept
 * chunks for the split validator (the per-chunk strip must run
 * before bytes reach the client), and the task's frame set
 * (progress / text-delta / sources / done / refusal / error) is not
 * expressible in the UI-message protocol.
 */
import type { NextRequest } from "next/server";
import { createGoogle } from "@ai-sdk/google";
import { isStepCount, streamText, type LanguageModel } from "ai";
import { authorizeEvent, requireAccount } from "@/lib/auth-middleware";
import { getDb } from "@/lib/db";
import { GEMINI_MODEL, geminiApiKey } from "@/lib/shared/vision-gemini";
import type {
  AiCreateChip,
  AiCreateProposal,
  AiCreateSlots,
  AiKind,
  AiLanguage,
  AiScope,
  AiTone,
  DraftFacts,
} from "./index";
import { getDict } from "@/lib/i18n";

// ---------------------------------------------------------------------------
// Model factory + test seam
// ---------------------------------------------------------------------------

/** Test seam (precedent: `__setDbForTests`). Tests inject a
 * MockLanguageModelV4 from `ai/test`; production always builds the
 * explicit Google provider below. */
let testModel: LanguageModel | null = null;

export function __setChatModelForTests(model: LanguageModel | null): void {
  testModel = model;
}

/**
 * The chat model — an EXPLICIT Google provider instance built from
 * `geminiApiKey()`. Never the default instance (it reads
 * `GOOGLE_GENERATIVE_AI_API_KEY`, not `GEMINI_API_KEY`), never a
 * plain string as the model (the Gateway trap — test-pinned).
 */
export function createChatModel(): LanguageModel {
  if (testModel) return testModel;
  const key = geminiApiKey();
  // Unreachable through the route (it answers 503 NO_KEY before
  // the stream starts), but a plain Error with a `code` keeps the
  // guard honest if the factory is ever called directly. No AiError
  // import here — this leaf imports no values from ./index (R6).
  if (!key) {
    const err = new Error("NO_KEY: GEMINI_API_KEY is not set") as Error & { code?: string };
    err.code = "NO_KEY";
    throw err;
  }
  return createGoogle({ apiKey: key })(GEMINI_MODEL);
}

// ---------------------------------------------------------------------------
// Typed SSE frames (the only shapes the chat route ever emits)
// ---------------------------------------------------------------------------

export interface ChatProgressFrame {
  type: "progress";
  stage: "writing" | "creating";
}

export interface ChatTextDeltaFrame {
  type: "text-delta";
  /** Safe, stripped prefix only — never a raw model chunk. */
  text: string;
}

export interface ChatSourcesFrame {
  /** Stage-3-only frame (source lines for counted answers). Never
   * emitted in this step — writing has no sources. The type exists
   * so the frame allow-list is complete from the shell step. */
  type: "sources";
  sources: string[];
}

/** Terminal frame. `validated` is the gate: the client enables
 * Approve / "Use this text" / copy ONLY when `done` arrives with
 * `validated: true`. `answerKind` distinguishes a streamed draft
 * from the `notYet` line (answer-styled, never an error) and from
 * the creation answers: `create-question` (one question + chips +
 * running summary), `create-proposal` (the validated proposal
 * card), `create-note` (a one-line creation answer — "like last
 * year", "changed", a tap-to-create note — never an error). */
export interface ChatDoneFrame {
  type: "done";
  validated: boolean;
  kind?: AiKind;
  answerKind: "draft" | "notYet" | "create-question" | "create-proposal" | "create-note";
  /** The validated draft text (answerKind "draft" only). The
   * terminal stage can truncate at a sentence boundary or prepend
   * the placeholder, so the validated text can differ from the
   * concatenated deltas — the client replaces its provisional text
   * with this on arrival. */
  text?: string;
  degraded?: boolean;
  /** R-1G rides on the done frame, beside the draft (Stage 1 shape). */
  refusalCode?: "R-1G";
  refusalAnswer?: string;
  // -- Creation answers (answerKind create-* only) --
  /** The validated proposal (create-proposal only). Confirm
   * renders only on this frame + validated:true. */
  proposal?: AiCreateProposal;
  /** The merged slots after this turn (question + proposal) — the
   * client keeps them as the prior for the next message. */
  slots?: AiCreateSlots;
  /** Tappable answers for the question (create-question only). */
  chips?: AiCreateChip[];
  /** Running summary, display strings ("—" for unset). */
  summary?: ChatCreateSummary;
  /** The question line (create-question only). */
  question?: { text: string; slot: string };
  /** Past-date fix (create-question only): the given date + the
   * suggested next-year date the chips offer. */
  pastDate?: { given: string; suggested: string };
  /** A one-line note above a creation question ("Changed — …"). */
  note?: string;
  /** Built-in halls for the proposal card's Place editor
   * (create-proposal only — public names, no secrets). `seating`
   * is the hall's shape, so the card's display-only Seating row
   * follows a hall change without a round-trip. */
  venues?: { id: string; name: string; seating: "round" | "standing" }[];
}

/** Running-summary display strings for a creation turn. */
export interface ChatCreateSummary {
  event: string;
  when: string;
  where: string;
  guests: string;
  meals: string;
}

/**
 * Proposal-row frame (event creation): the partial proposal so
 * far — only rows whose values fully validated server-side. The
 * client renders landed rows from it and keeps the rest as
 * skeleton lines; unlanded rows are never in this frame. The
 * complete proposal arrives on the `done` frame.
 */
export interface ChatProposalRowFrame {
  type: "proposal-row";
  proposal: Partial<AiCreateProposal>;
}

export interface ChatRefusalFrame {
  type: "refusal";
  refusalCode:
    | "R-1X"
    | "R-EMPTY"
    | "R-INJ"
    | "PICK_EVENT"
    | "R-CF"
    | "R-DEMO"
    | "R-SIGNIN"
    | "R-GOTO-NEW";
  answer: string;
}

export interface ChatErrorFrame {
  type: "error";
  /** BUSY = the provider refused on its per-minute (RPM/TPM)
   * limit — transient, retryable. R-QUOTA = the daily limit — not
   * retryable. TIMEOUT = the 15 s inactivity / 30 s outer bound. */
  code: "R-MODEL" | "TIMEOUT" | "R-QUOTA" | "BUSY";
  answer: string;
  retryable: boolean;
}

export type ChatFrame =
  | ChatProgressFrame
  | ChatTextDeltaFrame
  | ChatSourcesFrame
  | ChatProposalRowFrame
  | ChatDoneFrame
  | ChatRefusalFrame
  | ChatErrorFrame;

/** The frame allow-list (T-ST.9): anything not in this set is never
 * written to the stream — no scope hash, secret, token or code. */
export const CHAT_FRAME_TYPES = [
  "progress",
  "text-delta",
  "sources",
  "proposal-row",
  "done",
  "refusal",
  "error",
] as const;

export function chatFrameToSse(frame: ChatFrame): string {
  return `event: ${frame.type}\ndata: ${JSON.stringify(frame)}\n\n`;
}

// ---------------------------------------------------------------------------
// Writing-request classifier (writing only in this step)
// ---------------------------------------------------------------------------

export type WritingRequest =
  | {
      writing: true;
      kind: AiKind;
      /** Fixed extra line for the venue / dress-code chips, in the
       * request language. Null for every other request. */
      extraLine: string | null;
      tone: AiTone;
    }
  | { writing: false };

/** Chip → draft mapping, by chip key (the dict strings in both
 * languages are matched exactly, trimmed). The venue / dress-code
 * chips are invitation drafts with a fixed one-line brief. */
const CHIP_MAP: Record<
  string,
  { kind: AiKind; extraLine?: "venue" | "dress"; tone?: AiTone }
> = {
  chipHomeInvitation: { kind: "invitation" },
  chipDashReminder: { kind: "reminder" },
  chipNewInvitation: { kind: "invitation" },
  chipNewVenue: { kind: "invitation", extraLine: "venue" },
  chipNewDressCode: { kind: "invitation", extraLine: "dress" },
  chipSettingsThankYou: { kind: "thank-you" },
  chipSettingsDoorNote: { kind: "note" },
  chipSettingsInvitation: { kind: "invitation", tone: "warm" },
  chipGuestsReminder: { kind: "reminder" },
};

const EXTRA_LINE_BY_LANG: Record<
  "venue" | "dress",
  Record<AiLanguage, string>
> = {
  venue: {
    en: "Say something warm about the place itself.",
    ar: "قول حاجة حلوة عن المكان نفسه.",
  },
  dress: {
    en: "Add one line about the dress code.",
    ar: "ضيف سطر عن اللبس.",
  },
};

/** Free-text keyword rules, checked in priority order (thank-you >
 * reminder > invitation > door note > venue > dress > generic
 * writing verb). Anything with no writing signal is `notYet`. */
const FREE_TEXT_RULES: Array<{
  re: RegExp;
  kind: AiKind;
  extraLine?: "venue" | "dress";
}> = [
  { re: /thank|شكر/i, kind: "thank-you" },
  { re: /remind|تذكير|ذكّر|ذكرني/i, kind: "reminder" },
  { re: /invit|دعو/i, kind: "invitation" },
  // A team note names the team, not a guest: "door" + "team" is a
  // note; "door" alone with a reminder verb is a reminder (the
  // reminder rule above already caught it).
  { re: /(door|الباب).*(team|فريق)|(team|فريق).*(door|الباب)/i, kind: "note" },
  { re: /venue|المكان|القاعة/i, kind: "invitation", extraLine: "venue" },
  { re: /dress|لبس|ملابس/i, kind: "invitation", extraLine: "dress" },
];

const GENERIC_WRITING_RE = /write|draft|compose|اكتب|صياغة|مسودة/i;

export function classifyWritingRequest(
  message: string,
  language: AiLanguage,
  pageKind: "home" | "dashboard" | "new" | "settings" | "guests" | "duplicate",
): WritingRequest {
  const trimmed = message.trim();
  // 1. Chip tap — exact match against the shipped chip strings in
  // both languages (a chip is a promise: its kind is fixed).
  for (const lang of ["en", "ar"] as const) {
    const dict = getDict(lang);
    for (const [chipKey, mapped] of Object.entries(CHIP_MAP)) {
      const key = `aiPanel${chipKey[0].toUpperCase()}${chipKey.slice(1)}` as keyof typeof dict;
      const chipText = dict[key];
      if (typeof chipText === "string" && trimmed === chipText.trim()) {
        return {
          writing: true,
          kind: mapped.kind,
          extraLine: mapped.extraLine
            ? EXTRA_LINE_BY_LANG[mapped.extraLine][language]
            : null,
          tone: mapped.tone ?? "warm",
        };
      }
    }
  }
  // 2. Free-text keywords.
  for (const rule of FREE_TEXT_RULES) {
    if (rule.re.test(trimmed)) {
      return {
        writing: true,
        kind: rule.kind,
        extraLine: rule.extraLine
          ? EXTRA_LINE_BY_LANG[rule.extraLine][language]
          : null,
        tone: "warm",
      };
    }
  }
  // 3. A bare writing verb with no kind: the page decides —
  // dashboard / guests ask for a reminder, everywhere else an
  // invitation.
  if (GENERIC_WRITING_RE.test(trimmed)) {
    return {
      writing: true,
      kind: pageKind === "dashboard" || pageKind === "guests" ? "reminder" : "invitation",
      extraLine: null,
      tone: "warm",
    };
  }
  // 4. Everything else is a question this build cannot answer.
  return { writing: false };
}

/**
 * R-1X (Stage 1, same regex as the write route): "write the
 * invitation for [another event]" — the named event is not this
 * event. The comparison is against this scope's own name only;
 * another tenant's row is never read.
 */
export function detectOtherEventRequest(text: string, eventName: string): boolean {
  const forOther =
    /(?:for|about)\s+(?:the\s+)?(.+?)\s+(event|dinner|wedding|reception|conference|party)\b/i.exec(
      text,
    );
  if (!forOther) return false;
  const qualifier = forOther[1].trim().toLowerCase();
  // A generic reference to the current event is not another event:
  // "about the dinner", "for our dinner", "for the annual dinner"
  // (the host's own event, referred to shortly). The Stage 1 regex
  // treated "about the dinner" as a named other event — a host
  // reminding non-responders about their own dinner was refused
  // R-1X (T-SH.5 failed on it).
  if (["", "the", "this", "that", "our", "my", "a", "an"].includes(qualifier)) return false;
  const namedEvent = `${forOther[1].trim()} ${forOther[2]}`.toLowerCase();
  const current = eventName.toLowerCase();
  // The host may name their own event shortly ("annual dinner"
  // for "Meridian Labs Annual Dinner", T-SH.12): a named event
  // that the current name ends with is the current event. The
  // reverse — a LONGER named event ("meridian labs annual dinner"
  // asked from "Annual Dinner") — stays another event.
  if (namedEvent === current || current.endsWith(` ${namedEvent}`)) return false;
  return true;
}

/** R-1G (Stage 1, same regex as the write route): "write to Ahmed"
 * — the draft proceeds with the literal placeholder. */
export function detectNamedGuestRequest(text: string): boolean {
  // Case-insensitive: a host capitalises the sentence ("Write a
  // reminder to Ahmed") — without /i the R-1G note never attached
  // (T-RP.4 failed on it).
  return /\b(?:write|draft|send)(?:\s+\w+){0,2}\s+to\s+[A-Z][a-z]{2,}\b/i.test(text);
}

// ---------------------------------------------------------------------------
// D-AI2 shedding order (guest follow-ups → new guest questions →
// organizer queries → host drafting never shed). Only host drafting
// reaches the model in this step, so the function always returns
// false for it — the order is pinned here for stages 2/3.
// ---------------------------------------------------------------------------

export type AiCapabilityClass =
  | "host-draft"
  | "org-query"
  | "guest-new"
  | "guest-followup";

export function shouldShed(
  capability: AiCapabilityClass,
  guardTripped: boolean,
): boolean {
  if (!guardTripped) return false;
  // Host drafting is never shed (D-AI2). Every other class sheds
  // once the guard trips — the order between them matters only when
  // a later stage has to choose which class to shed first.
  return capability !== "host-draft";
}

// ---------------------------------------------------------------------------
// Chat scope resolution (D-SH4: scope BEFORE any rate-limit claim)
// ---------------------------------------------------------------------------

export type ChatScopeResult =
  | { ok: true; scope: AiScope }
  | { ok: false; response: Response };

/**
 * Resolve the chat scope. `eventId` is the AUTHORIZATION TARGET
 * only, never the scope — the scope comes from `authorizeEvent` /
 * the account session. DB-down inside scope resolution throws; the
 * route maps a throw to 429 R-QUOTA (fail closed, never 500).
 *
 * - eventId present → event / demo scope (host only; deputies get
 *   the authorizeEvent 403, guest tokens get 403).
 * - no eventId + pageKind "home" → account scope (signed-in only).
 * - no eventId + pageKind "new" → preview scope (signed-in only;
 *   the anonymous preview died with the sheet — the icon never
 *   renders for a signed-out visitor).
 * - no eventId + any other pageKind → 400 (the client always sends
 *   the event id on event pages).
 */
/**
 * Scope resolution (D-SH4). The scope hash function arrives as a
 * parameter from the caller (the route imports it from the public
 * index) — this leaf imports no values from ./index (R6).
 */
export async function resolveChatScope(
  req: NextRequest,
  eventId: string | null,
  pageKind: "home" | "dashboard" | "new" | "settings" | "guests" | "duplicate",
  scopeHashFor: (kind: AiScope["kind"], id: string) => string,
): Promise<ChatScopeResult> {
  if (eventId) {
    const auth = await authorizeEvent(req, eventId, "ai", { mutating: true });
    if (!auth.ok) return { ok: false, response: auth.response };
    const caller = auth.caller;
    if (caller.via === "demo") {
      return {
        ok: true,
        scope: {
          kind: "demo",
          eventId,
          accountId: null,
          via: "demo",
          scopeHash: scopeHashFor("demo", eventId),
        },
      };
    }
    return {
      ok: true,
      scope: {
        kind: "event",
        eventId,
        accountId: caller.accountId,
        via: caller.via === "account" ? "account" : "secret",
        scopeHash: scopeHashFor("event", eventId),
      },
    };
  }
  if (pageKind === "home") {
    const account = await requireAccount(req, { mutating: true });
    if (!account.ok) return { ok: false, response: account.response };
    return {
      ok: true,
      scope: {
        kind: "account",
        eventId: null,
        accountId: account.account.id,
        via: "account",
        scopeHash: scopeHashFor("account", account.account.id),
      },
    };
  }
  if (pageKind === "new") {
    const account = await requireAccount(req, { mutating: true });
    if (!account.ok) return { ok: false, response: account.response };
    return {
      ok: true,
      scope: {
        kind: "preview",
        eventId: null,
        accountId: account.account.id,
        via: "preview",
        scopeHash: scopeHashFor("preview", account.account.id),
      },
    };
  }
  return {
    ok: false,
    response: Response.json(
      { error: "eventId is required on event pages.", code: "VALIDATION_FAILED" },
      { status: 400 },
    ),
  };
}

// ---------------------------------------------------------------------------
// Split validator + stream runner (§5.2)
// ---------------------------------------------------------------------------

/** Rolling buffer: the last ~64 chars are never emitted — a
 * token / code / phone split across two chunks is caught when the
 * overlap completes, before any of it reaches the client. */
const ROLLING_BUFFER_CHARS = 64;

/**
 * The validators the stream runner needs, injected by the caller
 * (the chat route imports them from the public index). This leaf
 * imports no values from ./index (R6) — the runner must not close
 * a chat → index → chat value cycle — so the route passes the real
 * functions in and tests pass the real ones too.
 */
export interface ChatStreamDeps {
  /** Minimisation strip (stripPII). */
  strip: (text: string) => string;
  /** Injection scan (detectInjection). */
  detect: (text: string) => boolean;
  /** Terminal whole-text draft validation (validateDraft). */
  validate: (
    raw: string,
    kind: AiKind,
    language: AiLanguage,
    facts: DraftFacts,
  ) => { text: string; sanitized: boolean };
}

export interface ChatStreamInput {
  prompt: string;
  kind: AiKind;
  language: AiLanguage;
  facts: DraftFacts;
  /** req.signal — the abort propagates to the model call (T-ST.5). */
  signal: AbortSignal;
  model?: LanguageModel;
  /**
   * Kept partial for a Continue (D-SH3): the terminal
   * `validateDraft` runs on prefix + streamed continuation, and the
   * done frame carries the validated COMBINED text. The prefix is
   * never re-emitted (the client already has it) and never enters
   * the per-chunk scan — the terminal stage is the guarantee for
   * the boundary, and a fragment split across the stop point is
   * not PII by itself.
   */
  prefix?: string;
}

export interface ChatRunResult {
  outcome: "done" | "aborted" | "error" | "invalid";
  /** Characters actually emitted as text-delta frames. */
  deliveredChars: number;
  draft?: { text: string; sanitized: boolean };
  errorCode?: "R-MODEL" | "TIMEOUT" | "R-INJ" | "BUSY";
  latencyMs: number;
}

/**
 * Stream one draft with the split validator. Emits through `emit`
 * (the route writes SSE frames); returns the run outcome for the
 * single telemetry row.
 *
 * Per chunk, on the safe prefix (everything but the last ~64 chars),
 * in order: `stripPII`, the language-purity scan (same exceptions
 * as `validateDraft`), the `detectInjection` scan. A violation stops
 * the stream immediately: injection → a refusal frame (R-INJ, the
 * client replaces the provisional bubble); a purity failure → an
 * error frame (R-MODEL, the partial is replaced, never labelled).
 * At stream end, the whole text runs the terminal `validateDraft`
 * before `done` — Approve stays disabled until then.
 *
 * No silent server-side restart on a mid-stream BAD_RESPONSE (D-B6):
 * the host already saw the bad deltas, so the error screen + Try
 * again is the honest path; a restart would need a reset frame and
 * a second budget count for text the host already read.
 */
export async function runChatStream(
  input: ChatStreamInput,
  emit: (frame: ChatFrame) => void,
  deps: ChatStreamDeps,
): Promise<ChatRunResult> {
  const started = Date.now();
  const model = input.model ?? createChatModel();
  // The runner owns an AbortController linked to req.signal: a
  // validator violation aborts the model call immediately (no quota
  // burn after the stream is already dead), and a client abort
  // propagates through the same signal (T-ST.5).
  const controller = new AbortController();
  const onClientAbort = (): void => controller.abort();
  input.signal.addEventListener("abort", onClientAbort);
  const result = streamText({
    model,
    prompt: input.prompt,
    stopWhen: isStepCount(1),
    maxOutputTokens: 800,
    maxRetries: 0,
    timeout: { firstChunkMs: 15_000, chunkMs: 15_000, totalMs: 30_000 },
    abortSignal: controller.signal,
  });
  emit({ type: "progress", stage: "writing" });

  let buffer = "";
  let fullText = input.prefix ?? "";
  let deliveredChars = 0;
  // Inactivity clock (D-SH2): the SDK's firstChunkMs/chunkMs
  // timeout aborts the model call, but `textStream` then ends
  // WITHOUT throwing — the loop below exits cleanly with no error,
  // and the terminal validator would misread the empty draft as a
  // model failure (R-MODEL). So the runner tracks the last token
  // itself: a clean end 15 s after the last token IS the timeout.
  let lastTokenAt = started;
  let violation: ChatRunResult | null = null;
  const emitSafe = (): ChatRunResult | null => {
    // Safe prefix = everything but the last ~64 chars.
    if (buffer.length <= ROLLING_BUFFER_CHARS) return null;
    const safe = buffer.slice(0, buffer.length - ROLLING_BUFFER_CHARS);
    buffer = buffer.slice(buffer.length - ROLLING_BUFFER_CHARS);
    // 1. strip — what gets emitted is always stripped. A phone /
    // URL split across chunks is caught by the overlap, never sent.
    const stripped = deps.strip(safe);
    // 2. Language-purity scan — on the PRE-strip safe prefix, with
    // the same host-typed-name exceptions as validateDraft. The
    // strip's own "[removed]" markers are Latin text and must never
    // be scanned (they would false-trip every AR draft); purity is
    // about the model's language, and the pre-strip text is the
    // faithful equivalent of validateDraft's step-2 scan.
    let scan = safe;
    for (const name of [
      input.facts.eventName,
      input.facts.venueName,
      input.facts.organizerName,
      ...(input.facts.mealOptions ?? []),
    ]) {
      if (name) scan = scan.split(name).join(" ");
    }
    const wrongScript =
      input.language === "en"
        ? /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(scan)
        : /[A-Za-z]/.test(scan);
    if (wrongScript) {
      emit({
        type: "error",
        code: "R-MODEL",
        answer: "",
        retryable: true,
      });
      return { outcome: "invalid", deliveredChars, errorCode: "R-MODEL", latencyMs: Date.now() - started };
    }
    // 3. Injection scan on the stripped text (injection phrases
    // survive the strip; phones/URLs do not — they were already
    // removed above, which is the correct handling for them).
    if (deps.detect(stripped)) {
      emit({ type: "refusal", refusalCode: "R-INJ", answer: "" });
      return { outcome: "invalid", deliveredChars, errorCode: "R-INJ", latencyMs: Date.now() - started };
    }
    if (stripped) {
      emit({ type: "text-delta", text: stripped });
      deliveredChars += stripped.length;
    }
    return null;
  };

  try {
    for await (const chunk of result.textStream) {
      buffer += chunk;
      fullText += chunk;
      lastTokenAt = Date.now();
      violation = emitSafe();
      if (violation) {
        controller.abort();
        break;
      }
    }
  } catch (err) {
    if (violation) return violation;
    if (input.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
      return { outcome: "aborted", deliveredChars, latencyMs: Date.now() - started };
    }
    const haystack = err instanceof Error ? `${err.name} ${err.message}` : "";
    const statusCode = (err as { statusCode?: number } | null)?.statusCode;
    if (statusCode === 429 || /(^|[^0-9])429([^0-9]|$)/.test(haystack)) {
      // Per-minute (RPM/TPM) burst — transient, retryable (BUSY).
      emit({ type: "error", code: "BUSY", answer: "", retryable: true });
      return { outcome: "error", deliveredChars, errorCode: "BUSY", latencyMs: Date.now() - started };
    }
    if (/timed? ?out/i.test(haystack)) {
      emit({ type: "error", code: "TIMEOUT", answer: "", retryable: true });
      return { outcome: "error", deliveredChars, errorCode: "TIMEOUT", latencyMs: Date.now() - started };
    }
    emit({ type: "error", code: "R-MODEL", answer: "", retryable: true });
    return { outcome: "error", deliveredChars, errorCode: "R-MODEL", latencyMs: Date.now() - started };
  } finally {
    input.signal.removeEventListener("abort", onClientAbort);
  }
  if (violation) return violation;

  // Flush the held-back tail through the same checks.
  if (buffer) {
    const stripped = deps.strip(buffer);
    if (deps.detect(stripped)) {
      emit({ type: "refusal", refusalCode: "R-INJ", answer: "" });
      return { outcome: "invalid", deliveredChars, errorCode: "R-INJ", latencyMs: Date.now() - started };
    }
    if (stripped) {
      emit({ type: "text-delta", text: stripped });
      deliveredChars += stripped.length;
    }
  }

  // Inactivity timeout (D-SH2, T-ST.12): the SDK aborted the call
  // after 15 s without a token and the stream ended cleanly, so a
  // gap this wide at the end is the timeout — not a model failure
  // (the terminal validator would call an empty draft R-MODEL).
  // The flushed partial above is kept: the client shows Continue,
  // not a from-zero retry (UX-NOTES §8.8). A healthy stream ends
  // moments after its last token, so the gap stays small.
  if (Date.now() - lastTokenAt >= 15_000) {
    emit({ type: "error", code: "TIMEOUT", answer: "", retryable: true });
    return { outcome: "error", deliveredChars, errorCode: "TIMEOUT", latencyMs: Date.now() - started };
  }

  // Terminal stage: the whole text, before `done`.
  let validated;
  try {
    validated = deps.validate(fullText, input.kind, input.language, input.facts);
  } catch (err) {
    // Duck-typed, not `instanceof AiError`: this leaf imports no
    // values from ./index (R6), so the error class is identified by
    // its `code`, never by identity.
    if ((err as { code?: unknown } | null)?.code === "BAD_RESPONSE") {
      emit({ type: "error", code: "R-MODEL", answer: "", retryable: true });
      return { outcome: "invalid", deliveredChars, errorCode: "R-MODEL", latencyMs: Date.now() - started };
    }
    throw err;
  }
  return {
    outcome: "done",
    deliveredChars,
    draft: { text: validated.text, sanitized: validated.sanitized },
    latencyMs: Date.now() - started,
  };
}

// ---------------------------------------------------------------------------
// D-SH13: 90-day ai_requests pruning
// ---------------------------------------------------------------------------

/** Delete `ai_requests` rows older than `olderThanDays` (default 90).
 * Returns the number of rows removed. Best-effort — the caller
 * (the daily demo-reset cron) must never fail the reset on it. */
export async function pruneAiRequests(olderThanDays = 90): Promise<number> {
  const db = await getDb();
  const cutoff = new Date(Date.now() - olderThanDays * 86_400_000).toISOString();
  const res = await db
    .prepare(`DELETE FROM ai_requests WHERE created_at < ?`)
    .run(cutoff);
  return Number(res.changes ?? 0);
}
