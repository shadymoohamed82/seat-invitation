/**
 * Event-create schema vocabulary (feature boundaries row 5,
 * slice 5F; D-5-7) — createSchema / CreateEventBody /
 * isRetiredVenueId split out of src/lib/event-create.ts into
 * shared: client-safe zod + sanitize only, no database, so the
 * ai feature and the routes import this leaf directly and no new
 * shim is needed. The creation ORCHESTRATION that executes a
 * validated body lives in the events feature
 * (features/events/creation-orchestration.ts).
 */
import { z } from "@/lib/zod";
import { RETIRED_VENUE_IDS } from "@/lib/shared/retired-venues";
import { hallSectionsSchema } from "@/lib/shared/api-schemas/events";
import {
  customQuestionsSchema,
  futureEventDateSchema,
  idSchema,
  inviteTextSchema,
  mealOptionEnSchema,
  mealOptionsArSchema,
  nameSchema,
} from "@/lib/sanitize";

const tableSpecSchema = z.object({
  label: z.string().min(1).max(16),
  kind: z.enum(["round", "long", "square", "oval"]),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  vip: z.boolean(),
  seats: z.number().int().min(1).max(20),
  // v2.5 (A1): dense-hall geometry — compact scale, long-table
  // height, long-table orientation. Validated again server-side.
  scale: z.number().min(0.5).max(1).optional(),
  hPct: z.number().min(5).max(50).optional(),
  orient: z.enum(["v", "h"]).optional(),
});

const themeSchema = z.object({
  bg: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  surface: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  ink: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  muted: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  gold: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  goldDeep: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  burgundy: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});

/**
 * A custom venue, created WITH the event (v2.3, §4): the host
 * describes the place, the site draws the map, and nothing is saved
 * until the host presses Create on the final form. The layout is
 * validated server-side with checkLayout in createCustomVenue —
 * never trust the client's coordinates — and a failing layout is
 * refused with 400 before any row exists.
 */
// v2.24 (item 3): the drawn feature zones (stage, entrance, dance
// floor, screen, auction) — the same list the client preview draws
// (featuresForLayout) and the live map reads. Validated like the
// layout: never trust the client's coordinates — createCustomVenue
// re-validates the tables against these zones and refuses on overlap.
// The refine refuses an inverted box (x0 >= x1 or y0 >= y1), which
// would otherwise pass zod and only be caught implicitly by the
// overlap validation.
const hallFeatureSchema = z
  .object({
    label: z.string().min(1).max(32),
    x0: z.number().min(0).max(100),
    x1: z.number().min(0).max(100),
    y0: z.number().min(0).max(100),
    y1: z.number().min(0).max(100),
  })
  .refine((f) => f.x0 < f.x1 && f.y0 < f.y1);
const customVenueSchema = z.object({
  name: nameSchema,
  // v2.5 (A1): at most 30 round + 4 long = 34 tables. The old cap
  // (18 = 16 round + 2 long) would refuse the big halls the
  // generator now draws — the route must not be stricter than the
  // geometry it validates.
  layout: z.array(tableSpecSchema).min(1).max(34),
  // A data URL (database photo, v2.3) or a legacy /venues/ path.
  photo: z
    .string()
    .max(400_000)
    .refine(
      (v) => v.startsWith("data:image/") || v.startsWith("/venues/"),
      { message: "That photo could not be read." },
    )
    .nullable()
    .optional(),
  theme: themeSchema,
  features: z.array(hallFeatureSchema).max(8).optional(),
});

