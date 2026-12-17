/**
 * Request-body schemas for the events API routes — the ONE schema
 * object each route validates with at runtime AND the OpenAPI
 * generator documents (scripts/openapi/). Extracted verbatim from
 * the route files for the OpenAPI contract (dual-instance rule:
 * spec schema = runtime validator, same object, no mixed tree).
 * Response schemas are NOT here: they live in scripts/openapi/
 * and are documentation-only (no transforms, never runtime-parsed).
 */
import { z } from "@/lib/zod";
import { customQuestionsSchema, doorPinSchema, eventDateSchema, hostSecretSchema, idSchema, inviteTextSchema, mealOptionEnSchema, mealOptionsArSchema, nameSchema } from "@/lib/sanitize";

/** E11 separated halls: exactly the men/women pair, each hall's own
 * name/time/gate/note. Service validation (hall-sections.ts) is the
 * authority; this bounds the wire shape. Null = one hall. */
export const hallSectionsSchema = z.array(z.object({
  id: z.enum(["men", "women"]),
  labelEn: z.string().trim().min(1).max(60),
  labelAr: z.string().trim().min(1).max(60),
  startsAt: z.string().max(40).nullable().optional(),
  gateEn: z.string().max(80).optional(),
  gateAr: z.string().max(80).optional(),
  noteEn: z.string().max(240).optional(),
  noteAr: z.string().max(240).optional(),
})).length(2).nullable();

export const approvalDecideBodySchema = z.object({
  requestId: idSchema,
  approve: z.boolean(),
  reason: z.string().max(200).optional().nullable(),
});

export const approvalBulkBodySchema = z.object({
  bulk: z.enum(["approve-clean", "approve-all", "decline-all"]),
  reason: z.string().max(200).optional().nullable(),
});

export const sectionAssignBodySchema = z.object({
  guestId: idSchema.optional(),
  /** Bulk: many guests to one hall in one host action. */
  guestIds: z.array(idSchema).min(1).max(600).optional(),
  tableId: idSchema.optional(),
  sectionId: z.enum(["men", "women"]).nullable(),
}).refine((v) => [v.guestId, v.guestIds, v.tableId].filter(Boolean).length === 1,
  { message: "Name exactly one guest, guest list or table" });

export const assignSeatBodySchema = z.object({
  guestId: idSchema,
  seatId: idSchema,
  /** v2.12 (Wave 3, Worker C): only the dashboard's two-tap VIP
   * assign sends true — it is what sets the guest's VIP flag
   * (migration 007). Bulk seating / suggestions send nothing (false). */
  vip: z.boolean().optional(),
});

export const unassignSeatBodySchema = z.object({
  seatId: idSchema,
});

export const cancelEventBodySchema = z.object({
  reason: z.string().max(200).optional().nullable(),
});

export const claimEventBodySchema = z.object({
  secret: z.string().min(1).max(200).optional(),
  recoveryCode: z.string().min(1).max(40).optional(),
});

export const clientLabelBodySchema = z.object({
  label: z.string().max(200).nullable(),
});

// A deputy name is a name: spaces/invisibles-only refuses.
export const deputyBodySchema = z.object({ name: nameSchema });

export const duplicateEventBodySchema = z.object({
  name: nameSchema,
  date: eventDateSchema,
  withGuests: z.boolean().optional(),
  // An AI-approved invitation draft (max 200 chars, the invitation
  // cap) — overrides the source's invite text for the copy only.
  inviteText: z.string().max(200).optional(),
});

export const regenerateHostSecretBodySchema = z.object({
  hostSecret: hostSecretSchema.optional(),
});

/** POST host-secret (security A): proof of ownership — the legacy
 * recovery code, when the caller is not the owning account session. */
export const provisionHostSecretBodySchema = z.object({
  recoveryCode: z.string().min(1).max(40).optional(),
});

export const keepApartBodySchema = z.object({
  guestAId: idSchema,
  guestBId: idSchema,
});

export const recoverEventBodySchema = z.object({
  recoveryCode: z.string().min(1).max(40),
});

export const eventThemeSchema = z
  .object({
    bg: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    surface: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    ink: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    muted: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    gold: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    goldDeep: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    burgundy: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  })
  .nullable();

