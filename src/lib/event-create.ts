/**
 * Shared event creation (Direction 3, event creation, D-EC10).
 *
 * The ONE create path: the form route (`POST /api/events`) and the
 * AI confirm route (`POST /api/ai/create`) both call this module —
 * no second create path, no duplicate INSERT, no "AI create" SQL.
 * Moved verbatim from `src/app/api/events/route.ts` (head 4efcb24a)
 * except for the thin HTTP shell (rate limit, body parse, 201 body),
 * which stays in the route.
 *
 * Split in two on purpose:
 * - `createEventInTransaction` — the transactional core (custom
 *   venue dedupe + event + tables/seats + host secret + recovery
 *   code + settings patch). The caller owns the transaction and
 *   passes it in; the confirm route claims its idempotency key in
 *   the SAME transaction, so a failed create rolls the key claim
 *   back with it and a retry stays possible.
 * - `finalizeEventCreation` — post-commit only: the best-effort
 *   `ai_draft_created` audit + the OPTIONAL account claim (with the
 *   reconcile on throw). A failure here must NEVER strand the event
 *   — the host link is the real access — so this runs after the
 *   transaction commits, never inside it.
 *
 * The retired-venue guard is NOT in here: the two routes check it
 * before anything is created (`isRetiredVenueId`) and answer 400
 * with the plain reason. The core trusts its callers — its only
 * callers are those two routes.
 */
import { z } from "@/lib/zod";
import { getDb, withTransaction, type DbAdapter } from "./db";
import {
  createEventWithHostSecret,
  getEvent,
  updateEventSettings,
} from "./events";
import type { Event } from "./types";
import { recordAudit } from "./audit";
import { createCustomVenue } from "./venues";
import { DANCE_FLOOR_FEATURE, ENTRANCE_FEATURE, STAGE_FEATURE } from "@/lib/shared/hall-geometry";
import { tableOverlapsDanceFloor } from "./shared/layout-generation";
import { getOrganizerProfile } from "./organizer-profiles";
import { RETIRED_VENUE_IDS } from "./shared/retired-venues";
import { claimEvent, getEventOwnerAccountId } from "./host-accounts";
import {
  customQuestionsSchema,
  eventDateSchema,
  futureEventDateSchema,
  idSchema,
  inviteTextSchema,
  mealOptionEnSchema,
  mealOptionsArSchema,
  nameSchema,
} from "./sanitize";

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

// Step 9 (item 7) — custom-hall re-apply de-duplication. The client
// fill files a custom venue on every template apply (Step 6 deleted
// the server apply route, and with it the only dedupe), so applying
// the same template twice stored two identical custom halls. A
// re-apply now REUSES the existing row when the snapshot matches
// exactly — name + layout + theme + photo + features. Anything
// genuinely different (another table moved, another name, another
// theme, another photo) still creates a new row: only a
// byte-identical snapshot reuses. The venue row is the hall's
// definition, not the event's — reusing it carries no bookings,
// holds, check-ins, statuses, tokens, codes or host secret (the
// never-carry rule: the new event is born empty, its own secret).
// Runs inside the creation transaction (getDb joins the ambient
// tx), so a concurrent double-apply serialises on the same
// connection instead of racing two inserts.
//
// Shared rows are safe: updateVenueLayout (src/lib/events.ts) is
// copy-on-write — a hall-map edit on a row shared by >1 event
// clones the row, repoints only the editing event, then mutates the
// clone; a sole-owner row is mutated in place as before. See
// tests/polish-step9-custom-venue-cow.test.ts.

/** JSON with object keys sorted, so key order never decides a match. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
    .join(",")}}`;
}

/**
 * The feature list createCustomVenue stores when the fill omits
 * features — mirrored here so a fill without features matches the
 * row it would have created (old snapshots carry no stored feature
 * list). Same derivation, same order: stage + entrance, plus the
 * dance floor unless a table covers it.
 */
function defaultCustomFeatures(layout: { x: number; y: number; kind: string; label: string }[]) {
  return [
    STAGE_FEATURE,
    ENTRANCE_FEATURE,
    ...(layout.some((t) => tableOverlapsDanceFloor(t)) ? [] : [DANCE_FLOOR_FEATURE]),
  ];
}

type CustomVenueInput = NonNullable<CreateEventBody["customVenue"]>;