export const createSchema = z.object({
  // nameSchema sanitises (strips markup) and requires a real name.
  name: nameSchema,
  // v2.5 (A10): creation refuses a past date server-side too (the
  // form already did — the server must not trust it).
  date: futureEventDateSchema,
  // Exactly one of venueId / customVenue: a built-in (or saved) hall,
  // or a brand-new custom hall created with the event.
  venueId: idSchema.optional(),
  customVenue: customVenueSchema.optional(),
  linkMode: z.enum(["private", "general"]).optional(),
  // F-1 (full-team round, Phase 2): the host may state generalOpen
  // explicitly; when they do not, the pass-through below decides
  // (an explicit general link is born open). Absent here stays
  // absent — resolveEventCreation still applies the hall-type
  // default for a private link.
  generalOpen: z.boolean().optional(),
  // v2.8 Wave 2 — control dial at creation (§c.1).
  pickMode: z.enum(["instant", "approval"]).optional(),
  // Full-team round, Phase 2, door mode — design §1: how the door
  // team lets guests in. 'qr' (default) or 'name-list'.
  doorMode: z.enum(["qr", "name-list"]).optional(),
  // E11: opt into men/women separated halls at creation.
  hallSections: hallSectionsSchema.optional(),
  // Full-team round, Phase 2 (template apply through the picker):
  // four OPTIONAL fields a template carries, applied post-creation
  // like the template apply path does (templates.ts), so a template
  // applied through the picker + create form keeps its settings
  // instead of falling back to creation defaults. Absent = default:
  // seatCap null (no cap), generalOpen decided by the pass-through
  // below, autoApproveClean false, approvalExpectation unset.
  // seatCap bounds mirror PATCH /api/events/[id] (0–1000).
  seatCap: z.number().int().min(0).max(1000).nullable().optional(),
  // v2.8 Wave 2 (control dial): approve clean picks automatically
  // as they arrive. A creation field only via this route — the
  // create form itself does not offer it; the picker passes a
  // template's value through.
  autoApproveClean: z.boolean().optional(),
  // v2.7 (door tool): what the host tells a waiting guest to
  // expect. Max 200, mirroring PATCH /api/events/[id].
  approvalExpectation: z.string().max(200).nullable().optional(),
  // Full-team round, Phase 2 (template apply through the picker):
  // the snapshot's questions + theme override ride the same way as
  // the four fields above — createEventWithHostSecret already
  // stores them, the route just never accepted them. Absent =
  // defaults (no questions, no override). The questions cap (4)
  // is the product rule every write path enforces, so a template
  // saved through the product can never exceed it.
  customQuestions: customQuestionsSchema.optional(),
  themeOverride: themeSchema.nullable().optional(),
  // v2.11 (Phase 3): save the new event to the signed-in host's
  // account at creation (the "save to my account" checkbox). The
  // account is never required — without it, creation works exactly
  // as before, secret-link-first.
  saveToAccount: z.boolean().optional(),
  // Studio publish idempotency (migration 054): the device-local
  // draft's id, sent only by the Studio. The route derives an
  // account-scoped hash and replays the original occasion on a
  // retry instead of minting a duplicate. Absent = today's
  // behaviour for the full creation flow / AI confirm. Present
  // requires the resolved account (refused ACCOUNT_REQUIRED
  // anonymous) — an unowned replayable event is never minted.
  studioOperationId: z.string().uuid().optional(),
  // v2.28 (meal language): the host-side meal NAME field — Arabic
  // here would show up in the English invitation, so it is refused
  // (400) with a plain reason. The guest confirm/change routes keep
  // the plain schema for the meal VALUE (see sanitize.ts).
  // Phase 3 (M2): an EXPLICIT [] means "no meals" — the meals
  // editor allows zero options now. Omission still means the
  // default two (resolveEventCreation decides, not the schema).
  mealOptions: z.array(mealOptionEnSchema).max(8).optional(),
  // Arabic meal names, same order as mealOptions ("" = not set).
  mealOptionsAr: mealOptionsArSchema.optional(),
  // Phase 3 (M2): the preset label the event was created as. A
  // label only — no reader branches on it; behaviour follows the
  // data (venue_id, meal_options). Absent = unrecorded.
  eventType: z
    .enum([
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
    ])
    .optional(),
  // Short welcome text shown on the guest's invitation.
  inviteText: inviteTextSchema.optional(),
  // Direction 3, stage 1: the host approved an AI draft into the
  // invitation field — the server records ai_draft_created.
  aiApproved: z.boolean().optional(),
  // Step 6 (integration round, D5): a template applied through
  // the picker may carry a hall with seating turned OFF — the new
  // event keeps the venue but is born with zero tables (see
  // resolveEventCreation). Only the template fill sends it; the
  // form never offers it, and absent keeps today's behaviour.
  seatingOff: z.boolean().optional(),
  // Design at creation (market gaps): the catalogue design chosen
  // in the creation flow for wedding/occasion types. Only the three
  // catalogue ids; absent = no design choice (today's behaviour).
  // The orchestration pairs it with an occasion type server-side —
  // a design sent for a dinner/conference is ignored, never forced.
  designId: z.enum(["arch-ivory", "garden-dusk", "quiet-line", "winter-arch"]).optional(),
  // v2.6 (P1-4): venue-numbers deadline (ISO date-time).
  numbersDeadline: z
    .string()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), {
      message: "That deadline is not a valid date and time.",
    })
    .optional(),
}).refine((v) => !(v.venueId && v.customVenue), {
  // Phase 3 (M2): ZERO or ONE of venueId / customVenue — a
  // no-hall event sends neither. Both at once is still refused:
  // the server must not guess which hall the host meant.
  message: "Pick one venue — a saved hall, or describe your own, not both.",
});

export type CreateEventBody = z.infer<typeof createSchema>;

/** v2.23: Summit Hall (cinema rows) and Theatre Hall are retired —
 * no picker offers them, and no NEW event may be created on one.
 * The check is on the id itself, so it refuses on a fresh database
 * (where the row was never seeded) and on an old database that
 * still holds the row. Existing events and duplicates are
 * untouched — they go through the service layer, not this module. */
export function isRetiredVenueId(venueId: string | undefined | null): boolean {
  return !!venueId && RETIRED_VENUE_IDS.includes(venueId);
}

