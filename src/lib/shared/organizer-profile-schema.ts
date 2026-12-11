/**
 * Organizer profile input schema (Phase 4, Direction 1+2, O1/O4).
 *
 * Step 1 (feature boundaries, 1c): extracted verbatim from
 * organizer-profiles.ts into shared — it is a cross-leaf contract:
 * profiles.ts (the storage + upsert) AND event-overrides.ts (the
 * per-event name overrides validate their two script fields with
 * exactly this rule) AND the profile PUT route all need it, and the
 * boundary checker forbids feature leaves from importing each
 * other's values. Same schemas, same messages, same caps.
 *
 * The schema is a SHAPE check only (cap + data-URL format for the
 * logo): it must NOT decode bytes — a schema-level dimension check
 * would refuse any data URL whose bytes are not a decodable image,
 * including an at-cap payload that is only ever a size probe. Byte
 * decoding lives in the upsert, the single server write path, so
 * every writer is gated.
 */
import { z } from "@/lib/zod";
import {
  cleanText,
  hasArabicScript,
  hasLatinLetters,
  mealOptionEnSchema,
  mealOptionsArSchema,
} from "@/lib/sanitize";
import { isDataPhoto } from "@/lib/photo-storage";
import { accentPassesContrast } from "@/lib/shared/organizer-identity";
import { ORGANIZER_LOGO_MAX_CHARS } from "@/lib/shared/organizer-logo";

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
