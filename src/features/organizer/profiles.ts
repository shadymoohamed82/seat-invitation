/**
 * Organizer profiles (Phase 4, Direction 1+2, step O1 — migration 017).
 *
 * THE MODEL — one row per host account, never per event:
 * - A profile is the organizer's stable identity across all their
 *   events (display name + organization, EN + AR separately
 *   entered; logo; one brand accent colour; contact). It lives in
 *   `organizer_profiles`, keyed 1:1 on `host_accounts(id)`, and an
 *   event resolves it through `events.owner_account_id` — no column
 *   on events, no per-event copy. A profile change therefore
 *   applies live at read time to every claimed event without an
 *   override (decision D7); per-event overrides are a later step
 *   (O5) and are stored on the event, never by copying the profile.
 * - No row is created automatically: a missing row (or NULL in any
 *   field) means "no profile yet" and readers fall back to today's
 *   per-event values. Register + claim is the precondition for a
 *   profile (decision D4) — secret-link hosts have no account, so
 *   nothing resolves for their events.
 * - The demo is never owned (`owner_account_id` stays NULL), so
 *   `resolveOrganizerProfileForEvent` returns null for it by
 *   construction — and by an explicit guard, so a future code path
 *   that ever owned the demo could not leak an identity onto it.
 *
 * PRIVACY — the read paths strip like `publicEvent()` does:
 * - The profile row holds no email and no credential, but the
 *   OWNER read (`getOrganizerProfile`, GET /api/organizer/profile)
 *   is still account-only: a signed-in host reads exactly their own
 *   row, never another account's. The route never returns the
 *   account email — the profile response carries profile fields
 *   only.
 * - The GUEST-SAFE shape (`PublicOrganizerProfile`, via
 *   `resolveOrganizerProfileForEvent`) is what any future guest
 *   surface may show: names + accent + the logo bytes + a `hasLogo`
 *   boolean. It never carries the contact (guest display of
 *   contact is a later decision — O5), never the account id or
 *   email. The logo bytes ride here because decision (b) puts the
 *   organizer's public brand mark on the guest surfaces at
 *   host-line scale (O5 amendment) — a logo is a public mark the
 *   guest is meant to see, not a secret; the bytes are the
 *   O4-gated data URL (≥256 px short side, aspect ≤3:1,
 *   letterboxed, 400,000-char cap), never an arbitrary URL.
 * - The LIST shape (`organizerProfileSummary`) likewise excludes
 *   the logo bytes (the TemplateSummary precedent: the photo stays
 *   out of list views). O1 has no list endpoint; the shape exists
 *   so O2's home list uses it instead of the full row.
 *
 * BRAND COLOUR (decision D5): one accent colour only, taking
 * gold's place in the same spots, with a contrast check on black.
 * `colours_json` holds `{"accent": "#RRGGBB"}` or NULL ("use
 * event/venue theme"). The schema is strict — any other key is
 * refused. O1 stores the column; no guest surface applies the
 * accent yet (O5).
 *
 * LOGO (decision D8): DB data URL, the proven venue-photo pattern
 * (`src/lib/photo-storage.ts`). Capped at 400,000 characters (the
 * template snapshot photo cap precedent) and required to be a
 * `data:image/` URL. The client resizes before upload (O4); the
 * server enforces the same gates (type, 256 px short side, aspect
 * ≤ 3:1 — Step 4, the shared logo gates, via
 * upsertOrganizerProfile below), so a direct API call cannot store
 * a logo the editor would have refused. The cap is the backstop
 * for size, not the resizer. The zod schema below is a SHAPE check
 * only (cap + data-URL format): it must NOT decode bytes — a
 * schema-level dimension check would refuse any data URL whose
 * bytes are not a decodable image, including an at-cap payload
 * that is only ever a size probe. Byte decoding lives in the
 * upsert, the single server write path, so every writer is gated.
 *
 * LANGUAGE PURITY: names are host-typed data in two scripts, like
 * meal names (v2.28): the EN field must not contain Arabic script,
 * the AR field must not contain Latin letters, and an empty string
 * normalises to NULL ("not set") so the reader falls back to the
 * other script as typed — never auto-transliterated, never
 * machine-translated. Digits and punctuation are script-neutral
 * and pass in either field.
 *
 * AUDIT: profile changes are audited like claims are, but the
 * audit table is event-scoped (`event_id` nullable) and an
 * account-level action has no event — so these rows carry
 * `event_id` NULL. They do not appear in any event's audit view
 * (`listAudit` is event-scoped); they exist in the table for a
 * future account-level audit view. The detail carries no values
 * (no names, contact, logo or email) — just created/updated.
 *
 * UPSERT (no ON CONFLICT): UPDATE-then-INSERT, with a UNIQUE
 * retry for a lost race. Both spellings are valid on SQLite and
 * Postgres, but pg-mem's ON CONFLICT support is not something this
 * round wants to depend on, and the retry keeps the race safe on
 * both stores without a transaction (a failed INSERT would abort
 * a Postgres transaction, so the retry must live outside one).
 *
 * O4 (migration 018) adds the fields the profile editor needs:
 * contact split (contact_whatsapp / contact_email — the O1 `contact`
 * column stays for profiles saved before the split), the
 * show_on_invitations switch, and the event defaults
 * (default_venue_id, default_meal_options_json +
 * default_meal_options_ar_json, default_door_mode,
 * default_language). Step 2 (integration round) wires the hall,
 * meals and door-mode defaults into event creation
 * (src/app/events/new/page.tsx → NewEventForm → useNewEventForm
 * for the pre-fill, POST /api/events for the server fallback);
 * language stays parked (D1 — no per-event language exists). The
 * brand accent gains its contrast gate here too (decision D5 as
 * revised: the accent must read on black, 4.5:1) — a stored accent
 * that fails the gate reads as NULL, the same fail-soft rule as
 * corrupt JSON.
 */