async function findMatchingCustomVenue(
  input: CustomVenueInput,
): Promise<{ id: string } | null> {
  const db = await getDb();
  const rows = (await db
    .prepare(
      `SELECT id, name, layout_json, features_json, theme, photo FROM venues WHERE is_custom = 1`,
    )
    .all()) as Record<string, unknown>[];
  const wantLayout = canonicalJson(input.layout);
  const wantTheme = canonicalJson(input.theme);
  const wantPhoto = input.photo ?? "";
  const wantFeatures = canonicalJson(
    input.features ?? defaultCustomFeatures(input.layout),
  );
  for (const row of rows) {
    if (row.name !== input.name) continue;
    if (((row.photo as string | null) ?? "") !== wantPhoto) continue;
    if (canonicalJson(JSON.parse(String(row.theme))) !== wantTheme) continue;
    const storedLayout = JSON.parse(String(row.layout_json)) as unknown[];
    if (canonicalJson(storedLayout) !== wantLayout) continue;
    const storedFeatures = row.features_json
      ? (JSON.parse(String(row.features_json)) as unknown)
      : null;
    const haveFeatures = canonicalJson(
      storedFeatures ?? defaultCustomFeatures(storedLayout as { x: number; y: number; kind: string; label: string }[]),
    );
    if (haveFeatures !== wantFeatures) continue;
    return { id: String(row.id) };
  }
  return null;
}

export interface CreatedEventCore {
  event: Event;
  hostSecret: string;
  recoveryCode: string;
}

/**
 * The transactional core of event creation. The caller owns the
 * transaction and passes it in — `createEventWithHostSecret`
 * verifies the ambient tx is the one passed, so a tx passed from
 * outside its `withTransaction` callback refuses loudly instead of
 * silently splitting the atomicity.
 *
 * P1-8 (Wave 5): the custom venue, the event (+ tables + seats),
 * the host secret hash and the recovery hash are ONE transaction.
 * Any failure at any of those steps rolls ALL of them back: no
 * orphan venue (venue created, event failed), and no event whose
 * host setup is missing or whose raw secret was lost to a 500.
 *
 * Server fallback (Step 2, integration round, W6): a saveToAccount
 * create fills only the fields the body omitted from the
 * organizer's saved defaults (same precedence as the form
 * pre-fill: explicit body > defaults > built-ins). No-op for
 * anonymous creates (no saveAccount) and when the organizer saved
 * no defaults. Language is PARKED (D1): no language fallback.
 *
 * venueId is DELIBERATELY NOT filled here: in this API an omitted
 * venueId IS the no-hall signal (Phase 3, M2 — a no-hall event
 * sends neither venueId nor customVenue, and the form's own
 * no-hall create omits venueId). Filling it would silently re-add
 * the default hall to an explicit no-hall create.
 */
export async function createEventInTransaction(
  input: CreateEventBody,
  opts: { saveAccount: { id: string } | null; tx: DbAdapter },
): Promise<CreatedEventCore> {
  const { saveAccount, tx } = opts;
  // Step 2 (W6) server fallback — meals + door only (see above).
  let fallbackMealOptions: string[] | undefined;
  let fallbackMealOptionsAr: string[] | undefined;
  let fallbackDoorMode: "qr" | "name-list" | undefined;
  if (saveAccount) {
    const profile = await getOrganizerProfile(saveAccount.id);
    if (profile) {
      // D2 sentinel: NULL = no default (leave the field omitted);
      // [] = an explicit no-meals default — fill it, so an explicit
      // [] survives resolveEventCreation instead of becoming the
      // built-in two meals.
      if (profile.defaultMealOptions !== null) {
        fallbackMealOptions = profile.defaultMealOptions;
        fallbackMealOptionsAr = profile.defaultMealOptionsAr ?? [];
      }
      if (profile.defaultDoorMode) fallbackDoorMode = profile.defaultDoorMode;
    }
  }
  let venueId = input.venueId;
  if (input.customVenue) {
    // Step 9 (item 7): re-apply de-duplication — the same
    // snapshot layout reuses its venue row; a fresh row is filed
    // only when nothing matches.
    const existing = await findMatchingCustomVenue(input.customVenue);
    const venue =
      existing ??
      (await createCustomVenue({
        name: input.customVenue.name,
        layout: input.customVenue.layout,
        theme: input.customVenue.theme,
        photo: input.customVenue.photo ?? null,
        features: input.customVenue.features,
      }));
    venueId = venue.id;
  }
  // Phase 3 (M2): venueId is undefined here for a no-hall
  // event (neither a saved hall nor a custom one) — that is
  // the request, not an error. createEventWithHostSecret
  // stores it as NULL.
  const created = await createEventWithHostSecret(
    {
      name: input.name,
      date: input.date,
      venueId,
      // Step 6 (D5): a seating-off template fill rides through
      // here — the venue stays, the tables do not (see
      // resolveEventCreation). Absent = today's behaviour.
      seatingOff: input.seatingOff,
      eventType: input.eventType,
      linkMode: input.linkMode,
      // F-1 (full-team round, Phase 2): an explicit general link
      // is born OPEN. Before this, a host who picked a hall-type
      // venue (gala/cabaret/garden/banquet) and "One general
      // link" got link_mode=general with general_open=0 — the
      // hall-type default (closed) won because the client never
      // sends generalOpen, so every guest opening the spreading
      // link saw "This invitation link is closed" and the host
      // was never warned. An explicit generalOpen still wins
      // (a host who deliberately creates a closed link keeps
      // it); only an UNSTATED generalOpen is filled in, and only
      // for a general link — a private link keeps the hall-type
      // default exactly as before.
      generalOpen:
        input.linkMode === "general" && input.generalOpen === undefined
          ? true
          : input.generalOpen,
      seatCap: input.seatCap,
      pickMode: input.pickMode,
      // Step 2 (W6): the server fallback fills only omitted
      // fields (see above) — an explicit [] for meals is an
      // explicit no-meals choice and is never overwritten, and
      // the profile AR list rides only with a filled EN list
      // (a body-sent EN list keeps the server's own AR repair).
      doorMode: input.doorMode ?? fallbackDoorMode,
      mealOptions: input.mealOptions ?? fallbackMealOptions,
      mealOptionsAr:
        input.mealOptionsAr ??
        (input.mealOptions === undefined ? fallbackMealOptionsAr : undefined),
      inviteText: input.inviteText,
      customQuestions: input.customQuestions,
      themeOverride: input.themeOverride,
      numbersDeadline: input.numbersDeadline ?? null,
    },
    { tx },
  );
  // Template-carried settings (full-team round, Phase 2): the
  // template apply path (templates.ts) lands autoApproveClean +
  // approvalExpectation with updateEventSettings AFTER creation,
  // because they are settings, not creation fields. The create
  // route does the same — but INSIDE this creation transaction
  // (updateEventSettings joins it through getDb(), so a failed
  // patch rolls the whole creation back instead of needing the
  // template path's delete-the-event fallback). Only the fields
  // actually sent are patched; absent = creation defaults.
  if (input.autoApproveClean !== undefined || input.approvalExpectation !== undefined) {
    await updateEventSettings(
      created.event.id,
      {
        ...(input.autoApproveClean !== undefined
          ? { autoApproveClean: input.autoApproveClean }
          : {}),
        ...(input.approvalExpectation !== undefined
          ? { approvalExpectation: input.approvalExpectation }
          : {}),
      },
      "host",
    );
  }
  // The caller must carry the patched settings, not the pre-patch
  // read from inside the transaction (same re-read the template
  // apply path does). Only when a patch was sent.
  let event = created.event;
  if (input.autoApproveClean !== undefined || input.approvalExpectation !== undefined) {
    event = (await getEvent(event.id)) ?? event;
  }
  return { event, hostSecret: created.hostSecret, recoveryCode: created.recoveryCode };
}

