/**
 * Request-body schemas for the checkin API routes — the ONE schema
 * object each route validates with at runtime AND the OpenAPI
 * generator documents (scripts/openapi/). Extracted verbatim from
 * the route files for the OpenAPI contract (dual-instance rule:
 * spec schema = runtime validator, same object, no mixed tree).
 * Response schemas are NOT here: they live in scripts/openapi/
 * and are documentation-only (no transforms, never runtime-parsed).
 */
import { z } from "@/lib/zod";
import { entryCodeSchema, idSchema, isRealDateTime, nameSchema } from "@/lib/sanitize";
import { normalizePin } from "@/lib/shared/input-normalize";

/** PIN as typed at the door: Arabic-Indic digits = the same PIN.
 * Unparseable passes through untouched and simply does not match. */
const pinInputSchema = z.string().max(20).transform((v) => normalizePin(v) ?? v);

export const manualCheckinBodySchema = z.object({
  operationId: idSchema,
  eventId: idSchema,
  guestId: idSchema,
  scannedAt: z.string().refine(isRealDateTime, {
    message: "scannedAt must be a valid date-time",
  }),
  deviceLabel: z.string().max(80).optional(),
  pin: pinInputSchema.optional(),
  // Close-round security A: the door credential (header preferred;
  // body accepted so the offline outbox can carry it per entry).
  doorCredential: z.string().max(200).optional(),
  /**
   * Full-team round, Phase 2, door mode — design §4 step 5: the
   * door could not verify this guest alone and called the host, who
   * confirmed them by phone. Recorded as method
   * 'manual-host-confirmed' (not 'manual-name'), so the host sees
   * afterwards exactly which entries were their call. False /
   * absent = the door verified the guest themselves ('manual-name').
   * This flag is a record of what happened, not a bypass: the same
   * booking + finished-event guards apply either way.
   */
  hostConfirmed: z.boolean().optional(),
  // E11: which separated hall's gate this is.
  sectionId: z.enum(["men", "women"]).optional(),
});

export const checkinBodySchema = z.object({
  operationId: idSchema,
  // Entry codes look like QW-XR95-PP. Anything else is rejected before
  // it reaches the database — a mistyped or hostile code never queries.
  code: entryCodeSchema,
  scannedAt: z.string().refine(isRealDateTime, {
    message: "scannedAt must be a valid date-time",
  }),
  deviceLabel: z.string().max(80).optional(),
  // Optional event scope (v1.4, safe alternative to host-gating):
  // a scoped scan only works for that event's codes.
  eventId: idSchema.optional(),
  // v2.5 (B): the door PIN, when the host set one for this event.
  // Wrong or missing PIN → 403, before the code is even looked up.
  pin: pinInputSchema.optional(),
  // Full-team round, Phase 2, door mode — design §5: how the guest
  // entered. The camera scan passes 'qr', the typed code passes
  // 'typed-code'; the server records it on checkin_events.method.
  // Absent (old door devices) reads as the historic 'qr'.
  method: z.enum(["qr", "typed-code"]).optional(),
  sectionId: z.enum(["men", "women"]).optional(),
});

export const checkinSyncBodySchema = z.object({
  events: z
    .array(
      z
        .object({
          operationId: idSchema,
          // A scan / typed-code entry carries the code; a manual
          // entry (offline outbox, design §4) carries the guest id
          // instead — the code never rests on the door device. The
          // refine below enforces exactly one of the two.
          code: entryCodeSchema.optional(),
          guestId: idSchema.optional(),
          // How the guest entered (design §5). Manual entries carry
          // 'manual-name' / 'manual-host-confirmed'; scans 'qr';
          // typed codes 'typed-code'.
          method: z
            .enum(["qr", "typed-code", "manual-name", "manual-host-confirmed"])
            .optional(),
          scannedAt: z.string().refine(isRealDateTime, {
            message: "scannedAt must be a valid date-time",
          }),
          deviceLabel: z.string().max(80).optional(),
          // The outbox carries the event scope with the scan (v1.4) —
          // a queued scan from one event's door stays scoped to it.
          eventId: idSchema.optional(),
          // v2.5 (B): the door PIN rides with the queued scan.
          pin: pinInputSchema.optional(),
          // Security A: the door credential rides with the queued
          // entry too — sync is a door API, credential mandatory.
          doorCredential: z.string().max(200).optional(),
          // Wave 4 Slice 4: offline walk-in entry (name + party).
          sectionId: z.enum(["men", "women"]).optional(),
          walkin: z.object({
            name: nameSchema,
            partySize: z.number().int().min(1).max(20),
          }).optional(),
        })
        .refine((v) => [v.code, v.guestId, v.walkin].filter(Boolean).length === 1, {
          message: "An outbox entry needs exactly one of code, guestId or walkin",
        })
        .refine((v) => (!v.guestId && !v.walkin) || !!v.eventId, {
          message: "A manual outbox entry needs its event scope",
        }),
    )
    .min(1)
    .max(200),
});

export const checkinWalkinBodySchema = z.object({
  operationId: idSchema,
  eventId: idSchema,
  name: nameSchema,
  partySize: z.number().int().min(1).max(20),
  scannedAt: z.string().refine(isRealDateTime, {
    message: "scannedAt must be a valid date-time",
  }),
  pin: pinInputSchema.optional(),
  doorCredential: z.string().max(200).optional(),
  // E11: which separated hall this walk-in belongs to (the door's
  // choice, default its gate lane). Required server-side when the
  // event has separated halls; ignored on one-hall events.
  sectionId: z.enum(["men", "women"]).optional(),
});
