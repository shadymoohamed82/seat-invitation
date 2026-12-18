/**
 * Request-body schemas for the invite API routes — the ONE schema
 * object each route validates with at runtime AND the OpenAPI
 * generator documents (scripts/openapi/). Extracted verbatim from
 * the route files for the OpenAPI contract (dual-instance rule:
 * spec schema = runtime validator, same object, no mixed tree).
 * Response schemas are NOT here: they live in scripts/openapi/
 * and are documentation-only (no transforms, never runtime-parsed).
 */
import { z } from "@/lib/zod";
import { cleanText, idSchema, mealOptionSchema, nameSchema, noteSchema } from "@/lib/sanitize";
import { canonicalPhone, normalizeEntryCode } from "@/lib/shared/input-normalize";

export const inviteChangeBodySchema = z.object({
  // New seats (same count as the booking holds). Empty = meal-only change.
  seatIds: z.array(idSchema).max(20).optional(),
  meal: mealOptionSchema.nullable(),
});

export const inviteConfirmBodySchema = z.object({
  meal: mealOptionSchema.nullable(),
  note: noteSchema.nullable().optional(),
  // v2.5 (A4): the guest's answers to the host's custom questions.
  // Answers are guest free text shown to the host: cleaned like
  // every other stored text (markup/bidi/invisibles never stored).
  answers: z
    .record(
      z.string().max(100),
      z.string().max(200).transform((v) => cleanText(v)),
    )
    .optional(),
  // v2.5 (A2): fewer people are coming than the invitation covers —
  // the party size shrinks to this number, explicitly.
  partyComing: z.number().int().min(1).max(20).optional(),
  // v2.6 (P0-4): a structured access request — "entrance" (near the
  // entrance) or "step-free" — stored as a flag, not a note.
  accessRequest: z.enum(["entrance", "step-free"]).optional(),
});

export const inviteHoldBodySchema = z.object({ seatId: idSchema });

export const generalRegisterBodySchema = z.object({
  name: nameSchema,
  // Wave 4 W4-04 family RSVP on the ONE link (optional; absent =
  // the original single-guest registration).
  partySize: z.number().int().min(1).max(20).optional(),
  attending: z.boolean().optional(),
  // E11: the guest's hall on a separated-halls general link.
  sectionId: z.enum(["men", "women"]).optional(),
  // Name-system: set only after the calm already-replied guard —
  // "I am a different person with the same name", never a block.
  confirmDistinct: z.boolean().optional(),
});

export const inviteResendBodySchema = z
  .object({
    // Name/code/phone normalize exactly as stored/looked up, so a
    // guest typing spaces, lower case or Arabic digits still
    // matches. An unparseable code/phone passes through raw and
    // simply finds nobody — the same calm 404 as a wrong one,
    // never a 400/404 oracle about which half was malformed.
    name: nameSchema,
    entryCode: z.string().max(32)
      .transform((v) => normalizeEntryCode(v) ?? v.trim())
      .optional(),
    phone: z.string().max(32)
      .transform((v) => canonicalPhone(v) ?? v.trim())
      .optional(),
    eventId: idSchema.optional(),
  })
  .refine((v) => !!v.entryCode || (!!v.phone && !!v.eventId), {
    message: "Give your name and entry code, or your name, phone and event.",
  });

export const guestAskBodySchema = z.object({
  chip: z.enum([
    "where", "when", "seat", "meal", "entry",
    "party", "approval", "dress", "parking", "children",
  ]).optional(),
  question: z.string().trim().min(1).max(300).optional(),
  language: z.enum(["en", "ar"]).default("en"),
}).refine((b) => Boolean(b.chip) !== Boolean(b.question), {
  message: "Ask with a chip or a question, not both.",
});
