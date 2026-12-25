/**
 * Request-body schemas for the guests API routes — the ONE schema
 * object each route validates with at runtime AND the OpenAPI
 * generator documents (scripts/openapi/). Extracted verbatim from
 * the route files for the OpenAPI contract (dual-instance rule:
 * spec schema = runtime validator, same object, no mixed tree).
 * Response schemas are NOT here: they live in scripts/openapi/
 * and are documentation-only (no transforms, never runtime-parsed).
 */
import { z } from "@/lib/zod";
import { idSchema, phoneInputSchema } from "@/lib/sanitize";

export const guestActionBodySchema = z.object({
  action: z.enum([
    "approve",
    "remove",
    "remind",
    "invite-sent",
    "regenerate-token",
    // ATLAS W2-11: revoke a forwarded link from the Guests row.
    "revoke-link",
    // v2.5 (B): undo a removal. v2.5 (A13/A14): set a guest's phone.
    "restore",
    "set-phone",
    // Name-system: correct a misspelled guest name in place.
    "rename",
  ]),
  // Phone for "set-phone" (empty string clears it).
  // Canonicalized (input-normalize): +20/0020/0/Arabic digits all
  // store as one form; unparseable refuses, never stores junk.
  phone: phoneInputSchema.optional(),
  // Name for "rename": required and non-blank for that action
  // (refined below), ignored otherwise. Same 120 cap as storage.
  name: z.string().max(120).optional(),
}).superRefine((body, ctx) => {
  if (body.action === "rename" && !body.name?.trim()) {
    ctx.addIssue({ code: "custom", path: ["name"], message: "A name is required to rename a guest." });
  }
});

export const guestBulkBodySchema = z.object({
  guestIds: z.array(idSchema).min(1).max(600),
  action: z.enum(["set-group", "set-meal", "remove"]),
  // Group for "set-group" (empty/null clears it).
  group: z.string().max(40).nullable().optional(),
  // Meal for "set-meal" (null clears it); must be an event option.
  meal: z.string().max(60).nullable().optional(),
});

export const guestBulkUndoBodySchema = z.object({ auditId: idSchema });

export const guestImportBodySchema = z.object({
  // Design46: one operation id per submitted payload. A retry of
  // the same payload reuses it and replays server-side instead of
  // duplicating guests after a malformed-success transport; the
  // same id with different rows is a 409. Optional: old clients
  // without it keep today's behaviour. Safe-char shape mirrors
  // the agent-proposer idempotency key.
  operationId: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/).optional(),
  rows: z
    .array(
      z.object({
        name: z.string().max(500),
        partySize: z.number().int().min(1).max(20),
        group: z.string().max(80).nullable().optional(),
        // v2.5 (A13): the phone rides with the row now.
        // Formatted pastes ("+20 100 123 4567") exceed 20 chars;
        // storage canonicalizes what parses (guests.ts).
        phone: z.string().max(32).nullable().optional(),
        // W2-08: meal hint from the review card; validated below
        // against the event's own options, never trusted as-is.
        meal: z.string().max(60).nullable().optional(),
      }),
    )
    .min(1)
    .max(2000),
});