import { getDb, nowIso, row } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { getEventOwnerAccountId } from "@/lib/host-accounts";
import { isDemoEvent } from "@/lib/host-auth";
import { getVenue } from "@/lib/venues";
import { RETIRED_VENUE_IDS } from "@/lib/shared/retired-venues";
import { ORGANIZER_LOGO_MAX_CHARS } from "@/lib/shared/organizer-logo";
import {
  LOGO_SERVER_MESSAGES,
  validateLogoDataUrl,
} from "@/lib/shared/organizer-logo-server";
import {
  organizerColoursSchema,
  type OrganizerColours,
  type OrganizerProfileInput,
} from "@/lib/shared/organizer-profile-schema";

export { ORGANIZER_LOGO_MAX_CHARS };

// Step 1 (1g): the profile shapes live in shared
// (organizer-profile.ts) — the client-safe draft module needs
// them as types, and shared code cannot import the feature.
import type {
  OrganizerProfile,
  PublicOrganizerProfile,
} from "@/lib/shared/organizer-profile";
export type { OrganizerProfile, PublicOrganizerProfile };

export function publicOrganizerProfile(p: OrganizerProfile): PublicOrganizerProfile {
  return {
    displayName: p.displayName,
    displayNameAr: p.displayNameAr,
    organizationName: p.organizationName,
    organizationNameAr: p.organizationNameAr,
    colours: p.colours,
    logo: p.logo,
    hasLogo: p.logo !== null,
    showOnInvitations: p.showOnInvitations,
  };
}

/**
 * The list view: everything a picker needs, without the logo bytes
 * (the TemplateSummary precedent). No list endpoint reads the logo
 * in O1; O2's home list uses this shape.
 */
export function organizerProfileSummary(
  p: OrganizerProfile,
): Omit<OrganizerProfile, "logo"> & { hasLogo: boolean } {
  const { logo, ...rest } = p;
  return { ...rest, hasLogo: logo !== null };
}

/**
 * Parse stored colours. Fail-SOFT to NULL: the write path validates
 * strictly, so a stored value can only be corrupt by direct DB
 * tampering — and a corrupt cosmetic accent must never break the
 * profile read (unlike a template snapshot, where a corrupt hall
 * must fail loudly because an event would be built from it).
 */
