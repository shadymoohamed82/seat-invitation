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
 * Boundary: a leaf like chat.ts — it imports NOTHING from the
 * feature index (row 7) and never a sibling leaf (R2). The wire
 * schemas, intent/resolution and extraction/merge layers live in
 * shared `src/lib/ai-create-*.ts` (the dependency chain cannot
 * sibling-import); this leaf is proposal assembly, context
 * loading, the stream runner and confirm-side validation. The
 * public index re-exports the whole surface.
 */
import { randomUUID } from "node:crypto";
import { streamObject, type LanguageModel } from "ai";
import { getDb, nowIso } from "@/lib/db";
import { DEFAULT_MEAL_AR } from "@/lib/shared/event-row";
import { EVENT_TYPE_PRESETS } from "@/lib/shared/new-event-presets";
import type { Venue } from "@/lib/types";
import type { TemplateSnapshot } from "@/lib/shared/template-types";
import { isRetiredVenueId, type CreateEventBody } from "@/lib/shared/event-create-schema";
import {
  futureEventDateSchema,
  mealOptionEnSchema,
  nameSchema,
} from "@/lib/sanitize";
import {
  CREATE_DEFAULT_MEAL_AR,
  CREATE_DEFAULT_MEALS,
  CREATE_DEFAULT_TIME,
  createProposalSchema,
  type AiCreateChip,
  type AiCreateEventType,
  type AiCreateMeals,
  type AiCreateProposal,
  type AiCreateRowKey,
  type AiCreateSlots,
  type AiCreateSummaryParts,
} from "@/lib/ai-create-schema";
import {
  resolveCreateDate,
  seatingForVenue,
} from "@/lib/ai-create-resolve";
import {
  buildCreatePrompt,
  createExtractionSchema,
  mergeCreateSlots,
  templateCreateFields,
  type AiCreateExtraction,
  type CreateMergeResult,
  type CreatePromptContext,
} from "@/lib/ai-create-merge";
import { stripPII } from "@/lib/ai-strip";
import type { AiLanguage } from "@/lib/ai-types";

/** Minimisation funnel (Recovery5 Lane C): buildCreatePrompt
 * strips the message, but prior slots + context names reached
 * the model verbatim. Strip every name-shaped input here. */
export function buildSafeCreatePrompt(
  message: string, prior: AiCreateSlots,
  ctx: CreatePromptContext, language: AiLanguage,
): string {
  return buildCreatePrompt(
    message,
    {
      ...prior,
      name: prior.name ? stripPII(prior.name) : undefined,
      templateName: prior.templateName ? stripPII(prior.templateName) : undefined,
    },
    {
      ...ctx,
      venues: ctx.venues.map((v) => ({ ...v, name: stripPII(v.name) })),
      templateNames: ctx.templateNames.map((n: string) => stripPII(n)),
      organizerName: ctx.organizerName ? stripPII(ctx.organizerName) : null,
    },
    language,
  );
}

// ---------------------------------------------------------------------------
// Proposal assembly + validation (server-side, twice: at `done`
// and again at the confirm gate)
// ---------------------------------------------------------------------------

export interface AssembleContext {
  venues: Venue[];
}

/** Check8 slice B: assembly reads the venue from the context the
 * app composition already loaded (built-in halls only) instead of
 * re-fetching through the venues shim (R3). Same gate as the
 * composition's isBuiltInVenueId: present, not custom, not
 * retired. The confirm gate still re-checks live via the injected
 * predicate (validateCreateProposal). */
