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
 * ≤ 3:1 — Step 4, organizer-logo-server.ts, via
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
import { z } from "@/lib/zod";
import { getDb, nowIso, row } from "./db";
import { recordAudit } from "./audit";
import { getEventOwnerAccountId } from "./host-accounts";
import { isDemoEvent } from "./host-auth";
import { isDataPhoto } from "./photo-storage";
import { getVenue } from "./venues";
import {
  cleanText,
  hasArabicScript,
  hasLatinLetters,
  mealOptionEnSchema,
  mealOptionsArSchema,
} from "./sanitize";
import { accentPassesContrast } from "./organizer-identity";
import { ORGANIZER_LOGO_MAX_CHARS } from "./organizer-logo";
import {
  LOGO_SERVER_MESSAGES,
  validateLogoDataUrl,
} from "./organizer-logo-server";

export { ORGANIZER_LOGO_MAX_CHARS };

/** One accent colour only (decision D5) — strict, no other keys. */
export const organizerColoursSchema = z
  .object({
    accent: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, "The brand colour must be a hex colour like #C9A227"),
  })
  .strict()
  // O4: the D5 contrast gate (revised decision — one accent, taking
  // gold's place, with a contrast check on black). Gold #C9A227
  // scores ~8.7; a dark accent that would vanish on black is
  // refused at write time, and reads as NULL if ever stored.
  .refine((c) => accentPassesContrast(c.accent), {
    message: "That colour is too dark on black — pick a brighter accent",
  });

export type OrganizerColours = z.infer<typeof organizerColoursSchema>;

/**
 * A name field in one script. Empty normalises to NULL ("not set",
 * so the reader falls back to the other script as typed); over the
 * cap or in the wrong script is a 400 with a plain reason, never a
 * silent truncation (the sanitize.ts rule). Exported for O5: the
 * per-event name override validates its two script fields with
 * exactly this rule, so a custom event name can never be
 * wrong-script where the profile name cannot.
 */
export function profileNameField(script: "en" | "ar") {
  return z
    .string()
    .transform((v) => {
      const cleaned = cleanText(v);
      return cleaned === "" ? null : cleaned;
    })
    .nullable()
    .optional()
    .refine((v) => v === null || v === undefined || v.length <= 120, {
      message: "Name is too long — at most 120 characters",
    })
    .refine(
      (v) =>
        v === null ||
        v === undefined ||
        (script === "en" ? !hasArabicScript(v) : !hasLatinLetters(v)),
      {
        message:
          script === "en"
            ? "The English name must use English letters — Arabic text would show up in the English invitation."
            : "The Arabic name must use Arabic letters — English text would show up in the Arabic invitation.",
      },
    );
}

/** Contact (WhatsApp number and/or email) — free text, never format-guessed. */
const contactField = z
  .string()
  .transform((v) => {
    const cleaned = cleanText(v);
    return cleaned === "" ? null : cleaned;
  })
  .nullable()
  .optional()
  .refine((v) => v === null || v === undefined || v.length <= 120, {
    message: "Contact is too long — at most 120 characters",
  });

/** Logo: a data-URL image within the cap; "" clears it (normalises to NULL).
 * SHAPE ONLY (Step 4 fix): the cap and the data-URL format live
 * here; byte decoding (type, 256 px short side, aspect ≤ 3:1)
 * lives in upsertOrganizerProfile, not in the schema — the schema
 * cannot tell a decodable image from an at-cap size probe, and a
 * dimension check here would refuse the latter. Each upsert
 * refusal carries the editor's own dict sentence
 * (LOGO_SERVER_MESSAGES), so translateKnownMessage renders it
 * in-language. */
const logoField = z
  .string()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .superRefine((v, ctx) => {
    if (v === null || v === undefined) return;
    if (v.length > ORGANIZER_LOGO_MAX_CHARS) {
      ctx.addIssue({
        code: "custom",
        message: "Logo is too large — at most 400,000 characters",
      });
      return;
    }
    if (!isDataPhoto(v)) {
      ctx.addIssue({ code: "custom", message: "Logo must be an image data URL" });
    }
  });

