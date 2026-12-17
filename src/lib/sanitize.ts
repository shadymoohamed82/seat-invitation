/**
 * Input sanitisation and validation.
 *
 * BEST PRACTICE: never trust the client. Every value that reaches the
 * database or is rendered back to a user passes through here:
 * - React escapes rendered text, but stored data is also cleaned so it is
 *   safe in every other context (ICS files, QR payloads, CSV exports).
 * - Length caps stop abuse (giant names, log spam).
 * - Control characters and markup are stripped, never stored.
 */
import { z } from "@/lib/zod";
import {
  canonicalPhone, normalizeDateTimeInput, normalizeEntryCode,
  isRealDateTime, normalizePin, stripInvisible,
} from "@/lib/shared/input-normalize";

export { isRealDateTime };

/**
 * Strip markup, scripts, styles and control characters, collapse
 * whitespace. This is the cleaning step — it does NOT truncate.
 * Length limits are enforced by the schemas below with a REJECTION
 * (invalid input → clear error), never by silent truncation: silently
 * cutting a name or note changes what the user meant.
 */
export function cleanText(input: string): string {
  return (
    stripInvisible(input)
      // Remove script/style blocks INCLUDING their content — stripping
      // only the tags would leave `alert("x")` behind as stored text.
      .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "")
      // Strip any remaining HTML/markup.
      .replace(/<[^>]*>/g, "")
      // Strip control characters (keep tab/newline out too).
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001F\u007F]/g, "")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/**
 * Storage guard: clean, then cap at maxLength. Used at the point of
 * writing to the database as defence in depth — the schemas below
 * already rejected anything over the limit, so this slice should
 * normally be a no-op.
 */
export function sanitizeText(value: unknown, maxLength = 120): string {
  if (typeof value !== "string") return "";
  return cleanText(value).slice(0, maxLength);
}

export const nameSchema = z
  .string()
  .transform((v) => cleanText(v))
  .refine((v) => v.length >= 1, { message: "Name is required" })
  // A name of only emoji/punctuation/invisibles is not a name the
  // door can call — refuse it instead of storing an invisible guest.
  .refine((v) => /[\p{L}\p{N}]/u.test(v), { message: "Name is required" })
  .refine((v) => v.length <= 120, {
    message: "Name is too long — at most 120 characters",
  });

export const mealSchema = z
  .string()
  .transform((v) => cleanText(v))
  .refine((v) => v.length <= 40, {
    message: "Meal is too long — at most 40 characters",
  })
  .optional();

export const noteSchema = z
  .string()
  .transform((v) => cleanText(v))
  .refine((v) => v.length <= 280, {
    message: "Note is too long — at most 280 characters",
  })
  .optional();

export const idSchema = z
  .string()
  .min(1)
  .max(128)
  // No control characters — ids are opaque references, never free text.
  // eslint-disable-next-line no-control-regex
  .refine((v) => !/[\u0000-\u001F\u007F]/.test(v), {
    message: "Invalid id",
  });


/** A date-time the system can actually schedule (ISO or datetime-local). */
export const eventDateSchema = z
  .string()
  .transform((v) => normalizeDateTimeInput(v))
  .refine((v) => v.length >= 1, { message: "A date and time is required" })
  .refine(isRealDateTime, {
    message: "That date could not be read — pick it from the calendar",
  });

/**
 * v2.5 (A10): the date for a NEW or RESCHEDULED event — it must not
 * be in the past. Creation used to block this only in the form; the
 * server accepted a past date, and Settings accepted one too (an
 * event "finished" the moment it was saved). Both routes now use
 * this schema, so the rule is one place.
 */
export const futureEventDateSchema = eventDateSchema.refine(
  (v) => new Date(v).getTime() >= Date.now(),
  { message: "That date is in the past — pick a future date and time" },
);

/** One meal option, sanitised (never stored with markup). */
export const mealOptionSchema = z
  .string()
  .transform((v) => cleanText(v))
  .refine((v) => v.length >= 1, { message: "A meal option needs a name" })
  .refine((v) => v.length <= 40, {
    message: "A meal option is too long — at most 40 characters",
  });

/**
 * Script guards (v2.28 — meal language purity). A meal has TWO
 * names, one per language, so each field must hold only its own
 * script: Arabic typed into the English name shows up in the English
 * invitation (the guest confirm step renders the stored English name
 * as-is), and English typed into the Arabic name shows up in the
 * Arabic one. Digits and punctuation are script-neutral and pass.
 */
export const ARABIC_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
export const LATIN_LETTERS = /[A-Za-z]/;
export function hasArabicScript(v: string): boolean {
  return ARABIC_SCRIPT.test(v);
}
export function hasLatinLetters(v: string): boolean {
  return LATIN_LETTERS.test(v);
}

/**
 * The English meal NAME field (create + Settings) — same as
 * mealOptionSchema, plus the script guard. This is deliberately a
 * SEPARATE schema: the guest confirm/change routes reuse
 * mealOptionSchema for the meal VALUE the guest picked, and a legacy
 * event whose stored options already contain Arabic must still let
 * its guests confirm — the guard belongs on the host-side name
 * fields, not on the guest's pick.
 */
export const mealOptionEnSchema = mealOptionSchema.refine(
  (v) => !hasArabicScript(v),
  {
    message:
      "The English meal name must use English letters — Arabic text would show up in the English invitation.",
  },
);

