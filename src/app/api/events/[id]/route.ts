import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { customQuestionsSchema, futureEventDateSchema, inviteTextSchema, mealOptionEnSchema, mealOptionsArSchema, nameSchema } from "@/lib/sanitize";
import {
  deleteEvent,
  getDeletedEvent,
  getEvent,
  hasDoorCheckins,
  mealBookingCounts,
  updateEventSettings,
  setNumbersDeadline,
  eventStats,
  publicEvent,
} from "@/features/events";
import {
  isVenueLayoutLocked,
  listSeats,
  listTablesWithSeats,
} from "@/features/seating";
import { listKeepApart } from "@/features/seating";
import { evaluateSeatingRules, listSeatingRules } from "@/features/seating";
import { listLinkResends } from "@/features/guests";
import { getDeputy } from "@/lib/host-recovery";
import { listGuests } from "@/features/guests";
import { getVenue } from "@/features/seating";
import { getHostSecretHash } from "@/lib/host-auth";
import { auditActor, authorizeEvent, resolveEventCaller } from "@/lib/auth-middleware";
import { recordAudit } from "@/lib/audit";
import { enforceRateLimit, errorResponse, eventDeletedResponse, handleError, json, parseBody } from "@/lib/api";
import { sweepExpiredHolds } from "@/features/seating";
import { gateRedate } from "@/features/access";

const themeSchema = z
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

