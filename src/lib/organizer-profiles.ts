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
 *   surface may show: names + accent + a `hasLogo` boolean. It
 *   never carries the logo bytes, never the contact (guest display
 *   of contact is a later decision — O5), never the account id or
 *   email.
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
 * server cap is the backstop, not the resizer.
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
 */
import { z } from "zod";
import { getDb, nowIso, row } from "./db";
import { recordAudit } from "./audit";
import { getEventOwnerAccountId } from "./host-accounts";
import { isDemoEvent } from "./host-auth";
import { isDataPhoto } from "./photo-storage";
import {
  cleanText,
  hasArabicScript,
  hasLatinLetters,
} from "./sanitize";

/** Logo cap, in characters — the template snapshot photo cap precedent. */
export const ORGANIZER_LOGO_MAX_CHARS = 400_000;

/** One accent colour only (decision D5) — strict, no other keys. */
export const organizerColoursSchema = z
  .object({
    accent: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, "The brand colour must be a hex colour like #C9A227"),
  })
  .strict();

export type OrganizerColours = z.infer<typeof organizerColoursSchema>;

/**
 * A name field in one script. Empty normalises to NULL ("not set",
 * so the reader falls back to the other script as typed); over the
 * cap or in the wrong script is a 400 with a plain reason, never a
 * silent truncation (the sanitize.ts rule).
 */
function profileNameField(script: "en" | "ar") {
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

/** Logo: a data-URL image within the cap; "" clears it (normalises to NULL). */
const logoField = z
  .string()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .refine(
    (v) => v === null || v === undefined || v.length <= ORGANIZER_LOGO_MAX_CHARS,
    { message: "Logo is too large — at most 400,000 characters" },
  )
  .refine((v) => v === null || v === undefined || isDataPhoto(v), {
    message: "Logo must be an image data URL",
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
  createdAt: string;
  updatedAt: string;
}

/**
 * What a guest surface may show: names + accent + whether a logo
 * exists. No logo bytes, no contact, no account id, no email —
 * the `publicEvent()` stripping precedent, applied to the profile.
 */
export interface PublicOrganizerProfile {
  displayName: string | null;
  displayNameAr: string | null;
  organizationName: string | null;
  organizationNameAr: string | null;
  colours: OrganizerColours | null;
  hasLogo: boolean;
}

export function publicOrganizerProfile(p: OrganizerProfile): PublicOrganizerProfile {
  return {
    displayName: p.displayName,
    displayNameAr: p.displayNameAr,
    organizationName: p.organizationName,
    organizationNameAr: p.organizationNameAr,
    colours: p.colours,
    hasLogo: p.logo !== null,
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

function mapProfile(r: Record<string, unknown>): OrganizerProfile {
  return {
    accountId: r.account_id as string,
    displayName: (r.display_name as string | null) ?? null,
    displayNameAr: (r.display_name_ar as string | null) ?? null,
    organizationName: (r.organization_name as string | null) ?? null,
    organizationNameAr: (r.organization_name_ar as string | null) ?? null,
    logo: (r.logo as string | null) ?? null,
    colours: parseColours(r.colours_json as string | null),
    contact: (r.contact as string | null) ?? null,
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
  const coloursJson = input.colours ? JSON.stringify(input.colours) : null;
  const contact = input.contact ?? null;

  const update = async (): Promise<number> =>
    (
      await db
        .prepare(
          `UPDATE organizer_profiles SET display_name = ?, display_name_ar = ?, organization_name = ?, organization_name_ar = ?, logo = ?, colours_json = ?, contact = ?, updated_at = ? WHERE account_id = ?`,
        )
        .run(
          displayName,
          displayNameAr,
          organizationName,
          organizationNameAr,
          logo,
          coloursJson,
          contact,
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
        `INSERT INTO organizer_profiles (account_id, display_name, display_name_ar, organization_name, organization_name_ar, logo, colours_json, contact, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