export const tokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{20,64}$/, "Invalid token");

export const entryCodeSchema = z
  .string()
  .transform((v) => normalizeEntryCode(v) ?? "")
  .refine((v) => v.length > 0, {
    message: "Invalid entry code — check it and try again",
  });

/**
 * A guest phone, canonicalized (input-normalize): every Egyptian /
 * international shape a human types lands on one stored form, so
 * the resend lookup matches however it was typed. Empty string
 * stays empty (the set-phone clear signal); anything unparseable
 * refuses calmly instead of storing a number nobody can match.
 */
export const phoneInputSchema = z
  .string()
  .max(32)
  .superRefine((v, ctx) => {
    if (v.trim() !== "" && canonicalPhone(v) === null) {
      ctx.addIssue({
        code: "custom",
        message: "That phone number doesn't look right — check it and try again",
      });
    }
  })
  .transform((v) => (v.trim() === "" ? "" : (canonicalPhone(v) as string)));

/** Door PIN as set/typed: Arabic-Indic digits are the same PIN. */
export const doorPinSchema = z
  .string()
  .regex(/^[\d\u0660-\u0669\u06F0-\u06F9\s]+$/, {
    message: "A door PIN is 4 to 8 digits",
  })
  // Spec pattern stays the canonical PIN shape (oasdiff baseline);
  // Arabic-Indic digits/spaces are accepted and normalised to it.
  .meta({ pattern: "^\\d{4,8}$" })
  .transform((v) => normalizePin(v) ?? "")
  .refine((v) => /^\d{4,8}$/.test(v), {
    message: "A door PIN is 4 to 8 digits",
  });

/**
 * Arabic meal names, one per English option, same order ("" = not set).
 * The pair is validated together in the create/settings schemas so the
 * two lists can never drift apart (v1.2 — P1-3).
 */
export const mealOptionsArSchema = z
  .array(
    z
      .string()
      .transform((v) => cleanText(v))
      .refine((v) => v.length <= 40, {
        message: "An Arabic meal name is too long — at most 40 characters",
      })
      // v2.28: the Arabic name must be Arabic — Latin letters typed
      // here would show up in the Arabic invitation. Empty ("") means
      // "no Arabic name", and stays allowed.
      .refine((v) => v === "" || !hasLatinLetters(v), {
        message:
          "The Arabic meal name must use Arabic letters — English text would show up in the Arabic invitation.",
      }),
  )
  .max(8, "Too many meal options (max 8)");

/**
 * The host's welcome text on the invitation. Free prose, max 200 chars;
 * markup is stripped by cleanText, so it is safe to render.
 */
export const inviteTextSchema = z
  .string()
  .transform((v) => cleanText(v))
  .refine((v) => v.length <= 200, {
    message: "Invitation text is too long — at most 200 characters",
  });

/** Custom RSVP questions, e.g. "Any food allergies?". 0–4 questions. */
export const customQuestionsSchema = z
  .array(
    z
      .string()
      .transform((v) => cleanText(v))
      .refine((v) => v.length >= 1, { message: "A question cannot be empty" })
      .refine((v) => v.length <= 100, {
        message: "A question is too long — at most 100 characters",
      }),
  )
  .max(4, "Too many questions (max 4)");

/**
 * A host secret, raw: 32 random bytes as base64url (43 chars). Anything
 * else cannot be a real secret and is rejected before the hash compare.
 * A full management link ("...?host=<secret>") is accepted too — the secret is
 * extracted first (see extractHostSecret).
 */
/**
 * Host-account credentials (v2.11, Phase 3). The email is normalised
 * (trim + lower-case) BEFORE the format check, so `  Dana@Example.com `
 * and `dana@example.com` are the same account — the stored email is
 * always the normalised form. Passwords are 12–128 characters; the
 * length cap stops a giant password from stalling scrypt, the floor
 * stops the weakest passwords. Nothing here ever logs the password.
 */
export const emailSchema = z
  .string()
  .transform((v) => stripInvisible(v).trim().toLowerCase())
  .refine((v) => v.length >= 3 && v.length <= 254, {
    message: "Enter an email address.",
  })
  .refine((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
    message: "That email address doesn't look right.",
  });

export const passwordSchema = z
  .string()
  .refine((v) => v.length >= 12, {
    message: "The password needs at least 12 characters.",
  })
  .refine((v) => v.length <= 128, {
    message: "The password is too long — at most 128 characters.",
  });

export const hostSecretSchema = z
  .string()
  .min(1, "A management link or secret is required")
  .max(500, "Management link is too long")
  .refine(
    (v) => /^[A-Za-z0-9_-]{43}$/.test(extractHostSecret(v)),
    "That does not look like a management link or secret",
  );

/**
 * Pull the raw secret out of a management link ("...?host=<secret>") or a
 * pasted secret. Returns "" when there is nothing that could be one.
 */
export function extractHostSecret(input: string | null | undefined): string {
  if (!input) return "";
  const trimmed = stripInvisible(input).trim();
  try {
    const url = new URL(trimmed);
    const fromParam = url.searchParams.get("host");
    if (fromParam) return fromParam.replace(/\s+/g, "");
  } catch {
    // Not a URL — treat the whole input as the secret.
  }
  // A secret pasted from a wrapped WhatsApp line carries spaces /
  // newlines inside it; the secret itself never contains any.
  return trimmed.replace(/\s+/g, "");
}
