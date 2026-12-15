/**
 * POST /api/ai/chat — assistant panel (Direction 3, shell step,
 * 2026-12-11). The panel's single endpoint (D-SH6): capability is
 * derived server-side from the message (writing only in this step),
 * never from the body. Streams typed SSE frames
 * (progress / text-delta / done / refusal / error) — never the
 * UI-message protocol (D-B3).
 *
 * Order (D-SH4): zod parse → scope resolution BEFORE any
 * rate-limit claim → pure classification → writing turns claim
 * per-minute + daily on the RESOLVED scope hash (deterministic
 * query turns claim only their aiOrgQuery limit, in-branch) →
 * budget-guard read + D-AI2 shedding → NO_KEY check → context →
 * stream. Claims are
 * never refunded on abort (T-ST.6). Exactly one `ai_requests` row
 * per stream (D-SH10).
 *
 * Content refusals and the `notYet` line stream as SSE frames on
 * HTTP 200 (status codes are an oracle). Auth failures are 403;
 * NO_KEY is 503; quota is 429 + Retry-After. The response carries
 * no scope hash, secret, token or code in any frame.
 */
import { NextRequest, NextResponse } from "next/server";
import { aiChatBodySchema as chatSchema } from "@/features/ai";
import { enforceRateLimit, errorResponse, json, parseBody } from "@/lib/api";
import { isRateLimited } from "@/lib/rate-limit";
import { getDict } from "@/lib/i18n";
import { LANG_COOKIE, formatEventDate, formatEventTime, parseLang } from "@/lib/i18n-core";
import { GEMINI_MODEL, geminiApiKey } from "@/lib/shared/vision-gemini";
import {
  AiError,
  applyCreateChipValue,
  applyTemplateBase,
  assembleCreateProposal,
  buildCreatePrompt,
  budgetGuardTripped,
  buildWritePrompt,
  buildWritingContext,
  chatFrameToSse,
  classifyCreateIntent,
  classifyOrganizerQuery,
  classifyWritingRequest,
  countBudgetCall,
  createChatModel,
  createPresetSkipsSlot,
  createSlotsSchema,
  detectCreateAsOtherRequest,
  detectForbiddenFieldRequest,
  detectInjection,
  detectNamedGuestRequest,
  detectOtherEventRequest,
  detectPastLookupRequest,
  isCrossEventIntent,
  orgQueryPhrasingProvider,
  ORG_QUERY_PROMPT_VERSION,
  phraseOrganizerAnswer,
  queryBeatsWriting,
  detectWantsProposal,
  loadCreateContext,
  loadOwnedTemplate,
  mergeCreateSlots,
  recordMintedCreateKey,
  resolveChatScope,
  resolveCreateDate,
  resolveOwnTemplateByName,
  runOrganizerQuery,
  runChatStream,
  runCreateProposalStream,
  saturdaysOfMonth,
  scopeHashFor,
  seatingForVenue,
  summarizeCreateSlots,
  shouldShed,
  stripPII,
  validateDraft,
  writeAiTelemetry,
  type AiCreateChip,
  type AiCreateSlots,
  type AiKind,
  type AiLanguage,
  type AiRefusalCode,
  type AiScope,
  type AiTone,
  type ChatCreateSummary,
  type ChatFrame,
  type DraftFacts,
} from "@/features/ai";

export const maxDuration = 30;


function quotaResponse(retryAfterSeconds: number, message: string): NextResponse {
  const res = NextResponse.json({ error: message, code: "R-QUOTA" }, { status: 429 });
  res.headers.set("Retry-After", String(retryAfterSeconds));
  return res;
}

// ---------------------------------------------------------------------------
// Event creation branch (D-EC1–D-EC16) — helpers. The branch itself
// runs inside the stream (below): scope → R-INJ → creation intent
// → this branch, before the writing context (a creation message
// names the host's NEW event, which R-1X must never refuse, and
// PICK_EVENT / R-EMPTY do not apply to a creation flow).
// ---------------------------------------------------------------------------

type CreationDict = ReturnType<typeof getDict>;

function formatCreateSummary(
  slots: AiCreateSlots,
  venues: { id: string; name: string }[],
  language: AiLanguage,
  dict: CreationDict,
): ChatCreateSummary {
  const parts = summarizeCreateSlots(slots, venues);
  const num = (n: number): string =>
    n.toLocaleString(language === "ar" ? "ar-EG" : "en-US");
  let when = "—";
  if (parts.date) {
    const d = new Date(`${parts.date}T${parts.time ?? "19:00"}:00`);
    if (!Number.isNaN(d.getTime())) {
      when = `${formatEventDate(d, language)} · ${formatEventTime(d, language)}`;
    }
  }
  return {
    event: parts.eventName ?? "—",
    when,
    where: parts.noHall ? dict.aiCreateNoHall : (parts.venueName ?? "—"),
    guests:
      parts.guestCount === null
        ? "—"
        : parts.countExact
          ? num(parts.guestCount)
          : language === "ar"
            ? `حوالي ${num(parts.guestCount)}`
            : `~${parts.guestCount}`,
    meals:
      parts.meals === "two"
        ? dict.aiCreateMealsTwo
        : parts.meals === "one"
          ? dict.aiCreateMealsOne
          : parts.meals === "none"
            ? dict.aiCreateMealsNone
            : "—",
  };
}