function builtInVenueFromContext(ctx: AssembleContext, venueId: string): Venue | null {
  const venue = ctx.venues.find((v) => v.id === venueId) ?? null;
  return venue && !venue.isCustom && !isRetiredVenueId(venueId) ? venue : null;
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
 * R2-6 AI audit: proposal defaults follow the SAME event-type
 * preset the manual form uses (EVENT_TYPE_PRESETS, R2-8) — a
 * wedding is invitation + RSVP only, one general link, QR door,
 * hall/seating/meals explicit opt-in, never forced. Explicit
 * host choices (slots) always win over the preset. Annual-dinner
 * and custom keep the documented defaults (hall required, two
 * meals, private links, QR).
 */
export function createPresetFor(eventType: AiCreateEventType | undefined) {
  return EVENT_TYPE_PRESETS[eventType ?? "annual-dinner"];
}

/** True when the type preset makes a slot opt-in, so the chat
 * never asks it as required (wedding place/meals). */
export function createPresetSkipsSlot(
  eventType: AiCreateEventType | undefined,
  slot: "place" | "meals",
): boolean {
  const preset = createPresetFor(eventType);
  return slot === "place" ? preset.hall === false : preset.meals === false;
}

/**
 * Assemble the canonical proposal from slots. Optional slots
 * degrade to the event-type preset defaults above — all tagged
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
  const preset = createPresetFor(slots.eventType);
  // Preset hall:false (wedding etc.) = no hall unless the host
  // explicitly chose one — never a forced place question.
  const venueId = slots.venueId === undefined && preset.hall === false ? null : slots.venueId;
  if (venueId === undefined) return { ok: false, field: "place" };
  let venue: Venue | null = null;
  if (venueId !== null) {
    venue = builtInVenueFromContext(ctx, venueId);
    if (!venue) return { ok: false, field: "place" };
  }
  if (slots.guestCount === undefined) return { ok: false, field: "count" };
  const meals: AiCreateMeals = slots.meals ?? (preset.meals === false ? "none" : "two");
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
  const seatingOff = slots.seatingOff ?? preset.hall === false;
  return {
    ok: true,
    proposal: {
      name,
      nameAssumed: slots.nameAssumed ?? false,
      date: datetime,
      timeAssumed: slots.time === undefined ? true : (slots.timeAssumed ?? false),
      venueId,
      venueName: venue ? venue.name : null,
      venueAssumed: slots.venueAssumed ?? false,
      seating: seatingOff ? null : seatingForVenue(venue),
      guestCount: slots.guestCount,
      countExact: slots.countExact ?? false,
      meals,
      mealNames,
      mealNamesAr,
      mealsAssumed: slots.meals === undefined ? true : (slots.mealsAssumed ?? false),
      linkMode: slots.linkMode ?? preset.linkMode ?? "private",
      doorMode: slots.doorMode ?? preset.doorMode ?? "qr",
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
      const venue = builtInVenueFromContext(ctx, slots.venueId);
      if (venue) {
        partial.venueName = venue.name;
        partial.seating = slots.seatingOff ? null : seatingForVenue(venue);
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
  if (slots.venueId === undefined && !createPresetSkipsSlot(slots.eventType, "place")) {
    missing.push("place");
  }
  if (slots.guestCount === undefined) missing.push("count");
  if (slots.meals === undefined && !createPresetSkipsSlot(slots.eventType, "meals")) {
    missing.push("meals");
  }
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
      // Cost bound (Inventory26): this was the last AI call with
      // no output cap — chat caps at 800, the text provider
      // defaults/clamps, vision caps. 1024 covers the extraction
      // schema's own maxima (1020 string chars + JSON keys/enums,
      // Arabic included) so a legitimate full extraction is never
      // truncated, while a runaway call stops far below the
      // model default instead of billing/quota-burning unbounded.
      maxOutputTokens: 1024,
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
  // Live built-in-venue gate, injected by the app composition
  // (create-composition.ts) — this feature cannot import the
  // seating index (R3), and the confirm gate must re-check the
  // venue against the DB, never a stale context list.
  isBuiltInVenue: (venueId: string) => Promise<boolean>,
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
    if (!(await isBuiltInVenue(proposal.venueId))) return { ok: false, field: "place" };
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