const settingsSchema = z.object({
  name: nameSchema.optional(),
  // v2.5 (A10): Settings refuses a past date, exactly like creation.
  date: futureEventDateSchema.optional(),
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
  themeOverride: themeSchema.optional(),
  // v2.5 (B): door PIN — 4–8 digits, or null to clear it.
  doorPin: z
    .string()
    .regex(/^\d{4,8}$/, "A door PIN is 4 to 8 digits")
    .nullable()
    .optional(),
  // v2.6 (P1-4): venue-numbers deadline (ISO date-time, null clears
  // it). Moving it names the confirmed guests it affects.
  numbersDeadline: z
    .string()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), {
      message: "That deadline is not a valid date and time.",
    })
    .nullable()
    .optional(),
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
  // v2.5 (A9): the host's explicit "yes, delete it anyway" for a meal
  // option guests already chose.
  confirmMealRemoval: z.boolean().optional(),
  // Direction 3, stage 1: the host approved an AI draft into the
  // invitation field — the server records ai_draft_created (prompt
  // version only, never draft text). Stripped from the patch below.
  aiApproved: z.boolean().optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `event:${id}`);
  if (limited) return limited;
  try {
    const event = await getEvent(id);
    if (!event) {
      // v2.4 (item 5): a host opening a dashboard link for an event
      // they already deleted hears that it was deleted (410), not a
      // bare 404 — the Dashboard renders the deleted screen from it.
      const tombstone = await getDeletedEvent(id);
      if (tombstone) return eventDeletedResponse(tombstone.eventName);
      return errorResponse("Event not found", 404);
    }
    await sweepExpiredHolds(id);
    const venue = await getVenue(event.venueId);
    // The map itself (tables + seats) is public — the guest invitation
    // shows it. Guest names, stats and the host flag are host-only:
    // without a valid host credential they are never in the response.
    // "Host" is the unified caller (v2.11): the owning account, the
    // secret link, the deputy, or demo explore.
    const caller = await resolveEventCaller(req, id);
    const host = caller.role !== null;
    return json({
      event: publicEvent(event),
      venue,
      tables: await listTablesWithSeats(id),
      seats: await listSeats(id),
      stats: host ? await eventStats(id) : null,
      guests: host ? await listGuests(id) : [],
      // v2.6: host-only extras — keep-apart rules, link-resend
      // requests and the deputy, for the dashboard. Never in the
      // public (non-host) response.
      keepApart: host ? await listKeepApart(id) : [],
      // v2.7: seating rules + their evaluation, host-only.
      seatingRules: host ? await listSeatingRules(id) : [],
      ruleWarnings: host ? await evaluateSeatingRules(id) : [],
      resends: host ? await listLinkResends(id) : [],
      deputy: host ? await getDeputy(id) : null,
      host,
      // Direction 3, stage 1 (D-AI7): the UI hides the AI button
      // from deputies; the /api/ai/write gate enforces it either way.
      callerRole: caller.role,
      layoutLocked: await isVenueLayoutLocked(id),
      // v2.5 (B): the door page needs to know a PIN is set (never the
      // PIN itself) so it can ask for it before any code works.
      doorPinSet: event.doorPin !== null,
      // Full-team round, Phase 2, door mode (design §7): Settings
      // needs to know the door has started — the mode-change lock.
      // Host-only, like the stats: the lock state is the host's
      // business, and the door view already shows arrivals itself.
      doorStarted: host ? await hasDoorCheckins(id) : false,
      // Whether the event has a host link at all (harmless to reveal —
      // the gate needs it to offer "create a host link" for legacy
      // events instead of "paste your link").
      hasHostSecret: await getHostSecretHash(id) !== null,
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `event:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, settingsSchema);
  if (!body.ok) return body.response;
  // Changing settings is a host action: no valid host credential, no change.
  const auth = await authorizeEvent(req, id, "settings", { mutating: true, forbiddenMessage: "This change needs the host link — open the dashboard from your host link and try again." });
  if (!auth.ok) return auth.response;
  // The door PIN is host-only inside settings (v2.11 matrix): a
  // deputy may change settings, but never the PIN that guards the door.
  if (body.data.doorPin !== undefined && auth.caller.role === "deputy") {
    return errorResponse("Only the host can change the door PIN.", 403);
  }
  try {
    const current = await getEvent(id);
    if (!current) return errorResponse("Event not found", 404);
    // v2.5 (A9): deleting a meal option guests already chose silently
    // removed them from the meal counts. Now the server refuses
    // unless the host confirmed with the count in front of them.
    if (body.data.mealOptions) {
      const removed = current.mealOptions.filter(
        (m) => !body.data.mealOptions!.includes(m),
      );
      if (removed.length > 0 && !body.data.confirmMealRemoval) {
        const counts = await mealBookingCounts(id);
        const affected = removed.filter((m) => (counts[m] ?? 0) > 0);
        if (affected.length > 0) {
          // Phase 3 (M5): the count is seats on a seated event and
          // guests on a seatless one (mealBookingCounts follows the
          // same rule) — the noun follows the count.
          const hasSeats = (await listTablesWithSeats(id)).length > 0;
          const unit = (n: number) =>
            hasSeats ? `seat${n === 1 ? "" : "s"}` : `guest${n === 1 ? "" : "s"}`;
          const detail = affected
            .map((m) => `${m}: ${counts[m]} ${unit(counts[m])}`)
            .join(", ");
          return errorResponse(
            `Guests already chose ${detail}. Deleting ${affected.length === 1 ? "this option" : "these options"} removes them from the meal counts — confirm to delete anyway.`,
            409,
          );
        }
      }
    }
    // v2.5 (A10): the response says whether the date moved, so the
    // Settings screen can show the time-change notice (who is told).
    const dateChanged =
      body.data.date !== undefined && body.data.date !== current.date;
    // Access slice 3: re-dating rules — free before consumption
    // inside the 12-month publish span; consumed/cancelled nights
    // refuse by name. Off = no read, exactly as today.
    if (dateChanged && body.data.date) {
      const redateGate = await gateRedate(id, body.data.date);
      if (redateGate) return redateGate;
    }
    // Door mode (full-team round, Phase 2, design §7): the response
    // says whether the mode moved and from what to what, so the
    // Settings screen can show the right notice BEFORE the host
    // saves again — name-list → QR: guests must re-open their link
    // for the QR (they are not told automatically); QR → name-list:
    // cards already issued still work, the QR still scans. The
    // Settings worker owns rendering these notices; this route only
    // reports the change, never sends anything to guests.
    const doorModeChanged =
      body.data.doorMode !== undefined && body.data.doorMode !== current.doorMode
        ? { from: current.doorMode, to: body.data.doorMode }
        : null;
    const { confirmMealRemoval: _confirm, numbersDeadline, aiApproved, ...patch } = body.data;
    // v2.7: the audit trail records WHO changed settings (host or
    // deputy), never the credential that proved it.
    const actor = auditActor(auth.caller);
    let event = await updateEventSettings(id, patch, actor);
    // Direction 3, stage 1: an approved AI draft is the auditable
    // act; generations that were discarded are telemetry only.
    if (aiApproved && auth.caller.role === "host") {
      await recordAudit(id, "ai_draft_created", "host", "write-v1");
    }
    // v2.6 (P1-4): moving the deadline names the confirmed guests
    // it affects, so Settings can warn specifically.
    let affectedGuests: { guestId: string; guestName: string }[] | undefined;
    if (numbersDeadline !== undefined) {
      const moved = await setNumbersDeadline(id, numbersDeadline, actor);
      event = moved.event;
      affectedGuests = moved.affected;
    }
    return json({ event: publicEvent(event), dateChanged, doorModeChanged, affectedGuests });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `event:${id}`);
  if (limited) return limited;
  // Existence first (the GET route already reveals it with a 404),
  // then the host gate: a missing event is 404, an existing event
  // without a valid secret is 403. An already-deleted event is 410 —
  // the tombstone outlives the event (v2.4, item 5).
  if (!await getEvent(id)) {
    const tombstone = await getDeletedEvent(id);
    if (tombstone) return eventDeletedResponse(tombstone.eventName);
    return errorResponse("Event not found", 404);
  }
  // Deleting is a HOST-ONLY action (v2.11 matrix): a deputy could
  // delete before this round; the matrix forbids it. The demo event
  // is deletable in explore mode (v2.2 — the demo caller is "host");
  // the seed re-creates it when it is missing.
  const auth = await authorizeEvent(req, id, "deleteEvent", { mutating: true, forbiddenMessage: "Deleting an event needs the host link — open the dashboard from your host link and try again." });
  if (!auth.ok) return auth.response;
  try {
    if (!await deleteEvent(id)) return errorResponse("Event not found", 404);
    return json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