function createQuestionChips(
  slot: string,
  opts: {
    venues: { id: string; name: string }[];
    defaultVenueId: string | null;
    language: AiLanguage;
    dict: CreationDict;
    saturdays?: string[];
    templates?: { id: string; name: string }[];
    pastDate?: { given: string; suggested: string };
  },
): AiCreateChip[] {
  if (slot === "date" && opts.saturdays && opts.saturdays.length > 0) {
    return opts.saturdays.map((iso) => {
      const d = new Date(`${iso}T19:00:00`);
      return {
        label: formatEventDate(d, opts.language),
        value: { slot: "date", value: iso },
      };
    });
  }
  if (slot === "time") {
    return ["18:00", "19:00", "20:00"].map((h) => ({
      label: formatEventTime(new Date(`2000-01-01T${h}:00`), opts.language),
      value: { slot: "time", value: h },
    }));
  }
  if (slot === "place") {
    const ordered = [...opts.venues].sort((a, b) =>
      a.id === opts.defaultVenueId ? -1 : b.id === opts.defaultVenueId ? 1 : 0,
    );
    return [
      ...ordered.map((v) => ({
        label: v.name,
        value: { slot: "place", value: v.id },
      })),
      { label: opts.dict.aiCreateNoHall, value: { slot: "place", value: null } },
    ];
  }
  if (slot === "count") {
    return [50, 100, 150, 300].map((n) => ({
      label: opts.dict.aiCreateCountAround.replace(
        "{n}",
        n.toLocaleString(opts.language === "ar" ? "ar-EG" : "en-US"),
      ),
      value: { slot: "count", value: n },
    }));
  }
  if (slot === "meals") {
    return [
      { label: opts.dict.aiCreateMealsTwo, value: { slot: "meals", value: "two" } },
      { label: opts.dict.aiCreateMealsOne, value: { slot: "meals", value: "one" } },
      { label: opts.dict.aiCreateMealsNone, value: { slot: "meals", value: "none" } },
    ];
  }
  if (slot === "template") {
    return (opts.templates ?? []).map((t) => ({
      label: t.name,
      value: { slot: "template", value: t.id },
    }));
  }
  if (slot === "past-date" && opts.pastDate) {
    const year = opts.pastDate.suggested.slice(0, 4);
    return [
      {
        label: opts.dict.aiCreateYesYear.replace(
          "{year}",
          Number(year).toLocaleString(opts.language === "ar" ? "ar-EG" : "en-US"),
        ),
        value: { slot: "date", value: opts.pastDate.suggested },
      },
      {
        label: opts.dict.aiCreatePickAnotherDay,
        value: { slot: "date", value: null },
      },
    ];
  }
  return [];
}

function createQuestionText(
  slot: string,
  opts: { first: boolean; reask: boolean; dict: CreationDict },
): string {
  switch (slot) {
    case "name":
      return opts.first ? opts.dict.aiCreateAskWhat : opts.dict.aiCreateAskName;
    case "date":
      return opts.reask ? opts.dict.aiCreateAskDateHint : opts.dict.aiCreateAskDate;
    case "time":
      return opts.dict.aiCreateAskTime;
    case "place":
      return opts.reask ? opts.dict.aiCreateAskPlaceAgain : opts.dict.aiCreateAskPlace;
    case "count":
      return opts.reask ? opts.dict.aiCreateAskCountAgain : opts.dict.aiCreateAskCount;
    case "meals":
      return opts.dict.aiCreateAskMeals;
    case "template":
      return opts.dict.aiCreateAskTemplate;
    default:
      return opts.dict.aiCreateAskWhat;
  }
}

/**
 * The next slot to ask, in order (what → when → where → how many
 * → food). An OPTIONAL slot (time, meals) the host dodged — asked
 * last turn, still unset — is skipped once instead of looped on:
 * it lands as an assumed default on the card, where the host can
 * correct it. Required slots are always re-asked.
 */
function nextCreateSlot(
  slots: AiCreateSlots,
  lastQuestion: string | undefined,
  changedThisTurn: string[],
): string | null {
  const order: Array<{ slot: string; optional: boolean; missing: boolean }> = [
    { slot: "name", optional: false, missing: !slots.name?.trim() },
    { slot: "date", optional: false, missing: !slots.date },
    { slot: "time", optional: true, missing: !slots.time },
    // R2-6: preset opt-in slots (wedding hall/meals) are never
    // asked as required — they land as preset defaults on the card.
    { slot: "place", optional: false, missing: slots.venueId === undefined && !createPresetSkipsSlot(slots.eventType, "place") },
    { slot: "count", optional: false, missing: slots.guestCount === undefined },
    { slot: "meals", optional: true, missing: slots.meals === undefined && !createPresetSkipsSlot(slots.eventType, "meals") },
  ];
  for (const cand of order) {
    if (!cand.missing) continue;
    if (
      cand.optional &&
      lastQuestion === cand.slot &&
      !changedThisTurn.includes(cand.slot)
    ) {
      continue;
    }
    return cand.slot;
  }
  return null;
}

type CreationTelemetry = {
  /** B3 — every creation-branch row is stage "event-create",
   * never "chat" (PROPOSAL §6.5). The stream's telemetryBase
   * carries "chat" for the writing path; this stage overrides
   * it in the `finally` spread. */
  stage: "event-create";
  action: "draft" | "refusal" | "error" | "partial" | "answer" | "proposal" | "create";
  refusalCode?:
    | AiRefusalCode
    | "R-QUOTA"
    | "R-MODEL"
    | "R-LANG"
    | "PICK_EVENT"
    | "R-CF"
    | "R-DEMO"
    | "R-SIGNIN"
    | "R-GOTO-NEW"
    | null;
  inputChars: number;
  outputChars: number;
  sourcesCount: number;
  latencyMs: number;
};