export const eventSettingsBodySchema = z.object({
  name: nameSchema.optional(),
  // Month-later rule (settings-date leaf): validity here, the
  // past check in the route — an UNMOVED past date must save
  // (the host tending a finished night), a date moved TO the
  // past is refused there exactly as creation refuses it.
  date: eventDateSchema.optional(),
  linkMode: z.enum(["private", "general"]).optional(),
  generalOpen: z.boolean().optional(),
  seatCap: z.number().int().min(0).max(1000).nullable().optional(),
  // v2.28 (meal language): same guard as creation — the host-side
  // meal NAME field, Arabic refused (see route.ts).
  // Phase 3 (M2): an EXPLICIT [] means "no meals" — the Settings
  // meal editor (M5) will allow clearing the last option; the API
  // accepts it now so the setting is storable.
  mealOptions: z.array(mealOptionEnSchema).max(8).optional(),
  mealOptionsAr: mealOptionsArSchema.optional(),
  customQuestions: customQuestionsSchema.optional(),
  inviteText: inviteTextSchema.nullable().optional(),
  themeOverride: eventThemeSchema.optional(),
  // v2.5 (B): door PIN — 4–8 digits, or null to clear it.
  // Arabic-Indic digits are the same PIN (doorPinSchema).
  doorPin: z.union([doorPinSchema, z.null()]).optional(),
  // v2.6 (P1-4): venue-numbers deadline (ISO date-time, null clears
  // it). Moving it names the confirmed guests it affects.
  // Same strict calendar as the event date: Feb 30 refuses, it
  // does not roll into March (eventDateSchema / isRealDateTime).
  numbersDeadline: eventDateSchema.nullable().optional(),
  // v2.7 (control dial): how guests pick seats — instant (default)
  // or approval (picks wait for the host).
  pickMode: z.enum(["instant", "approval"]).optional(),
  // Full-team round, Phase 2, door mode — design §1 + §7: how the
  // door team lets guests in. The Settings screen sends this; the
  // server enforces the mid-night lock (updateEventSettings throws
  // DOOR_MODE_LOCKED once the first guest has entered).
  doorMode: z.enum(["qr", "name-list"]).optional(),
  // v2.7 (door tool): what the host tells a waiting guest to expect.
  approvalExpectation: z.string().max(200).nullable().optional(),
  // v2.8 Wave 2 (control dial): approve clean picks automatically
  // as they arrive. NOTE — this field was missing from this schema
  // in v2.28: SettingsForm sent it, zod stripped it as unknown,
  // and the checkbox silently never persisted. It belongs here.
  autoApproveClean: z.boolean().optional(),
  // Full-team round, Phase 2, feature #3: what the numbers deadline
  // does to still-waiting seat requests — "decline" (default) or
  // "approve-clean". Anything else is a 400, never stored.
  deadlineDisposition: z.enum(["decline", "approve-clean"]).optional(),
  walkinPolicy: z.enum(["host-decides", "door-admits", "closed"]).optional(),
  hallSections: hallSectionsSchema.optional(),
  // v2.5 (A9): the host's explicit "yes, delete it anyway" for a meal
  // option guests already chose.
  confirmMealRemoval: z.boolean().optional(),
  // Direction 3, stage 1: the host approved an AI draft into the
  // invitation field — the server records ai_draft_created (prompt
  // version only, never draft text). Stripped from the patch below.
  aiApproved: z.boolean().optional(),
});

export const seatSwapBodySchema = z.object({
  guestAId: idSchema,
  guestBId: idSchema,
});

export const seatingRuleBodySchema = z.object({
  kind: z.enum(["must_together", "prefer_near", "must_apart", "vip_near_stage"]),
  guestAId: idSchema,
  guestBId: idSchema.nullable().optional(),
  note: z.string().max(200).optional(),
});

export const seatingToggleBodySchema = z.object({
  seating: z.boolean(),
});

export const venueTableSpecSchema = z.object({
  label: z.string().min(1).max(16),
  kind: z.enum(["round", "long", "square", "oval"]),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  vip: z.boolean(),
  seats: z.number().int().min(1).max(20),
  scale: z.number().min(0.5).max(1).optional(),
  hPct: z.number().min(5).max(50).optional(),
  orient: z.enum(["v", "h"]).optional(),
});

const venueReleasedBookingSchema = z.object({
  guestId: idSchema,
  guestName: z.string().max(200),
  tableLabel: z.string().min(1).max(16),
  seatLabel: z.string().min(1).max(8),
  meal: z.string().max(64).nullable(),
});

export const venueLayoutBodySchema = z.object({
  // v2.5 (A1): at most 30 round + 4 long = 34 tables — same bound as
  // creation. The old cap (30) would refuse a 30-round + long hall
  // on edit even though creation allowed it.
  layout: z.array(venueTableSpecSchema).min(1).max(34),
  confirmLocked: z.boolean().optional(),
  // Wave 4 W4-03: preview plans consequences read-only; undo
  // restores the previous layout + released bookings (verified
  // event-scoped server-side). Same route, same host gate.
  preview: z.boolean().optional(),
  undoReleased: z.array(venueReleasedBookingSchema).max(600).optional(),
});

