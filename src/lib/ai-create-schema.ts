/**
 * AI event-creation wire contract (feature-boundaries row 7; was
 * the head of the 1,417-line create leaf). Slots + proposal zod
 * schemas — the write delimiter: unknown keys are dropped, the
 * server re-validates every prior and the confirm payload. The
 * client mirrors these types in `@/lib/ai-panel-types.ts`.
 */
import { z } from "@/lib/zod";

// ---------------------------------------------------------------------------
// Slots + proposal (the wire contract; the client mirrors these
// types in src/lib/ai-panel-types.ts — Stage 1 precedent: small
// unions are duplicated, never imported across the feature
// boundary).
// ---------------------------------------------------------------------------

export const CREATE_EVENT_TYPES = [
  "annual-dinner",
  "wedding",
  "engagement",
  "katb-kitab",
  "henna",
  "birthday",
  "graduation",
  "baby-shower",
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
/**
 * Request-body schemas for POST /api/ai/chat and POST /api/ai/create —
 * the ONE schema object each route validates with at runtime AND the
 * OpenAPI generator documents (scripts/openapi/). Extracted verbatim
 * from the route files for the OpenAPI contract (dual-instance rule:
 * spec schema = runtime validator, same object, no mixed tree).
 */
export const aiChatBodySchema = z
  .object({
    /** The one capability this step ships. Unknown values → 400. */
    capability: z.enum(["writing"]),
    // Whitespace-only is empty (it must not burn quota); huge
    // refuses calmly at the same cap the panel enforces.
    message: z.string().transform((v) => v.trim())
      .refine((v) => v.length >= 1, { message: "Write a few words first." })
      .refine((v) => v.length <= 2000, { message: "That is too long — shorten it a little." }),
    pageKind: z.enum(["home", "dashboard", "new", "settings", "guests", "duplicate"]),
    language: z.enum(["en", "ar"]),
    /** Authorization target only, never the scope. */
    eventId: z.string().min(1).optional(),
    /** Creation-preview facts only (host-typed, no event row yet).
     * Ignored entirely when eventId is set — the server reads the DB. */
    facts: z
      .object({
        name: z.string().max(120).optional(),
        date: z.string().max(40).optional(),
        venueName: z.string().max(120).optional(),
        mealOptions: z.array(z.string().max(60)).max(8).optional(),
      })
      .optional(),
    /** Draft-card controls only (D-B1): kind/tone/length for a
     * variation, a regeneration, or a Continue from a kept partial.
     * Never capability, never scope. */
    variation: z
      .object({
        kind: z.enum(["invitation", "reminder", "thank-you", "note", "story", "programme"]).optional(),
        tone: z.enum(["warm", "formal", "joyful"]).optional(),
        lengthHint: z.enum(["shorter", "longer"]).optional(),
        regenerate: z.boolean().optional(),
        continueFrom: z.string().max(4000).optional(),
        extraLine: z.string().max(140).optional(),
      })
      .optional(),
    /** Event creation (D-EC1): the accumulated slots the client
     * keeps in-session, sent back as the prior for this turn.
     * Re-validated server-side on receipt; a tampered prior cannot
     * create an invalid event (the confirm re-validates again). */
    createSlots: createSlotsSchema.optional(),
    /** A creation-question chip tap: the slot assignment the
     * server applies deterministically (no model call). */
    chipValue: z
      .object({
        slot: z.string().min(1).max(40),
        value: z.string().max(128).nullable().or(z.number()),
      })
      .optional(),
    /** The slot the last creation question asked (lets the server
     * tell a first ask from a re-ask, and skip a dodged optional
     * slot instead of looping on it). */
    lastQuestion: z.string().max(40).optional(),
  })
  .strict();

export const aiCreateBodySchema = z
  .object({
    proposal: createProposalSchema,
    idempotencyKey: z.string().uuid(),
  })
  .strict();