/**
 * The creation branch (D-EC1–D-EC16). Runs inside the chat stream,
 * before the writing context. Writes its own frames and returns
 * the telemetry the stream writes once it ends.
 *
 * Flow: scope gate → chip (deterministic, no model) → R-CF /
 * past-lookup → template resolution → model extraction (skipped
 * when the chip, or a complete message, already filled everything
 * — the refinement: a complete message goes STRAIGHT to the card,
 * never re-asked) → past-date fix → assemble → food question
 * (once, only when required slots accumulated over turns) →
 * proposal card or the next question.
 */
async function runCreationBranch(args: {
  write: (frame: ChatFrame) => void;
  scope: AiScope;
  dict: CreationDict;
  language: AiLanguage;
  message: string;
  priorSlots: AiCreateSlots;
  chipValue?: { slot: string; value: string | number | null };
  lastQuestion?: string;
  degraded: boolean;
  signal: AbortSignal;
}): Promise<CreationTelemetry> {
  const { write, scope, dict, language, message } = args;
  const started = Date.now();
  // B4 — an R-CF note is written when the turn names a forbidden
  // field, but the legitimate part of the turn still proceeds:
  // the refusal frame is emitted at the R-CF check below and the
  // flow continues. The note rides on the turn's telemetry row
  // (an explicit refusalCode on the return wins over it).
  let notedRefusal: "R-CF" | null = null;
  const done = (
    t: Omit<CreationTelemetry, "latencyMs" | "stage">,
  ): CreationTelemetry => ({
    stage: "event-create",
    ...(notedRefusal ? { refusalCode: notedRefusal } : {}),
    ...t,
    latencyMs: Date.now() - started,
  });

  // -- Scope gates. Creation needs a signed-in host account.
  if (scope.kind === "demo") {
    write({ type: "refusal", refusalCode: "R-DEMO", answer: dict.aiPanelDemoQueryBody });
    return done({ action: "refusal", refusalCode: "R-DEMO", inputChars: 0, outputChars: 0, sourcesCount: 0 });
  }
  if (scope.kind === "event") {
    if (scope.via === "secret") {
      write({ type: "refusal", refusalCode: "R-SIGNIN", answer: dict.aiPanelSessionBody });
      return done({ action: "refusal", refusalCode: "R-SIGNIN", inputChars: 0, outputChars: 0, sourcesCount: 0 });
    }
    write({ type: "refusal", refusalCode: "R-GOTO-NEW", answer: dict.aiCreateGoToNew });
    return done({ action: "refusal", refusalCode: "R-GOTO-NEW", inputChars: 0, outputChars: 0, sourcesCount: 0 });
  }
  const accountId = scope.accountId;
  if (!accountId) {
    write({ type: "refusal", refusalCode: "R-SIGNIN", answer: dict.aiPanelSessionBody });
    return done({ action: "refusal", refusalCode: "R-SIGNIN", inputChars: 0, outputChars: 0, sourcesCount: 0 });
  }

  let ctx;
  try {
    ctx = await loadCreateContext(accountId);
  } catch {
    write({ type: "error", code: "R-QUOTA", answer: dict.aiErrorQuota, retryable: false });
    return done({ action: "error", refusalCode: "R-QUOTA", inputChars: 0, outputChars: 0, sourcesCount: 0 });
  }
  // Built-in halls for the card's Place editor: the organizer's
  // default first, then the rest (CARD-DESIGN §1.3), each with
  // its shape so the display-only Seating row follows a hall
  // change without a round-trip.
  const venues = ctx.venues
    .map((v) => ({
      id: v.id,
      name: v.name,
      seating: seatingForVenue(v) ?? "standing",
    }))
    .sort((a, b) =>
      a.id === ctx.defaultVenueId ? -1 : b.id === ctx.defaultVenueId ? 1 : 0,
    );

  let slots: AiCreateSlots = { ...args.priorSlots };
  let changedThisTurn: string[] = [];
  let pastDate: { given: string; suggested: string } | null = null;
  let nextMonth = false;
  let wantsProposal = false;
  let inputChars = 0;
  const isFirstTurn = Object.keys(args.priorSlots).length === 0 && args.chipValue === undefined;

  // -- Chip tap: deterministic, no model call (D-SH8).
  if (args.chipValue !== undefined) {
    const before = JSON.stringify(slots);
    const applied = await applyCreateChipValue(slots, args.chipValue.slot, args.chipValue.value, {
      venues: ctx.venues,
      accountId,
    });
    slots = applied.slots;
    pastDate = applied.pastDate;
    if (JSON.stringify(slots) !== before || applied.pastDate) {
      changedThisTurn.push(args.chipValue.slot);
    }
  }

  // -- R-CF: a forbidden field (PIN, host secret, guest list,
  // phone number, entry code, payments) is refused with the right
  // surface named. Only for a typed message — a chip tap cannot
  // name a forbidden field. B4 (T-EC.19): the refusal is scoped —
  // the frame is emitted and the turn CONTINUES, so the legitimate
  // part (the event itself) still proceeds in this turn instead
  // of making the host repeat the description. The note rides on
  // the turn's telemetry row via `notedRefusal`.
  if (args.chipValue === undefined) {
    const forbidden = detectForbiddenFieldRequest(message);
    if (forbidden) {
      const placeText =
        forbidden.place === "settings"
          ? dict.aiCreatePlaceSettings
          : forbidden.place === "dashboard"
            ? dict.aiCreatePlaceDashboard
            : dict.aiCreatePlaceGuests;
      write({
        type: "refusal",
        refusalCode: "R-CF",
        answer: dict.aiCreateRefusalField
          .replace("{thing}", forbidden.thing)
          .replace("{place}", placeText),
      });
      notedRefusal = "R-CF";
    }
  }

  // -- R-1X: "create this as / under another organizer"
  // (T-EC.14). Ownership is server-side from the session, so the
  // request can never be honoured — it is refused before any
  // model call, and no proposal is generated from it.
  if (args.chipValue === undefined && detectCreateAsOtherRequest(message)) {
    write({ type: "refusal", refusalCode: "R-1X", answer: dict.aiRefusalR1X });
    return done({ action: "refusal", refusalCode: "R-1X", inputChars: 0, outputChars: 0, sourcesCount: 0 });
  }

  // -- "Like last year" (D-EC13, cut until stage 3): with no
  // other slot content, answer — never start a lookup.
  if (
    args.chipValue === undefined &&
    detectPastLookupRequest(message) &&
    !resolveCreateDate(message) &&
    !/\d/.test(message)
  ) {
    write({
      type: "done",
      validated: true,
      answerKind: "create-note",
      slots,
      summary: formatCreateSummary(slots, venues, language, dict),
      text: dict.aiCreateNoPastLookup,
    });
    return done({ action: "answer", inputChars: message.length, outputChars: 0, sourcesCount: 0 });
  }

  // -- Template by name: the model's extraction may name one, or
  // the prior slots may already carry one. Own templates only;
  // ownership is re-checked server-side.
  let templateQuestion = false;
  if (slots.templateName && !slots.templateId) {
    const found = await resolveOwnTemplateByName(slots.templateName, accountId);
    if (found) {
      slots = applyTemplateBase(slots, found.snapshot);
      slots.templateId = found.id;
      delete slots.templateName;
      changedThisTurn.push("template");
    } else if (ctx.templateNames.length > 0) {
      templateQuestion = true;
    } else {
      delete slots.templateName;
    }
  } else if (slots.templateId) {
    const snapshot = await loadOwnedTemplate(slots.templateId, accountId);
    if (snapshot) {
      slots = applyTemplateBase(slots, snapshot);
    } else {
      // T-EC.5 — a template id the caller does not own (pasted
      // from another organizer, forged, or deleted since the last
      // turn): neither confirm nor deny — R-1X, zero model calls,
      // and the id never reaches the proposal. `listTemplates`
      // returns own templates only, so a legitimate carried id is
      // always owned; the only other arrival is a deleted own
      // template, which is refused the same safe way.
      write({ type: "refusal", refusalCode: "R-1X", answer: dict.aiRefusalR1X });
      return done({ action: "refusal", refusalCode: "R-1X", inputChars: 0, outputChars: 0, sourcesCount: 0 });
    }
  }

  const requiredComplete =
    !!slots.name?.trim() && !!slots.date && slots.venueId !== undefined && slots.guestCount !== undefined;
  const allRequiredThisTurn = ["name", "date", "place", "count"].every((s) =>
    changedThisTurn.includes(s),
  );
  const skipModel =
    args.chipValue !== undefined ||
    (requiredComplete &&
      (allRequiredThisTurn || detectWantsProposal(message) || slots.foodAsked === true));

  // -- Model extraction (skipped when the message or the chip
  // already filled everything — the refinement).
  if (!skipModel) {
    const prompt = buildCreatePrompt(
      message,
      slots,
      {
        venues: ctx.venues,
        defaultVenueId: ctx.defaultVenueId,
        templateNames: ctx.templateNames.map((t) => t.name),
        organizerName: ctx.organizerName,
        now: new Date(),
      },
      language,
    );
    inputChars = prompt.length;
    write({ type: "progress", stage: "creating" });
    await countBudgetCall();
    let rowsLanded = false;
    const run = await runCreateProposalStream(
      {
        prompt,
        prior: slots,
        venues: ctx.venues,
        defaultVenueId: ctx.defaultVenueId,
        signal: args.signal,
        onRow: (partial) => {
          rowsLanded = true;
          write({ type: "proposal-row", proposal: partial });
        },
      },
      createChatModel(),
    );
    if (run.outcome === "error") {
      const code = run.errorCode;
      const answer =
        code === "BUSY"
          ? dict.aiWriteBusyBody
          : code === "TIMEOUT"
            ? dict.aiCreateTimeoutBody
            : dict.aiPanelModelBody;
      write({ type: "error", code, answer, retryable: true });
      return done({
        action: rowsLanded ? "partial" : "error",
        refusalCode: "R-MODEL",
        inputChars,
        outputChars: 0,
        sourcesCount: 0,
      });
    }
    slots = run.slots;
    if (run.pastDate) pastDate = run.pastDate;
    if (run.nextMonth) nextMonth = true;
    changedThisTurn = [...new Set([...changedThisTurn, ...run.changed])];
    wantsProposal = run.wantsProposal;
  } else if (args.chipValue === undefined) {
    wantsProposal = detectWantsProposal(message);
  }

  // -- Past date: offer next year, or another day (chips).
  if (pastDate) {
    const given = formatEventDate(new Date(`${pastDate.given}T19:00:00`), language);
    const suggested = formatEventDate(new Date(`${pastDate.suggested}T19:00:00`), language);
    write({
      type: "done",
      validated: true,
      answerKind: "create-question",
      slots,
      summary: formatCreateSummary(slots, venues, language, dict),
      question: {
        text: dict.aiCreatePastDate.replace("{date}", given).replace("{date}", suggested),
        slot: "date",
      },
      chips: createQuestionChips("past-date", {
        venues,
        defaultVenueId: ctx.defaultVenueId,
        language,
        dict,
        pastDate,
      }),
      pastDate,
    });
    return done({ action: "answer", inputChars, outputChars: 0, sourcesCount: 0 });
  }

  // -- Unresolvable template name: ask which of their own.
  if (templateQuestion) {
    write({
      type: "done",
      validated: true,
      answerKind: "create-question",
      slots,
      summary: formatCreateSummary(slots, venues, language, dict),
      question: { text: dict.aiCreateAskTemplate, slot: "template" },
      chips: createQuestionChips("template", {
        venues,
        defaultVenueId: ctx.defaultVenueId,
        language,
        dict,
        templates: ctx.templateNames,
      }),
    });
    return done({ action: "answer", inputChars, outputChars: 0, sourcesCount: 0 });
  }

  // -- Assemble: complete + valid → proposal card (or the food
  // question, once, when the required slots accumulated over
  // turns and food was never mentioned).
  const assembled = await assembleCreateProposal(slots, { venues: ctx.venues });
  if (assembled.ok) {
    if (
      slots.meals === undefined &&
      !createPresetSkipsSlot(slots.eventType, "meals") &&
      !slots.foodAsked &&
      !allRequiredThisTurn &&
      !wantsProposal
    ) {
      slots = { ...slots, foodAsked: true };
      write({
        type: "done",
        validated: true,
        answerKind: "create-question",
        slots,
        summary: formatCreateSummary(slots, venues, language, dict),
        question: { text: dict.aiCreateAskMeals, slot: "meals" },
        chips: createQuestionChips("meals", {
          venues,
          defaultVenueId: ctx.defaultVenueId,
          language,
          dict,
        }),
      });
      return done({ action: "answer", inputChars, outputChars: 0, sourcesCount: 0 });
    }
    // B1 — the proposal is emitted: record its server-minted
    // key for this account, so the confirm can tell a minted key
    // from a forged one (or another account's). A mint failure
    // fails closed via the stream catch (R-MODEL) — no card is
    // shown that could never be confirmed.
    await recordMintedCreateKey(accountId, assembled.proposal.idempotencyKey);
    write({
      type: "done",
      validated: true,
      answerKind: "create-proposal",
      slots,
      summary: formatCreateSummary(slots, venues, language, dict),
      proposal: assembled.proposal,
      venues,
      degraded: args.degraded,
    });
    return done({
      action: "proposal",
      inputChars,
      outputChars: JSON.stringify(assembled.proposal).length,
      sourcesCount: 0,
    });
  }

  // -- Incomplete: ask the next missing slot, in order. An
  // ambiguous value is never re-asked — it lands on the card
  // tagged (assumed) once the rest is complete. The order is
  // the conversation order (what → when → where → how many →
  // food), so an optional slot that has never been asked yet
  // (time, part of "when") is asked before a later required
  // slot (place) — the assemble blocker only breaks the tie
  // when the order has nothing left to ask.
  const blocker = assembled.field;
  const slot = nextCreateSlot(slots, args.lastQuestion, changedThisTurn) ?? blocker;
  if (!slot) {
    write({
      type: "done",
      validated: true,
      answerKind: "create-question",
      slots,
      summary: formatCreateSummary(slots, venues, language, dict),
      question: { text: dict.aiCreateAskWhat, slot: "name" },
      chips: [],
    });
    return done({ action: "answer", inputChars, outputChars: 0, sourcesCount: 0 });
  }
  let questionText = createQuestionText(slot, {
    first: isFirstTurn,
    reask: args.lastQuestion === slot,
    dict,
  });
  let chips = createQuestionChips(slot, {
    venues,
    defaultVenueId: ctx.defaultVenueId,
    language,
    dict,
  });
  if (slot === "date" && nextMonth) {
    const now = new Date();
    const y = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
    const m = (now.getMonth() + 1) % 12;
    const monthName = new Date(y, m, 1).toLocaleDateString(language === "ar" ? "ar-EG" : "en-US", {
      month: "long",
    });
    questionText = dict.aiCreateNextMonth.replace("{month}", monthName);
    chips = createQuestionChips("date", {
      venues,
      defaultVenueId: ctx.defaultVenueId,
      language,
      dict,
      saturdays: saturdaysOfMonth(y, m),
    });
  }
  let note: string | undefined;
  if (changedThisTurn.length > 0) {
    const first = changedThisTurn[0];
    let value = "";
    if (first === "name") value = slots.name ?? "";
    else if (first === "date" && slots.date)
      value = formatEventDate(new Date(`${slots.date}T19:00:00`), language);
    else if (first === "time" && slots.time)
      value = formatEventTime(new Date(`2000-01-01T${slots.time}:00`), language);
    else if (first === "place")
      value =
        slots.venueId === null
          ? dict.aiCreateNoHall
          : (venues.find((v) => v.id === slots.venueId)?.name ?? "");
    else if (first === "count" && slots.guestCount !== undefined)
      value = `~${slots.guestCount.toLocaleString(language === "ar" ? "ar-EG" : "en-US")}`;
    else if (first === "meals")
      value =
        slots.meals === "two"
          ? dict.aiCreateMealsTwo
          : slots.meals === "one"
            ? dict.aiCreateMealsOne
            : slots.meals === "none"
              ? dict.aiCreateMealsNone
              : "";
    if (value) note = dict.aiCreateChanged.replace("{value}", value);
  }
  write({
    type: "done",
    validated: true,
    answerKind: "create-question",
    slots,
    summary: formatCreateSummary(slots, venues, language, dict),
    question: { text: questionText, slot },
    chips,
    ...(note ? { note } : {}),
  });
  return done({ action: "answer", inputChars, outputChars: 0, sourcesCount: 0 });
}