function parseColours(raw: string | null | undefined): OrganizerColours | null {
  if (!raw) return null;
  try {
    const parsed = organizerColoursSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Parse a stored meal-options JSON array. Fail-SOFT to NULL ("no
 * default" — the colours_json precedent): the write path validates
 * strictly, so a stored value can only be corrupt by direct DB
 * tampering, and a corrupt default must never break the profile
 * read. The Step 2 (D2) sentinel: a stored "[]" parses to [] — an
 * explicit "no meals" default — while a NULL column parses to NULL
 * ("no default"). The two were indistinguishable before Step 2
 * (both read as []), which is exactly the ambiguity the sentinel
 * removes.
 */
function parseMealOptions(raw: string | null | undefined): string[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((v): v is string => typeof v === "string");
  } catch {
    return null;
  }
}

function mapProfile(r: Record<string, unknown>): OrganizerProfile {
  const mealOptions = parseMealOptions(r.default_meal_options_json as string | null);
  const mealOptionsArRaw =
    parseMealOptions(r.default_meal_options_ar_json as string | null) ?? [];
  return {
    accountId: r.account_id as string,
    displayName: (r.display_name as string | null) ?? null,
    displayNameAr: (r.display_name_ar as string | null) ?? null,
    organizationName: (r.organization_name as string | null) ?? null,
    organizationNameAr: (r.organization_name_ar as string | null) ?? null,
    logo: (r.logo as string | null) ?? null,
    colours: parseColours(r.colours_json as string | null),
    contact: (r.contact as string | null) ?? null,
    contactWhatsapp: (r.contact_whatsapp as string | null) ?? null,
    contactEmail: (r.contact_email as string | null) ?? null,
    showOnInvitations: (r.show_on_invitations as number | null) !== 0,
    defaultVenueId: (r.default_venue_id as string | null) ?? null,
    defaultMealOptions: mealOptions,
    // The AR array rides alongside the EN one, same order (the
    // events.meal_options_ar precedent): pad short, trim long.
    // NULL rides with NULL — a missing AR list is "no default",
    // never an explicit empty.
    defaultMealOptionsAr:
      mealOptions === null
        ? null
        : mealOptions.map((_, i) => mealOptionsArRaw[i] ?? ""),
    defaultDoorMode: (r.default_door_mode as "qr" | "name-list" | null) ?? null,
    defaultLanguage: (r.default_language as "en" | "ar" | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

/** The signed-in host's own profile, or null when no row exists yet. */
export async function getOrganizerProfile(
  accountId: string,
): Promise<OrganizerProfile | null> {
  const found = row<Record<string, unknown>>(
    await (await getDb())
      .prepare(`SELECT * FROM organizer_profiles WHERE account_id = ?`)
      .get(accountId),
  );
  return found ? mapProfile(found) : null;
}

/**
 * The write-ready fields of a profile PUT, after normalisation
 * (step 1, 1c — the brand-defaults half of the upsert split).
 * Every value here is storable as-is: the meal arrays are already
 * their JSON texts (or NULL), so the writers below take no
 * decisions — they only write.
 */
interface NormalisedProfileFields {
  displayName: string | null;
  displayNameAr: string | null;
  organizationName: string | null;
  organizationNameAr: string | null;
  logo: string | null;
  coloursJson: string | null;
  contact: string | null;
  contactWhatsapp: string | null;
  contactEmail: string | null;
  showOnInvitations: boolean;
  defaultVenueId: string | null;
  defaultMealOptionsJson: string | null;
  defaultMealOptionsArJson: string | null;
  defaultDoorMode: "qr" | "name-list" | null;
  defaultLanguage: "en" | "ar" | null;
}

/**
 * Normalise a PUT body into the write-ready fields. Pure: no I/O,
 * no throws (the route already validated the body against the
 * schema). The Step 2 (D2) sentinel lives here: NULL input
 * (omitted) = "no default" and stores as NULL; an explicit [] =
 * "no meals, on purpose" and stores as the JSON text "[]" — the
 * old `length > 0 ? JSON : null` collapsed the two into NULL. The
 * AR array rides alongside the EN one, same order (the
 * events.meal_options_ar precedent): pad short, trim long; NULL
 * rides with NULL.
 */
function normaliseProfileInput(
  input: OrganizerProfileInput,
): NormalisedProfileFields {
  const defaultMealOptions = input.defaultMealOptions ?? null;
  const defaultMealOptionsAr =
    defaultMealOptions === null
      ? null
      : defaultMealOptions.map(
          (_, i) => input.defaultMealOptionsAr?.[i] ?? "",
        );
  return {
    displayName: input.displayName ?? null,
    displayNameAr: input.displayNameAr ?? null,
    organizationName: input.organizationName ?? null,
    organizationNameAr: input.organizationNameAr ?? null,
    logo: input.logo ?? null,
    coloursJson: input.colours ? JSON.stringify(input.colours) : null,
    contact: input.contact ?? null,
    contactWhatsapp: input.contactWhatsapp ?? null,
    contactEmail: input.contactEmail ?? null,
    showOnInvitations: input.showOnInvitations ?? true,
    defaultVenueId: input.defaultVenueId ?? null,
    defaultMealOptionsJson:
      defaultMealOptions === null ? null : JSON.stringify(defaultMealOptions),
    defaultMealOptionsArJson:
      defaultMealOptionsAr === null ? null : JSON.stringify(defaultMealOptionsAr),
    defaultDoorMode: input.defaultDoorMode ?? null,
    defaultLanguage: input.defaultLanguage ?? null,
  };
}

/**
 * The byte-level logo gates (step 1, 1c — the validation half of
 * the upsert split). Lives HERE, in the single server write path —
 * not in the zod schema (see logoField in the shared schema): a
 * 1x1 logo is too small, garbage bytes are unreadable. The message
 * is on the api.ts allowlist, so the PUT route answers 400
 * VALIDATION_FAILED with the dict sentence, not 500.
 */
function validateLogoForWrite(logo: string | null): void {
  if (!logo) return;
  const logoError = validateLogoDataUrl(logo);
  if (logoError) throw new Error(LOGO_SERVER_MESSAGES[logoError]);
}

/**
 * A default hall must be a real hall (step 1, 1c — the validation
 * half). The check needs the database, so it lives here, not in
 * the zod schema — and the message is on the api.ts allowlist so
 * the route answers 400 VALIDATION_FAILED, not 500. A stored
 * default that later stops existing (a hall retired after the
 * profile was saved) is NOT refused here — the reader treats an
 * unknown default as "no default" instead (the creation flow's
 * wiring resolves the id the same way getVenue does).
 *
 * Tenant isolation: the default must also be a BUILT-IN hall —
 * the picker offers listBuiltInVenues() only ("a custom hall is
 * reachable only via Duplicate, and a default the creation flow
 * cannot render would be a lie"), and getVenue alone returns any
 * row, including another organizer's custom hall; venues carry
 * no owner to prove a custom id "mine". A custom or retired id
 * is refused with the same message as an unknown id, so the
 * response is no existence oracle. The gate is on choosing a
 * NEW default: re-saving the account's already-stored default
 * unchanged (a hall retired after it was saved, or a pre-gate
 * custom id) still passes, so an unrelated profile edit is
 * never bricked by a legacy value — the reader already treats
 * an unrenderable default as "no default".
 */
async function validateDefaultVenue(
  accountId: string,
  defaultVenueId: string | null,
): Promise<void> {
  if (!defaultVenueId) return;
  const venue = await getVenue(defaultVenueId);
  if (!venue || venue.isCustom || RETIRED_VENUE_IDS.includes(defaultVenueId)) {
    const stored = await getOrganizerProfile(accountId);
    if (stored?.defaultVenueId === defaultVenueId) return;
    throw new Error("That default hall could not be found — pick it from the list.");
  }
}

/** UPDATE the profile row; returns the number of rows changed. */
async function updateProfileRow(
  db: Awaited<ReturnType<typeof getDb>>,
  accountId: string,
  f: NormalisedProfileFields,
  now: string,
): Promise<number> {
  return (
    await db
      .prepare(
        `UPDATE organizer_profiles SET display_name = ?, display_name_ar = ?, organization_name = ?, organization_name_ar = ?, logo = ?, colours_json = ?, contact = ?, contact_whatsapp = ?, contact_email = ?, show_on_invitations = ?, default_venue_id = ?, default_meal_options_json = ?, default_meal_options_ar_json = ?, default_door_mode = ?, default_language = ?, updated_at = ? WHERE account_id = ?`,
      )
      .run(
        f.displayName,
        f.displayNameAr,
        f.organizationName,
        f.organizationNameAr,
        f.logo,
        f.coloursJson,
        f.contact,
        f.contactWhatsapp,
        f.contactEmail,
        f.showOnInvitations ? 1 : 0,
        f.defaultVenueId,
        f.defaultMealOptionsJson,
        f.defaultMealOptionsArJson,
        f.defaultDoorMode,
        f.defaultLanguage,
        now,
        accountId,
      )
  ).changes;
}

/** INSERT the profile row (a fresh account). */
async function insertProfileRow(
  db: Awaited<ReturnType<typeof getDb>>,
  accountId: string,
  f: NormalisedProfileFields,
  now: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO organizer_profiles (account_id, display_name, display_name_ar, organization_name, organization_name_ar, logo, colours_json, contact, contact_whatsapp, contact_email, show_on_invitations, default_venue_id, default_meal_options_json, default_meal_options_ar_json, default_door_mode, default_language, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      accountId,
      f.displayName,
      f.displayNameAr,
      f.organizationName,
      f.organizationNameAr,
      f.logo,
      f.coloursJson,
      f.contact,
      f.contactWhatsapp,
      f.contactEmail,
      f.showOnInvitations ? 1 : 0,
      f.defaultVenueId,
      f.defaultMealOptionsJson,
      f.defaultMealOptionsArJson,
      f.defaultDoorMode,
      f.defaultLanguage,
      now,
      now,
    );
}

/**
 * Create or replace an account's profile (a PUT replaces the whole
 * profile — every field the client omits reads as NULL). Audited
 * with event_id NULL (see the file header: account-level action,
 * no event). Returns whether the row was created or updated.
 *
 * UPSERT (no ON CONFLICT): UPDATE-then-INSERT, with a UNIQUE
 * retry for a lost race. Both spellings are valid on SQLite and
 * Postgres, but pg-mem's ON CONFLICT support is not something this
 * round wants to depend on, and the retry keeps the race safe on
 * both stores without a transaction (a failed INSERT would abort
 * a Postgres transaction, so the retry must live outside one).
 */
export async function upsertOrganizerProfile(
  accountId: string,
  input: OrganizerProfileInput,
): Promise<{ profile: OrganizerProfile; created: boolean }> {
  const db = await getDb();
  const now = nowIso();
  const fields = normaliseProfileInput(input);
  // Validation order is observable: a bad logo is refused before
  // the venue is even looked up (the split preserves it).
  validateLogoForWrite(fields.logo);
  await validateDefaultVenue(accountId, fields.defaultVenueId);

  if ((await updateProfileRow(db, accountId, fields, now)) > 0) {
    await recordAudit(null, "organizer_profile_changed", "host", "Organizer profile updated");
    const profile = await getOrganizerProfile(accountId);
    if (!profile) throw new Error("Organizer profile could not be read after update");
    return { profile, created: false };
  }
  try {
    await insertProfileRow(db, accountId, fields, now);
  } catch (err) {
    // Lost race: another writer created the row between our UPDATE
    // and INSERT — the UNIQUE (PK) backstop fired, so update the
    // row they created instead of failing the host's save.
    if (/UNIQUE|duplicate key/i.test(err instanceof Error ? err.message : "")) {
      await updateProfileRow(db, accountId, fields, now);
      await recordAudit(null, "organizer_profile_changed", "host", "Organizer profile updated");
      const profile = await getOrganizerProfile(accountId);
      if (!profile) throw new Error("Organizer profile could not be read after update");
      return { profile, created: false };
    }
    throw err;
  }
  await recordAudit(null, "organizer_profile_changed", "host", "Organizer profile created");
  const profile = await getOrganizerProfile(accountId);
  if (!profile) throw new Error("Organizer profile could not be read after creation");
  return { profile, created: true };
}

/**
 * The profile that applies to one event, guest-safe — or null.
 * Resolves ONLY for claimed events: unclaimed (secret-link) events
 * have no owner and no profile, the demo never shows an organizer
 * identity, and a claimed event whose owner never filled a profile
 * in resolves to null (fall back to today's per-event values).
 */
export async function resolveOrganizerProfileForEvent(
  eventId: string,
): Promise<PublicOrganizerProfile | null> {
  if (isDemoEvent(eventId)) return null;
  const ownerId = await getEventOwnerAccountId(eventId);
  if (!ownerId) return null;
  const profile = await getOrganizerProfile(ownerId);
  if (!profile) return null;
  return publicOrganizerProfile(profile);
}

// Step 2 (D2): the profile editor's meals load/save mapping
// (profileMealsDraft / profileMealsSave) lives in
// profile-draft.ts (this feature), NOT here — the editor is a client
// component, and importing this server module (db → pg) into the
// client bundle breaks the production build. The storage sentinel
// itself (upsert + mapProfile + the nullable types above) stays
// here.
