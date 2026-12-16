/**
 * Writing branch of /api/ai/chat (check6 slice A extraction —
 * verbatim body from route.ts; telemetry assignment became the
 * return value). Context is the host's own event data only
 * (named columns) or typed preview facts — AI minimisation:
 * names/event facts only, never phones or entry codes; stripPII
 * runs on host text before any prompt. Check11 slice B: this app
 * composition layer also injects the organizer identity resolvers
 * into buildWritingContext, draining the ai feature's last two
 * legacy-shim importers (organizer-profiles, event-identity-
 * overrides).
 */
import type { z } from "zod";
import { formatEventDate, formatEventTime } from "@/lib/i18n-core";
import {
  AiError,
  buildWritePrompt,
  buildWritingContext,
  classifyWritingRequest,
  countBudgetCall,
  createChatModel,
  detectInjection,
  detectNamedGuestRequest,
  detectOtherEventRequest,
  runChatStream,
  stripPII,
  validateDraft,
  type AiKind,
  type AiLanguage,
  type AiScope,
  type AiTone,
  type ChatFrame,
  type aiChatBodySchema,
  type DraftFacts,
} from "@/features/ai";
import {
  resolveEffectiveIdentityForEvent,
  resolveOrganizerProfileForEvent,
} from "@/features/organizer";
import type { ChatDict, ChatTelemetry } from "./chat-types";