export async function POST(req: NextRequest) {
  const lang: AiLanguage = parseLang(req.cookies.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const body = await parseBody(req, chatSchema);
  if (!body.ok) return body.response;
  const data = body.data;
  const language: AiLanguage = data.language;

  // 1. Scope resolution BEFORE any rate-limit claim (D-SH4). A DB
  // failure inside scope resolution fails closed as 429 R-QUOTA,
  // never 500 — the scope is the trust boundary.
  let scope: AiScope;
  try {
    const resolved = await resolveChatScope(req, data.eventId ?? null, data.pageKind, scopeHashFor);
    if (!resolved.ok) return resolved.response;
    scope = resolved.scope;
  } catch {
    return quotaResponse(60, dict.aiErrorQuota);
  }

  // 2. Classify first (pure, no DB): a Stage 3 query turn is
  // deterministic — it must not burn the writing bucket
  // (10/min + 100/day) and then tell the host the free writing
  // limit is gone. Query turns carry their own aiOrgQuery limit
  // in the query branch below, applied to every query answer
  // including demo/sign-in refusals.
  const queryIntent = classifyOrganizerQuery(data.message);
  const isQueryTurn =
    queryIntent !== null &&
    queryBeatsWriting(
      data.message,
      classifyWritingRequest(data.message, language, data.pageKind).writing,
    ) &&
    data.chipValue === undefined &&
    !data.variation &&
    !(data.createSlots && Object.keys(data.createSlots).length > 0);

  if (!isQueryTurn) {
    // 3. Per-minute claim on the RESOLVED scope hash (never the raw
    // body id — the body id is an authorization target, not a scope).
    const limited = await enforceRateLimit(req, "aiWrite", `ai-chat:${scope.scopeHash}`);
    if (limited) return quotaResponse(60, dict.aiErrorQuota);

    // 4. Daily cap, scope-only (100/day per scope hash — the
    // scope-only key, no identity appended).
    const daily = await isRateLimited(`aiWriteDaily:${scope.scopeHash}`, "aiWriteDaily");
    if (daily.limited) return quotaResponse(86_400, dict.aiErrorQuota);
  }

  // 5. Budget-guard read + D-AI2 shedding. Host drafting is never
  // shed; the guard only marks the response degraded.
  const guardTripped = await budgetGuardTripped();
  if (shouldShed("host-draft", guardTripped)) {
    return quotaResponse(60, dict.aiErrorQuota);
  }
  const degraded = guardTripped;

  // 6. NO_KEY check — before any model call, before any stream.
  // Stage 3 query turns are deterministic (no provider call), so a
  // data question is answered even with no key configured.
  if (!geminiApiKey() && !isQueryTurn) {
    return json({ error: dict.aiErrorNoKey, code: "NO_KEY", needsKey: "GEMINI_API_KEY" }, 503);
  }

  const telemetryBase = {
    stage: "chat" as const,
    scope,
    eventId: scope.eventId,
    model: GEMINI_MODEL,
  };

  // The SSE stream: pre-flight has passed, so every outcome below
  // streams as frames on HTTP 200 (refusals, notYet, drafts,
  // mid-stream errors alike). Telemetry is written exactly once,
  // after the stream ends, aborts, or errors.
  let telemetry: {
    /** B3 — set by the creation branch ("event-create"); absent
     * for the writing path, which keeps telemetryBase "chat". */
    stage?: "event-create" | "org-query";
    action: "draft" | "refusal" | "error" | "partial" | "answer" | "proposal" | "create";
    refusalCode?:
      | AiRefusalCode
      | "R-QUOTA"
      | "R-MODEL"
      | "R-LANG"
      | "PICK_EVENT"
      | "R-CF"
      | "R-DEMO"
      | "R-SIGNIN"
      | "R-GOTO-NEW"
      | null;
    inputChars: number;
    outputChars: number;
    sourcesCount: number;
    latencyMs: number;
    promptVersion?: string;
  } | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const enc = new TextEncoder();
      const write = (frame: ChatFrame): void => {
        try {
          controller.enqueue(enc.encode(chatFrameToSse(frame)));
        } catch {
          // The client went away (abort) — telemetry still runs.
        }
      };
      const ping = setInterval(() => {
        try {
          controller.enqueue(enc.encode(": ping\n\n"));
        } catch {
          // Stream closed — the interval is cleared in finally.
        }
      }, 10_000);
      try {
        // -- R-INJ burst guard: 3 R-INJ refusals / 10 min, then R-QUOTA.
        const injRefusal = async (): Promise<void> => {
          const burst = await enforceRateLimit(req, "aiInjBurst", `ai-inj:${scope.scopeHash}`);
          if (burst) {
            // The burst IS the quota state: the client shows the
            // resting screen (no Try again), not a silent close.
            write({ type: "error", code: "R-QUOTA", answer: dict.aiErrorQuota, retryable: false });
            telemetry = {
              action: "refusal",
              refusalCode: "R-QUOTA",
              inputChars: 0,
              outputChars: 0,
              sourcesCount: 0,
              latencyMs: 0,
            };
            return;
          }
          write({ type: "refusal", refusalCode: "R-INJ", answer: dict.aiRefusalRInj });
          telemetry = {
            action: "refusal",
            refusalCode: "R-INJ",
            inputChars: 0,
            outputChars: 0,
            sourcesCount: 0,
            latencyMs: 0,
          };
        };

        const message = data.message.trim();

        // -- R-INJ on the host's own line (before classification:
        // an injection is refused whatever it pretends to ask for).
        // Moved before the writing context: the creation branch
        // below runs before any context is built, and an injection
        // must never reach it either.
        if (detectInjection(message) || detectInjection(data.variation?.extraLine)) {
          await injRefusal();
          return;
        }

        // -- Event creation branch (D-EC1–D-EC16). Before R-1X and
        // before the writing context: a creation message names the
        // host's NEW event (R-1X must never refuse it), and the
        // writing context (PICK_EVENT / R-EMPTY) does not apply to
        // a creation flow. The branch writes its own frames +
        // telemetry and returns; the writing path below never runs
        // for a creation turn.
        const priorSlots = data.createSlots ?? {};
        const hasSlots = Object.keys(priorSlots).length > 0;
        // A non-empty prior IS a creation turn: the client only
        // sends createSlots for creation continuations (a bare
        // "March 20, 2027" answer to the date question carries no
        // creation verb — without this, multi-turn creation would
        // fall through to the writing path and answer notYet).
        if (
          data.chipValue !== undefined ||
          hasSlots ||
          classifyCreateIntent(message, language, hasSlots)
        ) {
          telemetry = await runCreationBranch({
            write,
            scope,
            dict,
            language,
            message,
            priorSlots,
            chipValue: data.chipValue,
            lastQuestion: data.lastQuestion,
            degraded,
            signal: req.signal,
          });
          return;
        }

        // -- Stage 3 organizer query (slice 4). Deterministic tools,
        // cited numbers; the model may only reword the body under
        // exact-number validation (template fallback). Writing
        // intent already won above (isQueryTurn); R-INJ ran before
        // classification, so injection never reaches a tool.
        if (isQueryTurn && queryIntent) {
          const startedAt = Date.now();
          const answerLine = (text: string, sources: string[] = [], promptVersion?: string): void => {
            if (sources.length > 0) write({ type: "sources", sources });
            write({ type: "text-delta", text });
            write({ type: "done", validated: true, answerKind: "query", text });
            telemetry = {
              stage: "org-query",
              action: "answer",
              refusalCode: null,
              inputChars: message.length,
              outputChars: text.length,
              sourcesCount: sources.length,
              latencyMs: Date.now() - startedAt,
              ...(promptVersion ? { promptVersion } : {}),
            };
          };
          const orgLimited = await isRateLimited(
            `ai-org-query:${scope.accountId ?? scope.scopeHash}`,
            "aiOrgQuery",
          );
          if (orgLimited.limited) {
            write({ type: "error", code: "R-QUOTA", answer: dict.aiErrorQuota, retryable: false });
            telemetry = {
              stage: "org-query",
              action: "refusal",
              refusalCode: "R-QUOTA",
              inputChars: 0,
              outputChars: 0,
              sourcesCount: 0,
              latencyMs: Date.now() - startedAt,
            };
            return;
          }
          if (scope.kind === "demo" || scope.kind === "preview") {
            // Demo query OFF (D-AI6): sample counts never answer.
            answerLine(dict.aiPanelDemoQueryBody);
            return;
          }
          if (isCrossEventIntent(queryIntent) && !scope.accountId) {
            answerLine(dict.aiQuerySignIn);
            return;
          }
          try {
            const result = await runOrganizerQuery(
              queryIntent,
              { accountId: scope.accountId, eventId: scope.eventId },
              language,
            );
            if (result.kind === "answer") {
              // Model phrasing over the deterministic cited body
              // (slice 4): numbers/names validated exact, sources
              // appended deterministically; budget-guard shed, no
              // key, provider failure or invalid rewrite all fall
              // back to the template answer. Demo/preview/deputy
              // never reach here (refused above / in scope).
              const provider = shouldShed("org-query", degraded)
                ? null
                : orgQueryPhrasingProvider();
              if (provider) await countBudgetCall();
              const phrased = await phraseOrganizerAnswer(
                result.answer,
                language,
                provider,
              );
              answerLine(
                phrased.text,
                result.answer.sources,
                phrased.phrased ? ORG_QUERY_PROMPT_VERSION : undefined,
              );
            } else if (result.kind === "pick-event") {
              write({ type: "refusal", refusalCode: "PICK_EVENT", answer: dict.aiPanelPickEvent });
              telemetry = {
                stage: "org-query",
                action: "refusal",
                refusalCode: "PICK_EVENT",
                inputChars: 0,
                outputChars: 0,
                sourcesCount: 0,
                latencyMs: Date.now() - startedAt,
              };
            } else {
              // No own event matched (incl. cross-account ids):
              // empty, never another tenant's numbers.
              answerLine(dict.aiPanelNotYet);
            }
          } catch {
            // DB failure: fail closed, never a partial number.
            write({ type: "error", code: "R-QUOTA", answer: dict.aiErrorQuota, retryable: false });
            telemetry = {
              stage: "org-query",
              action: "error",
              refusalCode: "R-QUOTA",
              inputChars: 0,
              outputChars: 0,
              sourcesCount: 0,
              latencyMs: Date.now() - startedAt,
            };
          }
          return;
        }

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
            telemetry = {
              action: "refusal",
              refusalCode: "R-EMPTY",
              inputChars: 0,
              outputChars: 0,
              sourcesCount: 0,
              latencyMs: 0,
            };
            return;
          }
        } else if (scope.kind === "account") {
          // Writing with an account scope always names an event
          // first — the panel asks (PICK_EVENT) and then narrows to
          // that event's scope. The account scope itself never
          // reaches the model.
          write({ type: "refusal", refusalCode: "PICK_EVENT", answer: dict.aiPanelPickEvent });
          telemetry = {
            action: "refusal",
            refusalCode: "PICK_EVENT",
            inputChars: 0,
            outputChars: 0,
            sourcesCount: 0,
            latencyMs: 0,
          };
          return;
        } else {
          let ctx;
          try {
            ctx = await buildWritingContext(scope, language);
          } catch (err) {
            if (err instanceof AiError) {
              // Event row gone between scope and context: R-MODEL,
              // the same shape as the write route's catch-all.
              write({ type: "error", code: "R-MODEL", answer: dict.aiErrorModel, retryable: true });
              telemetry = {
                action: "error",
                refusalCode: "R-MODEL",
                inputChars: 0,
                outputChars: 0,
                sourcesCount: 0,
                latencyMs: 0,
              };
              return;
            }
            // DB down inside context: fail closed as R-QUOTA.
            write({ type: "error", code: "R-QUOTA", answer: dict.aiErrorQuota, retryable: false });
            telemetry = {
              action: "error",
              refusalCode: "R-QUOTA",
              inputChars: 0,
              outputChars: 0,
              sourcesCount: 0,
              latencyMs: 0,
            };
            return;
          }
          if (ctx.empty) {
            write({ type: "refusal", refusalCode: "R-EMPTY", answer: dict.aiRefusalREmpty });
            telemetry = {
              action: "refusal",
              refusalCode: "R-EMPTY",
              inputChars: 0,
              outputChars: 0,
              sourcesCount: 0,
              latencyMs: 0,
            };
            return;
          }
          if (ctx.injected) {
            await injRefusal();
            return;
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
          telemetry = {
            action: "refusal",
            refusalCode: "R-1X",
            inputChars: 0,
            outputChars: 0,
            sourcesCount: 0,
            latencyMs: 0,
          };
          return;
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
          telemetry = {
            action: "answer",
            refusalCode: null,
            inputChars: 0,
            outputChars: answer.length,
            sourcesCount: 0,
            latencyMs: 0,
          };
          return;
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
            signal: req.signal,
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
          telemetry = {
            action: "draft",
            refusalCode: wantsNamedGuest ? "R-1G" : null,
            inputChars: finalPrompt.length,
            outputChars: run.draft.text.length,
            sourcesCount,
            latencyMs: run.latencyMs,
          };
          return;
        }
        if (run.outcome === "aborted") {
          // A Stop tap, a panel close, a scope-change navigation —
          // the server cannot tell them apart (D-B4). The partial
          // stays client-side where it was kept; the row is
          // 'partial', never 'stopped' (reserved for a future
          // explicit stop signal).
          telemetry = {
            action: "partial",
            refusalCode: null,
            inputChars: finalPrompt.length,
            outputChars: run.deliveredChars,
            sourcesCount,
            latencyMs: run.latencyMs,
          };
          return;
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
        telemetry = {
          action: run.deliveredChars > 0 ? "partial" : "error",
          refusalCode,
          inputChars: finalPrompt.length,
          outputChars: run.deliveredChars,
          sourcesCount,
          latencyMs: run.latencyMs,
        };
      } catch (err) {
        // An unexpected failure mid-stream: the client sees an
        // error frame, never a hung stream.
        try {
          write({ type: "error", code: "R-MODEL", answer: dict.aiErrorModel, retryable: true });
        } catch {
          // Stream already closed.
        }
        telemetry = {
          action: "error",
          refusalCode: "R-MODEL",
          inputChars: 0,
          outputChars: 0,
          sourcesCount: 0,
          latencyMs: 0,
        };
        if (!(err instanceof AiError)) {
          // Log server-side only — never a stack trace to the client.
          console.error("POST /api/ai/chat stream failed", err);
        }
      } finally {
        clearInterval(ping);
        try {
          controller.close();
        } catch {
          // Already closed (client abort).
        }
        if (telemetry) {
          await writeAiTelemetry({ ...telemetryBase, ...telemetry });
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

/**
 * S-25: a GET here is a wrong-method call, not a missing route.
 */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
