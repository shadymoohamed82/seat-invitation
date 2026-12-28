/**
 * The event-creation branch of /api/ai/chat (D-EC1–D-EC16; check6
 * slice A extraction — verbatim from route.ts). Runs inside the
 * chat stream before the writing context; writes its own frames
 * and returns the telemetry the stream writes once it ends.
 * AI minimisation unchanged: names/event facts only reach the
 * model, never phones or entry codes.
 */
import { formatEventDate, formatEventTime } from "@/lib/i18n-core";
import {
  applyTemplateBase,
  assembleCreateProposal,
  buildSafeCreatePrompt,
  countBudgetCall,
  createChatModel,
  createPresetSkipsSlot,
  detectCreateAsOtherRequest,
  detectForbiddenFieldRequest,
  detectPastLookupRequest,
  detectWantsProposal,
  recordMintedCreateKey,
  resolveCreateDate,
  runCreateProposalStream,
  saturdaysOfMonth,
  seatingForVenue,
  type AiCreateSlots,
  type AiLanguage,
  type AiScope,
  type ChatFrame,
} from "@/features/ai";
import {
  applyCreateChipValue,
  loadCreateContext,
  loadOwnedTemplate,
  resolveOwnTemplateByName,
} from "../create-composition";
import {
  createQuestionChips,
  createQuestionText,
  formatCreateSummary,
  nextCreateSlot,
} from "./creation-questions";
import type { ChatDict, CreationTelemetry } from "./chat-types";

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
export async function runCreationBranch(args: {
  write: (frame: ChatFrame) => void;
  scope: AiScope;
  dict: ChatDict;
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
    const prompt = buildSafeCreatePrompt(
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