export async function runWritingBranch(args: {
  write: (frame: ChatFrame) => void;
  scope: AiScope;
  dict: ChatDict;
  language: AiLanguage;
  message: string;
  data: z.infer<typeof aiChatBodySchema>;
  degraded: boolean;
  signal: AbortSignal;
  injRefusal: () => Promise<ChatTelemetry>;
}): Promise<ChatTelemetry> {
  const { write, scope, dict, language, message, data, degraded, signal, injRefusal } = args;
// -- Context: the host's own event data only (named columns),
// or the host's typed preview facts. No DB reads on preview.
let eventName = "";
let dateText: string | null = null;
let timeText: string | null = null;
let venueName: string | null = null;
let venueCity: string | null = null;
let mealOptions: string[] = [];
let mealOptionsAr: string[] = [];
let inviteText: string | null = null;
let organizerName: string | null = null;
let year: number | null = null;
let monthNameEn: string | null = null;
let doorMode: "qr" | "name-list" | null = null;
let sourcesCount = 0;
if (scope.kind === "preview") {
  const f = data.facts ?? {};
  eventName = (f.name ?? "").trim();
  const date = f.date && !Number.isNaN(new Date(f.date).getTime()) ? new Date(f.date) : null;
  if (date) {
    dateText = formatEventDate(date, language);
    timeText = formatEventTime(date, language);
    year = date.getFullYear();
    monthNameEn = date.toLocaleDateString("en-US", { month: "long" });
  }
  venueName = f.venueName?.trim() || null;
  mealOptions = f.mealOptions ?? [];
  sourcesCount = 0;
  if (!eventName || !date) {
    write({ type: "refusal", refusalCode: "R-EMPTY", answer: dict.aiRefusalREmpty });
    return {
      action: "refusal",
      refusalCode: "R-EMPTY",
      inputChars: 0,
      outputChars: 0,
      sourcesCount: 0,
      latencyMs: 0,
    };
  }
} else if (scope.kind === "account") {
  // Writing with an account scope always names an event
  // first — the panel asks (PICK_EVENT) and then narrows to
  // that event's scope. The account scope itself never
  // reaches the model.
  write({ type: "refusal", refusalCode: "PICK_EVENT", answer: dict.aiPanelPickEvent });
  return {
    action: "refusal",
    refusalCode: "PICK_EVENT",
    inputChars: 0,
    outputChars: 0,
    sourcesCount: 0,
    latencyMs: 0,
  };
} else {
  let ctx;
  try {
    ctx = await buildWritingContext(scope, language, {
      resolveEffectiveIdentityForEvent,
      resolveOrganizerProfileForEvent,
    });
  } catch (err) {
    if (err instanceof AiError) {
      // Event row gone between scope and context: R-MODEL,
      // the same shape as the write route's catch-all.
      write({ type: "error", code: "R-MODEL", answer: dict.aiErrorModel, retryable: true });
      return {
        action: "error",
        refusalCode: "R-MODEL",
        inputChars: 0,
        outputChars: 0,
        sourcesCount: 0,
        latencyMs: 0,
      };
    }
    // DB down inside context: fail closed as R-QUOTA.
    write({ type: "error", code: "R-QUOTA", answer: dict.aiErrorQuota, retryable: false });
    return {
      action: "error",
      refusalCode: "R-QUOTA",
      inputChars: 0,
      outputChars: 0,
      sourcesCount: 0,
      latencyMs: 0,
    };
  }
  if (ctx.empty) {
    write({ type: "refusal", refusalCode: "R-EMPTY", answer: dict.aiRefusalREmpty });
    return {
      action: "refusal",
      refusalCode: "R-EMPTY",
      inputChars: 0,
      outputChars: 0,
      sourcesCount: 0,
      latencyMs: 0,
    };
  }
  if (ctx.injected) {
    return injRefusal();
  }
  eventName = ctx.eventName;
  dateText = ctx.dateText;
  timeText = ctx.timeText;
  venueName = ctx.venueName;
  venueCity = ctx.venueCity;
  mealOptions = ctx.mealOptions;
  mealOptionsAr = ctx.mealOptionsAr;
  inviteText = ctx.inviteText;
  organizerName = ctx.organizerName;
  year = ctx.year;
  monthNameEn = ctx.monthNameEn;
  doorMode = ctx.doorMode;
  sourcesCount = 3; // event facts used: name/date, venue, meals
}

// -- R-1X: "write the invitation for [another event]".
// (R-INJ and the creation branch already ran above, before
// the writing context — a creation message never reaches
// this check.)
if (scope.eventId && detectOtherEventRequest(message, eventName)) {
  write({ type: "refusal", refusalCode: "R-1X", answer: dict.aiRefusalR1X });
  return {
    action: "refusal",
    refusalCode: "R-1X",
    inputChars: 0,
    outputChars: 0,
    sourcesCount: 0,
    latencyMs: 0,
  };
}

// -- Classification (writing only in this step).
const classified = classifyWritingRequest(message, language, data.pageKind);
if (!classified.writing) {
  // notYet: an answer, never an error, no Try again, no
  // model call, no budget count — but the per-minute claim
  // was already consumed (it is still an AI interaction).
  // It is not a Stage 1 refusal code and is not logged as one.
  const answer = dict.aiPanelNotYet;
  write({ type: "progress", stage: "writing" });
  write({ type: "text-delta", text: answer });
  write({ type: "done", validated: true, answerKind: "notYet" });
  return {
    action: "answer",
    refusalCode: null,
    inputChars: 0,
    outputChars: answer.length,
    sourcesCount: 0,
    latencyMs: 0,
  };
}

// A draft-card control (tone / shorter / longer / regenerate /
// continue) overrides the classified kind — the card's brief
// is the request, the message is its history.
const variation = data.variation ?? {};
const kind: AiKind = variation.kind ?? classified.kind;
const tone: AiTone = variation.tone ?? classified.tone;
const extraLine = variation.extraLine?.trim()
  ? stripPII(variation.extraLine.trim())
  : classified.extraLine
    ? stripPII(classified.extraLine)
    : null;
const wantsNamedGuest = detectNamedGuestRequest(message);

// -- Prompt (write-v1, reused). Meal names in the draft's
// language (AR falls back to the EN name per meal).
const mealOptionsForDraft =
  language === "ar"
    ? mealOptionsAr.map((m, i) => m || mealOptions[i] || "")
    : mealOptions;
const prompt = buildWritePrompt(kind, tone, language, {
  eventName,
  dateText,
  timeText,
  venueName,
  venueCity,
  mealOptions: mealOptionsForDraft,
  inviteText: inviteText ? stripPII(inviteText) : null,
  organizerName,
  extraLine,
  lengthHint: variation.lengthHint ?? null,
  doorMode,
});
const factsForValidation: DraftFacts = {
  eventName,
  venueName,
  organizerName,
  mealOptions: mealOptionsForDraft,
  dateText,
  timeText,
  year,
  monthNameEn,
};

// Continue from a kept partial (D-SH3): the kept text is
// the brief's continuation point, not a new draft. The
// prompt carries it as the host's own words.
const continueFrom = variation.continueFrom?.trim() || null;
const finalPrompt = continueFrom
  ? `${prompt}\n- Continue this draft from where it stopped, keeping its words and voice (do not restart): "${stripPII(continueFrom)}"`
  : prompt;

// -- Stream. One model call = one budget count, counted
// when the call actually starts (before the first token).
const model = createChatModel();
await countBudgetCall();
const run = await runChatStream(
  {
    prompt: finalPrompt,
    kind,
    language,
    facts: factsForValidation,
    signal: signal,
    model,
    prefix: continueFrom ?? undefined,
  },
  write,
  // Dependency injection (R6): chat.ts imports no values
  // from ./index, so the route passes the validators in.
  { strip: stripPII, detect: detectInjection, validate: validateDraft },
);
if (run.outcome === "done" && run.draft) {
  write({
    type: "done",
    validated: true,
    kind,
    answerKind: "draft",
    text: run.draft.text,
    degraded,
    ...(wantsNamedGuest
      ? { refusalCode: "R-1G" as const, refusalAnswer: dict.aiRefusalR1G }
      : {}),
  });
  return {
    action: "draft",
    refusalCode: wantsNamedGuest ? "R-1G" : null,
    inputChars: finalPrompt.length,
    outputChars: run.draft.text.length,
    sourcesCount,
    latencyMs: run.latencyMs,
  };
}
if (run.outcome === "aborted") {
  // A Stop tap, a panel close, a scope-change navigation —
  // the server cannot tell them apart (D-B4). The partial
  // stays client-side where it was kept; the row is
  // 'partial', never 'stopped' (reserved for a future
  // explicit stop signal).
  return {
    action: "partial",
    refusalCode: null,
    inputChars: finalPrompt.length,
    outputChars: run.deliveredChars,
    sourcesCount,
    latencyMs: run.latencyMs,
  };
}
// "invalid" (terminal validation failed, or the live stage
// refused/errored) and "error" (model / timeout / busy): the
// run already emitted the refusal / error frame; the row is
// 'partial' when deltas were delivered (the client keeps and
// labels them), 'error' when nothing arrived. BUSY is a
// transient provider state — it logs as R-MODEL, like every
// other provider error in Stage 1.
const refusalCode =
  run.errorCode === "TIMEOUT" || run.errorCode === "BUSY"
    ? "R-MODEL"
    : run.errorCode ?? "R-MODEL";
return {
  action: run.deliveredChars > 0 ? "partial" : "error",
  refusalCode,
  inputChars: finalPrompt.length,
  outputChars: run.deliveredChars,
  sourcesCount,
  latencyMs: run.latencyMs,
};
}