export const venueSelectBodySchema = z.object({
  venueId: idSchema,
  confirmLocked: z.boolean().optional(),
});

export const hostCalmBodySchema = z.object({
  action: z.enum(["freeze", "unfreeze", "print"]),
  hasSeating: z.boolean().optional(),
});

export const walkinDecisionBodySchema = z.object({
  action: z.enum(["admit", "decline"]),
  guestId: idSchema,
});

const weddingFilmPhotoSchema = z.object({
  dataUrl: z.string().max(400_000),
  captionEn: z.string().max(140).optional(),
  captionAr: z.string().max(140).optional(),
  focalX: z.number().min(0).max(100).optional(),
  focalY: z.number().min(0).max(100).optional(),
});

export const weddingFilmBodySchema = z.object({
  enabled: z.boolean(),
  showInCeremony: z.boolean().optional(),
  designId: z.enum(["arch-ivory", "garden-dusk", "quiet-line", "winter-arch"]).nullable().optional(),
  hallChoice: z.enum(["photo", "shape", "ready", "none"]).nullable().optional(),
  hallPhoto: weddingFilmPhotoSchema.nullable().optional(),
  hallNoteEn: z.string().max(600).optional(),
  hallNoteAr: z.string().max(600).optional(),
  photos: z.array(weddingFilmPhotoSchema).max(7),
  musicTrackId: z.string().max(60).nullable(),
  familiesEn: z.string().max(200),
  familiesAr: z.string().max(200),
  storyEn: z.string().max(1200),
  storyAr: z.string().max(1200),
  doorsTime: z.string().max(40),
  locationNoteEn: z.string().max(600),
  locationNoteAr: z.string().max(600),
  mapsUrl: z.string().max(500),
  dressEn: z.string().max(600),
  dressAr: z.string().max(600),
  parkingEn: z.string().max(600),
  parkingAr: z.string().max(600),
  childrenEn: z.string().max(600),
  childrenAr: z.string().max(600),
  giftsEn: z.string().max(600),
  giftsAr: z.string().max(600),
  giftLinks: z
    .array(z.object({ label: z.string().max(80), url: z.string().max(500) }))
    .max(3),
  phaseMode: z.enum(["auto", "save-the-date", "invitation", "thank-you"]),
  saveTheDateUntil: z.string().max(40).nullable(),
  thankYouEn: z.string().max(1200),
  thankYouAr: z.string().max(1200),
  program: z.array(z.object({ time: z.string().max(20), labelEn: z.string().max(120), labelAr: z.string().max(120) })).max(6).optional(),
  showCountdown: z.boolean().optional(),
  showMap: z.boolean().optional(),
  sectionOrder: z
    .array(z.enum(["countdown", "programme", "location", "hall", "story", "gallery", "music", "details", "gifts"]))
    .max(9)
    .optional(),
  hiddenSections: z
    .array(z.enum(["countdown", "programme", "location", "hall", "story", "gallery", "music", "details", "gifts"]))
    .max(9)
    .optional(),
  mapQuery: z.string().max(200).optional(),
});

/**
 * InvitationDesign append (S3 persistence). The document itself is
 * validated totally by the pure core (validateInvitationDesignDoc:
 * allowlisted pattern, exact shape/theme, capped film) — the schema
 * here bounds the envelope only, so the two validators can never
 * drift into disagreeing about what a document is. A direction
 * write names a pattern id + the hash-bound confirm; the proposal
 * is rebuilt server-side, never accepted from the client.
 */
export const designAppendBodySchema = z.object({
  kind: z.enum(["human", "direction"]),
  idempotencyKey: z.string().min(1).max(200),
  doc: z.record(z.string(), z.unknown()).optional(),
  patternId: z.string().min(1).max(80).optional(),
  confirmHash: z.string().min(1).max(200).optional(),
}).superRefine((body, ctx) => {
  if (body.kind === "human" && !body.doc) {
    ctx.addIssue({ code: "custom", path: ["doc"], message: "doc is required" });
  }
  if (body.kind === "direction" && (!body.patternId || !body.confirmHash)) {
    ctx.addIssue({
      code: "custom", path: ["patternId"],
      message: "patternId and confirmHash are required",
    });
  }
});

/** Three-directions ask (S3 step 3): one taste sentence, read
 *  once by the deterministic parser and never stored. */
export const designDirectionsBodySchema = z.object({
  taste: z.string().max(400),
});
