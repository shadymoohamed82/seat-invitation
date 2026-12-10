import { NextRequest } from "next/server";
import { z } from "zod";
import { getDb, withTransaction } from "@/lib/db";
import { createEventWithHostSecret, getEvent, listVisibleEvents, publicEvent, updateEventSettings } from "@/lib/events";
import { recordAudit } from "@/lib/audit";
import { createCustomVenue } from "@/lib/venues";
import {
  DANCE_FLOOR_FEATURE,
  ENTRANCE_FEATURE,
  STAGE_FEATURE,
} from "@/lib/layout";
import { tableOverlapsDanceFloor } from "@/lib/custom-venue";
import { getOrganizerProfile } from "@/lib/organizer-profiles";
import { RETIRED_VENUE_IDS } from "@/lib/retired-venues";
import { hostLink } from "@/lib/host-auth";
import { claimEvent, getEventOwnerAccountId } from "@/lib/host-accounts";
import { requireAccount, resolveAccountSession } from "@/lib/auth-middleware";
import { customQuestionsSchema, eventDateSchema, futureEventDateSchema, idSchema, inviteTextSchema, mealOptionEnSchema, mealOptionsArSchema, nameSchema } from "@/lib/sanitize";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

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

const createSchema = z.object({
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

type CustomVenueInput = NonNullable<z.infer<typeof createSchema>["customVenue"]>;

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

export async function GET(req: NextRequest) {
  const limited = await checkRateLimit(req, "read", "events");
  if (limited) return limited;
  try {
    // P0-1 (Wave 5): the list is SCOPED, never all events. The rule
    // lives in listVisibleEvents (events.ts): anonymous sees the
    // demo only; a signed-in account sees the demo + its own events.
    // resolveAccountSession — not requireAccount — is the right
    // resolver here: requireAccount answers 401 with no session,
    // but an anonymous caller must still get the demo (200), not an
    // error. A dead session token resolves to null, i.e. anonymous.
    // A host secret (?host=) is deliberately NOT read here: a
    // secret link opens its own event through its own route and
    // must never expand this list.
    const session = await resolveAccountSession(req);
    return json({ events: await listVisibleEvents(session?.account.id ?? null) });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest) {
  const limited = await checkRateLimit(req, "import", "events");
  if (limited) return limited;
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;
  // v2.23: the Summit Hall (cinema rows) and the Theatre Hall were
  // retired from the options — no picker offers them, and no NEW
  // event may be created on one. The check is on the id itself, so
  // it refuses on a fresh database (where the row was never seeded
  // and the lookup below would otherwise answer 404) and on an old
  // database that still holds the row (where it would otherwise
  // answer 201). Existing events and duplicates are untouched —
  // they go through the service layer, not this route.
  if (body.data.venueId && RETIRED_VENUE_IDS.includes(body.data.venueId)) {
    return errorResponse(
      "That hall is no longer offered — pick one of the current halls.",
      400,
      "VALIDATION_FAILED",
    );
  }
  // Saving to an account needs the account first (and the CSRF
  // token, since it is a cookie-auth mutation) — checked BEFORE
  // creating anything, so a failed save never leaves an orphan event.
  let saveAccount: { id: string } | null = null;
  if (body.data.saveToAccount) {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    saveAccount = auth.account;
  }
  // Step 2 (integration round, W6) — server fallback for direct
  // API callers: a saveToAccount create fills only the fields the
  // body omitted from the organizer's saved defaults (same
  // precedence as the form pre-fill: explicit body > defaults >
  // built-ins). No-op for anonymous creates (no saveAccount) and
  // when the organizer saved no defaults. The form always sends
  // mealOptions and doorMode explicitly, so this fallback is
  // unreachable from the form for those fields — it protects
  // direct API callers only; the client pre-fill is the mechanism
  // that delivers the pre-fill. Language is PARKED (D1): no
  // language fallback exists.
  //
  // venueId is DELIBERATELY NOT filled here, although the step
  // brief lists it: in this API an omitted venueId IS the no-hall
  // signal (Phase 3, M2 — a no-hall event sends neither venueId
  // nor customVenue, and the form's own no-hall create omits
  // venueId). Filling it would silently re-add the default hall
  // to an explicit no-hall create — including a form create with
  // save-to-account — and there is no body field that
  // distinguishes "use my default hall" from "no hall". The
  // client pre-fill already delivers the venue default to every
  // form user; a direct API caller who wants the default hall
  // passes its id explicitly (readable via GET
  // /api/organizer/profile). A future explicit noHall body field
  // would be needed before a server venue fallback is safe.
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
  // Phase 3 (M2): a no-hall event sends NEITHER venueId NOR
  // customVenue — the zod refine above is the only venue guard
  // now (it refuses BOTH at once). There is no "pick a venue"
  // throw any more: resolveEventCreation branches on a null venue
  // and creates the event with an empty layout.
  try {
    // P1-8 (Wave 5): the custom venue, the event (+ tables + seats),
    // the host secret hash and the recovery hash are ONE transaction.
    // Any failure at any of those steps rolls ALL of them back: no
    // orphan venue (venue created, event failed), and no event whose
    // host setup is missing or whose raw secret was lost to a 500.
    // createCustomVenue joins the ambient transaction through
    // getDb(), and createEventWithHostSecret takes the tx through
    // (it verifies the tx is the active one — see events.ts).
    const createdEvent = await withTransaction(async (tx) => {
      let venueId = body.data.venueId;
      if (body.data.customVenue) {
        // Step 9 (item 7): re-apply de-duplication — the same
        // snapshot layout reuses its venue row; a fresh row is
        // filed only when nothing matches.
        const existing = await findMatchingCustomVenue(body.data.customVenue);
        const venue =
          existing ??
          (await createCustomVenue({
            name: body.data.customVenue.name,
            layout: body.data.customVenue.layout,
            theme: body.data.customVenue.theme,
            photo: body.data.customVenue.photo ?? null,
            features: body.data.customVenue.features,
          }));
        venueId = venue.id;
      }
      // Phase 3 (M2): venueId is undefined here for a no-hall
      // event (neither a saved hall nor a custom one) — that is
      // the request, not an error. createEventWithHostSecret
      // stores it as NULL.
      const created = await createEventWithHostSecret(
        {
          name: body.data.name,
          date: body.data.date,
          venueId,
          // Step 6 (D5): a seating-off template fill rides through
          // here — the venue stays, the tables do not (see
          // resolveEventCreation). Absent = today's behaviour.
          seatingOff: body.data.seatingOff,
          eventType: body.data.eventType,
          linkMode: body.data.linkMode,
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
            body.data.linkMode === "general" && body.data.generalOpen === undefined
              ? true
              : body.data.generalOpen,
          seatCap: body.data.seatCap,
          pickMode: body.data.pickMode,
          // Step 2 (W6): the server fallback fills only omitted
          // fields (see above) — an explicit [] for meals is an
          // explicit no-meals choice and is never overwritten, and
          // the profile AR list rides only with a filled EN list
          // (a body-sent EN list keeps the server's own AR repair).
          doorMode: body.data.doorMode ?? fallbackDoorMode,
          mealOptions:
            body.data.mealOptions ?? fallbackMealOptions,
          mealOptionsAr:
            body.data.mealOptionsAr ??
            (body.data.mealOptions === undefined
              ? fallbackMealOptionsAr
              : undefined),
          inviteText: body.data.inviteText,
          customQuestions: body.data.customQuestions,
          themeOverride: body.data.themeOverride,
          numbersDeadline: body.data.numbersDeadline ?? null,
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
      if (body.data.autoApproveClean !== undefined || body.data.approvalExpectation !== undefined) {
        await updateEventSettings(
          created.event.id,
          {
            ...(body.data.autoApproveClean !== undefined
              ? { autoApproveClean: body.data.autoApproveClean }
              : {}),
            ...(body.data.approvalExpectation !== undefined
              ? { approvalExpectation: body.data.approvalExpectation }
              : {}),
          },
          "host",
        );
      }
      return created;
    });
    // The 201 body must carry the patched settings, not the
    // pre-patch read from inside the transaction (same re-read the
    // template apply path does). Only when a patch was sent.
    let event = createdEvent.event;
    if (body.data.autoApproveClean !== undefined || body.data.approvalExpectation !== undefined) {
      event = (await getEvent(event.id)) ?? event;
    }
    // Direction 3, stage 1: an approved AI draft is the auditable
    // act. Outside the creation transaction (after it commits) and
    // best-effort — an audit failure must never strand a creation.
    if (body.data.aiApproved) {
      try {
        await recordAudit(event.id, "ai_draft_created", "host", "write-v1");
      } catch {
        // Best-effort only.
      }
    }
    const { hostSecret, recoveryCode } = createdEvent;
    // v2.11: the account claim is deliberately OUTSIDE the creation
    // transaction, AFTER it commits — it is OPTIONAL (the host link
    // is the real access), and a failure here must NEVER strand the
    // event. So a failed claim answers 201 WITH the event, the host
    // secret, the recovery code and the host link, plus claimed:false
    // and a warning that the event was not saved to the account (it
    // is still theirs through the host link). The old code answered
    // 500 without the secret — the event existed with a secret
    // nobody held.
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
    // The host secret is returned ONCE, with the event. The host must
    // save the link now — only its hash is stored (see host-auth.ts).
    // v2.6 (P0-1): the recovery code rides with it, also shown once —
    // it is the host's way back in when the link is lost.
    return json(
      {
        event: publicEvent(event),
        hostSecret,
        recoveryCode,
        hostLink: hostLink(req.nextUrl.origin, event.id, hostSecret),
        claimed,
        ...(warning ? { warning } : {}),
      },
      201,
    );
  } catch (err) {
    return handleError(err);
  }
}