/**
 * Post-commit finalisation. Runs AFTER the creation transaction
 * commits — never inside it.
 *
 * - Direction 3, stage 1: an approved AI draft is the auditable
 *   act. Best-effort — an audit failure must never strand a
 *   creation.
 * - v2.11: the account claim is deliberately OUTSIDE the creation
 *   transaction, AFTER it commits — it is OPTIONAL (the host link
 *   is the real access), and a failure here must NEVER strand the
 *   event. So a failed claim answers 201 WITH the event, the host
 *   secret, the recovery code and the host link, plus claimed:false
 *   and a warning that the event was not saved to the account (it
 *   is still theirs through the host link). The old code answered
 *   500 without the secret — the event existed with a secret
 *   nobody held.
 */
export async function finalizeEventCreation(
  event: Event,
  opts: { saveAccount: { id: string } | null; aiApproved?: boolean },
): Promise<{ claimed: boolean; warning?: string }> {
  const { saveAccount } = opts;
  if (opts.aiApproved) {
    try {
      await recordAudit(event.id, "ai_draft_created", "host", "write-v1");
    } catch {
      // Best-effort only.
    }
  }
  let claimed = false;
  let warning: string | undefined;
  if (saveAccount) {
    const claimWarning =
      "The event was created but could not be saved to your account — it is still yours through the host link below.";
    try {
      const result = await claimEvent(event.id, saveAccount.id);
      claimed = result.outcome === "claimed" || result.outcome === "already_mine";
      if (!claimed) warning = claimWarning;
    } catch {
      // The claim THREW (e.g. its audit write failed) — its
      // conditional UPDATE may already have landed, so reconcile
      // instead of guessing: if this account now owns the event,
      // it IS saved; only otherwise warn.
      try {
        claimed = (await getEventOwnerAccountId(event.id)) === saveAccount.id;
      } catch {
        claimed = false;
      }
      if (!claimed) warning = claimWarning;
    }
  }
  return { claimed, warning };
}

/** Convenience wrapper for callers that own no transaction: open
 * one, run the core, then finalise after it commits. */
export async function executeEventCreation(
  input: CreateEventBody,
  opts: { saveAccount: { id: string } | null },
): Promise<CreatedEventCore & { claimed: boolean; warning?: string }> {
  const created = await withTransaction(async (tx) =>
    createEventInTransaction(input, { saveAccount: opts.saveAccount, tx }),
  );
  const { claimed, warning } = await finalizeEventCreation(created.event, {
    saveAccount: opts.saveAccount,
    aiApproved: input.aiApproved,
  });
  return { ...created, claimed, warning };
}
