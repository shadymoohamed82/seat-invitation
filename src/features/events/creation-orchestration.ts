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
 *   — the management link is the real access — so this runs after the
 *   transaction commits, never inside it.
 *
 * The retired-venue guard is NOT in here: the two routes check it
 * before anything is created (`isRetiredVenueId`, shared/
 * event-create-schema.ts) and answer 400 with the plain reason.
 * The core trusts its callers — its only callers are those two
 * routes.
 *
 * Feature boundaries row 5, slice 5F (D-5-7): the orchestration
 * half of src/lib/event-create.ts moves into the events feature
 * behind the public index, with creation (Group A) last; the
 * schema half is shared/event-create-schema.ts. Sibling wiring:
 * createEventWithHostSecret / getEvent / updateEventSettings are
 * direct sibling imports (check6 internal-module concept);
 * createCustomVenue comes through the retained @/lib/venues shim
 * and getOrganizerProfile through the retained
 * @/lib/organizer-profiles shim (R3).
 * Server-only (1d lesson).
 */
import { getDb, nowIso, withTransaction, type DbAdapter } from "@/lib/db";
import { emptyWeddingFilm } from "@/lib/shared/wedding-film";
import { createEventWithHostSecret } from "./creation";
import { getEvent } from "./event-read";
import { updateEventSettings } from "./settings";
import type { Event } from "@/lib/types";
import { recordAudit } from "@/lib/audit";
import { createCustomVenue } from "@/lib/venues";
import { DANCE_FLOOR_FEATURE, ENTRANCE_FEATURE, STAGE_FEATURE } from "@/lib/shared/hall-geometry";
import { tableOverlapsDanceFloor } from "@/lib/shared/layout-generation";
import { getOrganizerProfile } from "@/lib/organizer-profiles";
import { claimEvent, getEventOwnerAccountId } from "@/lib/host-accounts";
import { accountAuthorityEnabled } from "@/lib/shared/account-authority-mode";
import { emitEventCreated } from "@/lib/automation/agent-events-domain";
import { ensureDefaultReminderRules } from "@/lib/automation/reminder-defaults";
import type { CreateEventBody } from "@/lib/shared/event-create-schema";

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
// Shared rows are safe: updateVenueLayout (src/features/seating/seating-engine.ts) is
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

/** Account authority (default-on) creation with no account: the
 *  route answers 403 ACCOUNT_REQUIRED before reaching here; this
 *  is the core refusing to mint a secret event for any future
 *  caller that forgets the gate. */
export class AccountRequiredForCreationError extends Error {
  readonly code = "ACCOUNT_REQUIRED";
  constructor() {
    super("Sign in to create your event — your account holds all your events.");
    this.name = "AccountRequiredForCreationError";
  }
}

export interface CreatedEventCore {
  event: Event;
  hostSecret: string | null;
  recoveryCode: string | null;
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
  if (accountAuthorityEnabled() && !saveAccount) {
    throw new AccountRequiredForCreationError();
  }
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
  const creationInput = {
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
      hallSections: input.hallSections ?? null,
  };
  // Slice 6: signed-in creation under account authority issues
  // no secret at all; anonymous/flag-off creation is unchanged.
  const created = accountAuthorityEnabled() && saveAccount
    ? await createEventWithHostSecret(creationInput, { tx, issueHostSecret: false })
    : await createEventWithHostSecret(creationInput, { tx });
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
  // Design at creation (market gaps): the catalogue design chosen
  // in the creation flow persists on the event's film record with
  // the film ENABLED and only the design set — a stored design
  // behind a disabled film would be invisible to guests and the
  // picker would lie. No music/photos/story are forced; the host
  // changes or turns it off anytime in Settings. Server-side
  // pairing: only an occasion type may carry a design — a design
  // sent for a dinner/conference is ignored. The row is written
  // here, inside the creation transaction, because features never
  // import each other (the wedding-film store is another feature);
  // the upsert mirrors that store exactly, and validateWeddingFilm
  // reads this shape back (emptyWeddingFilm is its own default).
  // Coherence36: wedding catalogue id persists for weddings
  // only — a non-wedding event's look is its occasion world
  // until a pattern is confirmed, never a wedding designId.
  if (input.designId && input.eventType === "wedding") {
    const db = await getDb();
    const film = { ...emptyWeddingFilm(), enabled: true, designId: input.designId };
    await db
      .prepare(
        `INSERT INTO event_wedding_film (event_id, film_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(event_id) DO UPDATE SET film_json = excluded.film_json, updated_at = excluded.updated_at`,
      )
      .run(created.event.id, JSON.stringify(film), nowIso());
  }
  // The caller must carry the patched settings, not the pre-patch
  // read from inside the transaction (same re-read the template
  // apply path does). Only when a patch was sent.
  let event = created.event;
  if (input.autoApproveClean !== undefined || input.approvalExpectation !== undefined) {
    event = (await getEvent(event.id)) ?? event;
  }
  // Proactive reminder defaults (Shady 2026-12-18): the system
  // watches from the first occasion, so seed the visible, pausable
  // defaults for the creating account inside this transaction.
  // Anonymous creation has no tenant and seeds nothing; a paused
  // default is never reseeded.
  if (saveAccount) await ensureDefaultReminderRules(saveAccount.id);
  // Automation emit (AGENT_AUTOMATION, rule-gated): inside
  // this creation transaction, tenant = the creating account
  // (the claim lands post-commit); anonymous emits nothing.
  await emitEventCreated(saveAccount?.id ?? null, event.id);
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
 *   transaction, AFTER it commits — it is OPTIONAL (the management link
 *   is the real access), and a failure here must NEVER strand the
 *   event. So a failed claim answers 201 WITH the event, the host
 *   secret, the recovery code and the management link, plus claimed:false
 *   and a warning that the event was not saved to the account (it
 *   is still theirs through the management link). The old code answered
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
    const claimWarning = accountAuthorityEnabled()
      ? "The event was created but could not be saved to your account — contact support before sharing it."
      : "The event was created but could not be saved to your account — it is still yours through the management link below.";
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
 * one, run the core, then finalise after it commits.
 *
 * `joinTransaction` (access slice 2): the caller already owns a
 * transaction (the draft-slot assertion holds the account row
 * lock inside it), so the core and the claim run inside that
 * transaction instead of opening a nested one. The claim landing
 * inside is what makes one-draft atomic: the next create waits
 * on the account lock and then sees this draft owned. Finalise
 * still never throws (best-effort audit + reconciled claim). */
export async function executeEventCreation(
  input: CreateEventBody,
  opts: { saveAccount: { id: string } | null; joinTransaction?: boolean },
): Promise<CreatedEventCore & { claimed: boolean; warning?: string }> {
  if (opts.joinTransaction) {
    const tx = await getDb();
    const created = await createEventInTransaction(input, {
      saveAccount: opts.saveAccount,
      tx,
    });
    const { claimed, warning } = await finalizeEventCreation(created.event, {
      saveAccount: opts.saveAccount,
      aiApproved: input.aiApproved,
    });
    return { ...created, claimed, warning };
  }
  const created = await withTransaction(async (tx) =>
    createEventInTransaction(input, { saveAccount: opts.saveAccount, tx }),
  );
  const { claimed, warning } = await finalizeEventCreation(created.event, {
    saveAccount: opts.saveAccount,
    aiApproved: input.aiApproved,
  });
  return { ...created, claimed, warning };
}