/** The PUT body: every field optional + nullable (a PUT replaces the profile). */
export const organizerProfileInputSchema = z.object({
  displayName: profileNameField("en"),
  displayNameAr: profileNameField("ar"),
  organizationName: profileNameField("en"),
  organizationNameAr: profileNameField("ar"),
  logo: logoField,
  colours: organizerColoursSchema.nullable().optional(),
  contact: contactField,
  // O4 (migration 018): the contact split — WhatsApp and/or email,
  // each labelled, each free text like the O1 contact (never
  // format-guessed). The O1 `contact` stays accepted and stored.
  contactWhatsapp: contactField,
  contactEmail: contactField,
  // O4: the organizer-level "show on invitations" switch. Omitted
  // reads as shown (the column default) — a PUT that does not
  // mention it must not silently hide the organizer.
  showOnInvitations: z.boolean().optional(),
  // O4: event defaults — starting values for new events, not
  // branding. NULL / omitted = "no default". The venue must exist
  // (checked in upsertOrganizerProfile, not in the schema — the
  // check needs the database); the meal pair reuses the event
  // creation schemas (max 8, same script guards, parallel arrays).
  // Step 2 (D2 sentinel): an explicit [] is NOT "no default" — it
  // is a deliberate "no meals" default, stored as the JSON text
  // "[]" so it survives the round-trip while NULL stays NULL. The
  // schema already accepts null and [] distinctly; upsert +
  // mapProfile preserve the distinction (see below).
  defaultVenueId: z
    .string()
    .transform((v) => {
      const cleaned = cleanText(v);
      return cleaned === "" ? null : cleaned;
    })
    .nullable()
    .optional()
    .refine((v) => v === null || v === undefined || v.length <= 120, {
      message: "That default hall could not be found — pick it from the list.",
    }),
  // Step 4: the EN array carries the same explicit max message as
  // the AR schema (mealOptionsArSchema) — without it, zod answers
  // a 9-meal default with its own "Array must contain at most 8
  // element(s)", which no translateKnownMessage entry covers.
  defaultMealOptions: z.array(mealOptionEnSchema).max(8, "Too many meal options (max 8)").nullable().optional(),
  defaultMealOptionsAr: mealOptionsArSchema.nullable().optional(),
  defaultDoorMode: z.enum(["qr", "name-list"]).nullable().optional(),
  defaultLanguage: z.enum(["en", "ar"]).nullable().optional(),
});

export type OrganizerProfileInput = z.infer<typeof organizerProfileInputSchema>;

/** The stored profile — the OWNER read (account-only, logo included). */
export interface OrganizerProfile {
  accountId: string;
  displayName: string | null;
  displayNameAr: string | null;
  organizationName: string | null;
  organizationNameAr: string | null;
  /** Data URL. Owner-only: never leaves the server except to its own account. */
  logo: string | null;
  /** NULL = "use event/venue theme". */
  colours: OrganizerColours | null;
  contact: string | null;
  /** O4: WhatsApp number and/or email (the contact split). */
  contactWhatsapp: string | null;
  contactEmail: string | null;
  /** O4: the organizer-level "show on invitations" switch. */
  showOnInvitations: boolean;
  /** O4: event defaults — NULL = "no default", [] = an explicit
   * "no meals" default (Step 2, D2 sentinel: an empty list stores
   * as the JSON text "[]" so it reads back as [], while NULL
   * stays NULL — a host who never serves meals must not get the
   * built-in two meals on every new event). */
  defaultVenueId: string | null;
  defaultMealOptions: string[] | null;
  defaultMealOptionsAr: string[] | null;
  defaultDoorMode: "qr" | "name-list" | null;
  defaultLanguage: "en" | "ar" | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * What a guest surface may show: names + accent + the logo bytes +
 * whether a logo exists. No contact, no account id, no email —
 * the `publicEvent()` stripping precedent, applied to the profile.
 * The logo bytes ride here (decision (b), O5 amendment): the mark
 * renders small on the guest invitation and entry card, so the
 * bytes have to reach the guest. O4 adds the show switch: O5's
 * guest surfaces read it to decide whether the host line renders
 * at all. Defaults never leave the server — they are host-only.
 */
export interface PublicOrganizerProfile {
  displayName: string | null;
  displayNameAr: string | null;
  organizationName: string | null;
  organizationNameAr: string | null;
  colours: OrganizerColours | null;
  /**
   * The logo data URL (O4-gated), or null. The resolver only
   * exposes it to a guest surface when the effective mark IS the
   * logo (see resolveEffectiveIdentity) — this field existing
   * here does not by itself put a logo on any surface.
   */
  logo: string | null;
  hasLogo: boolean;
  showOnInvitations: boolean;
}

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
 * Create or replace an account's profile (a PUT replaces the whole
 * profile — every field the client omits reads as NULL). Audited
 * with event_id NULL (see the file header: account-level action,
 * no event). Returns whether the row was created or updated.
 */
export async function upsertOrganizerProfile(
  accountId: string,
  input: OrganizerProfileInput,
): Promise<{ profile: OrganizerProfile; created: boolean }> {
  const db = await getDb();
  const now = nowIso();
  const displayName = input.displayName ?? null;
  const displayNameAr = input.displayNameAr ?? null;
  const organizationName = input.organizationName ?? null;
  const organizationNameAr = input.organizationNameAr ?? null;
  const logo = input.logo ?? null;
  // Step 4 (fix): the byte-level logo gates live HERE, in the
  // single server write path — not in the zod schema (see
  // logoField). A direct API call and any lib caller are both
  // gated: a 1x1 logo is too small, garbage bytes are unreadable.
  // The message is on the api.ts allowlist, so the PUT route
  // answers 400 VALIDATION_FAILED with the dict sentence, not 500.
  if (logo) {
    const logoError = validateLogoDataUrl(logo);
    if (logoError) throw new Error(LOGO_SERVER_MESSAGES[logoError]);
  }
  const coloursJson = input.colours ? JSON.stringify(input.colours) : null;
  const contact = input.contact ?? null;
  const contactWhatsapp = input.contactWhatsapp ?? null;
  const contactEmail = input.contactEmail ?? null;
  const showOnInvitations = input.showOnInvitations ?? true;
  const defaultVenueId = input.defaultVenueId ?? null;
  // Step 2 (D2 sentinel): NULL input (omitted) = "no default" and
  // stores as NULL; an explicit [] = "no meals, on purpose" and
  // stores as the JSON text "[]" (see the store sites below — the
  // old `length > 0 ? JSON : null` collapsed the two into NULL).
  const defaultMealOptions = input.defaultMealOptions ?? null;
  // The AR array rides alongside the EN one, same order (the
  // events.meal_options_ar precedent): pad short, trim long.
  // NULL rides with NULL; an explicit [] rides with [].
  const defaultMealOptionsAr =
    defaultMealOptions === null
      ? null
      : defaultMealOptions.map(
          (_, i) => input.defaultMealOptionsAr?.[i] ?? "",
        );
  const defaultDoorMode = input.defaultDoorMode ?? null;
  const defaultLanguage = input.defaultLanguage ?? null;

  // O4: a default hall must be a real hall. The check lives here
  // (not in the zod schema — it needs the database) so every writer
  // is covered, and the message is on the api.ts allowlist so the
  // route answers 400 VALIDATION_FAILED, not 500. A stored default
  // that later stops existing (a hall retired after the profile was
  // saved) is NOT refused here — the reader treats an unknown
  // default as "no default" instead (the creation flow's wiring,
  // when it lands, resolves the id the same way getVenue does).
  if (defaultVenueId) {
    const venue = await getVenue(defaultVenueId);
    if (!venue) {
      throw new Error("That default hall could not be found — pick it from the list.");
    }
  }

  const update = async (): Promise<number> =>
    (
      await db
        .prepare(
          `UPDATE organizer_profiles SET display_name = ?, display_name_ar = ?, organization_name = ?, organization_name_ar = ?, logo = ?, colours_json = ?, contact = ?, contact_whatsapp = ?, contact_email = ?, show_on_invitations = ?, default_venue_id = ?, default_meal_options_json = ?, default_meal_options_ar_json = ?, default_door_mode = ?, default_language = ?, updated_at = ? WHERE account_id = ?`,
        )
        .run(
          displayName,
          displayNameAr,
          organizationName,
          organizationNameAr,
          logo,
          coloursJson,
          contact,
          contactWhatsapp,
          contactEmail,
          showOnInvitations ? 1 : 0,
          defaultVenueId,
          defaultMealOptions === null ? null : JSON.stringify(defaultMealOptions),
          defaultMealOptionsAr === null ? null : JSON.stringify(defaultMealOptionsAr),
          defaultDoorMode,
          defaultLanguage,
          now,
          accountId,
        )
    ).changes;

  if ((await update()) > 0) {
    await recordAudit(null, "organizer_profile_changed", "host", "Organizer profile updated");
    const profile = await getOrganizerProfile(accountId);
    if (!profile) throw new Error("Organizer profile could not be read after update");
    return { profile, created: false };
  }
  try {
    await db
      .prepare(
        `INSERT INTO organizer_profiles (account_id, display_name, display_name_ar, organization_name, organization_name_ar, logo, colours_json, contact, contact_whatsapp, contact_email, show_on_invitations, default_venue_id, default_meal_options_json, default_meal_options_ar_json, default_door_mode, default_language, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        accountId,
        displayName,
        displayNameAr,
        organizationName,
        organizationNameAr,
        logo,
        coloursJson,
        contact,
        contactWhatsapp,
        contactEmail,
        showOnInvitations ? 1 : 0,
        defaultVenueId,
        defaultMealOptions === null ? null : JSON.stringify(defaultMealOptions),
        defaultMealOptionsAr === null ? null : JSON.stringify(defaultMealOptionsAr),
        defaultDoorMode,
        defaultLanguage,
        now,
        now,
      );
  } catch (err) {
    // Lost race: another writer created the row between our UPDATE
    // and INSERT — the UNIQUE (PK) backstop fired, so update the
    // row they created instead of failing the host's save.
    if (/UNIQUE|duplicate key/i.test(err instanceof Error ? err.message : "")) {
      await update();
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
// src/lib/profile-meals.ts, NOT here — the editor is a client
// component, and importing this server module (db → pg) into the
// client bundle breaks the production build. The storage sentinel
// itself (upsert + mapProfile + the nullable types above) stays
// here.
