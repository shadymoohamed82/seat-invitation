import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  enforceRateLimit, errorResponse, handleError, json, parseBody,
} from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { getDb, nowIso, row, withTransaction } from "@/lib/db";
import { hostLink } from "@/lib/host-auth";
import { futureEventDateSchema, nameSchema } from "@/lib/sanitize";
import type { CreateEventBody } from "@/lib/shared/event-create-schema";
import {
  createEventInTransaction, finalizeEventCreation, getEvent, publicEvent,
} from "@/features/events";
import {
  hallConflicts, pinEventToHall, resolvePinnedSetup,
} from "@/features/halls";
import {
  accessLockMode, assertDraftSlotInTransaction, createGateEnforced,
  DraftLimitError, gateCreateEvent,
} from "@/features/access";
import { hallNotFound } from "../../schema";
import { setClientLabel } from "@/features/organizer";

/**
 * One-tap client night (Wave 3 Slice 3, design Idea 2): start an
 * event from a saved hall+setup. Composition lives at this route
 * (halls + events + access), never feature-to-feature.
 *
 * - The event PINS the setup version resolved here; later hall edits
 *   append versions and never move this night's tables.
 * - Calendar conflict = named warnings in the 201 body, never a
 *   block (warn-not-block; the sheet shows them before the tap too).
 * - Idempotency key: a double-tap replays the same event (200, no
 *   secret re-shown — the secret is shown once, by the first tap).
 * - Access lock: same create gate as POST /api/events (flag OFF
 *   today = no behaviour change; enforce later cannot be dodged
 *   through this door). Guest/door never see price/lock copy here.
 * - Client label (Slice 4 seam, wired at Wave 3 union merge): an
 *   optional clientLabel in the body is stored owner-scoped via
 *   setClientLabel after creation; it never rides guest/door
 *   payloads (its own table, migration 029).
 */
const schema = z.object({
  name: nameSchema,
  date: futureEventDateSchema,
  setupId: z.string().min(1).max(128).optional(),
  idempotencyKey: z.string().min(8).max(128),
  linkMode: z.enum(["private", "general"]).optional(),
  doorMode: z.enum(["qr", "name-list"]).optional(),
  pickMode: z.enum(["instant", "approval"]).optional(),
  clientLabel: z.string().trim().max(60).optional(),
});

async function replayEvent(key: string, ownerAccountId: string) {
  const db = await getDb();
  const found = row<{ event_id: string | null }>(await db.prepare(
    `SELECT event_id FROM hall_event_keys
     WHERE idempotency_key = ? AND owner_account_id = ?`,
  ).get(key, ownerAccountId));
  if (!found?.event_id) return null;
  return getEvent(found.event_id);
}

export async function POST(
  req: NextRequest, { params }: { params: Promise<{ id: string }> },
) {
  const limited = await enforceRateLimit(req, "import", "halls:events");
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, schema);
  if (!body.ok) return body.response;
  const { id: hallId } = await params;
  const ownerId = auth.account.id;
  try {
    const pinned = await resolvePinnedSetup(ownerId, hallId, body.data.setupId);
    if (!pinned) return errorResponse(hallNotFound, 404, "NOT_FOUND");
    const replay = await replayEvent(body.data.idempotencyKey, ownerId);
    if (replay) {
      return json({ event: publicEvent(replay), warnings: [], replayed: true });
    }
    const warnings = await hallConflicts(ownerId, hallId, body.data.date);
    const lockMode = accessLockMode();
    if (lockMode !== "off") {
      const gated = await gateCreateEvent(ownerId);
      if (gated) return gated;
    }
    const input: CreateEventBody = {
      name: body.data.name,
      date: body.data.date,
      customVenue: {
        name: pinned.hallName,
        layout: pinned.layout,
        theme: pinned.theme,
        photo: pinned.photo,
        ...(pinned.features ? { features: pinned.features } : {}),
      } as CreateEventBody["customVenue"],
      linkMode: body.data.linkMode ?? pinned.defaults.linkMode,
      doorMode: body.data.doorMode ?? pinned.defaults.doorMode,
      pickMode: body.data.pickMode ?? pinned.defaults.pickMode,
      mealOptions: pinned.defaults.mealOptions,
      mealOptionsAr: pinned.defaults.mealOptionsAr,
      saveToAccount: true,
    };
    let created;
    try {
      created = await withTransaction(async (tx) => {
        if (createGateEnforced(lockMode)) {
          await assertDraftSlotInTransaction(tx, ownerId);
        }
        // Claim the tap first: a concurrent double-tap loses on the
        // primary key and replays below instead of minting a twin.
        await tx.prepare(
          `INSERT INTO hall_event_keys
             (idempotency_key, owner_account_id, hall_id, event_id, created_at)
           VALUES (?, ?, ?, NULL, ?)`,
        ).run(body.data.idempotencyKey, ownerId, hallId, nowIso());
        const core = await createEventInTransaction(input, {
          saveAccount: { id: ownerId }, tx,
        });
        await pinEventToHall(core.event.id, hallId, pinned.versionId);
        await tx.prepare(
          `UPDATE hall_event_keys SET event_id = ? WHERE idempotency_key = ?`,
        ).run(core.event.id, body.data.idempotencyKey);
        return core;
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (/unique|duplicate/i.test(msg)) {
        const again = await replayEvent(body.data.idempotencyKey, ownerId);
        if (again) {
          return json({ event: publicEvent(again), warnings, replayed: true });
        }
      }
      throw err;
    }
    const { claimed, warning } = await finalizeEventCreation(created.event, {
      saveAccount: { id: ownerId },
    });
    // After finalize: the event's owner is set there, and
    // setClientLabel is owner-scoped.
    if (body.data.clientLabel) {
      await setClientLabel(ownerId, created.event.id, body.data.clientLabel);
    }
    return json(
      {
        event: publicEvent(created.event),
        hostSecret: created.hostSecret,
        recoveryCode: created.recoveryCode,
        hostLink: hostLink(req.nextUrl.origin, created.event.id, created.hostSecret),
        claimed,
        warnings,
        hall: { id: hallId, setupVersion: pinned.versionNo },
        ...(warning ? { warning } : {}),
      },
      201,
    );
  } catch (err) {
    if (err instanceof DraftLimitError) {
      return errorResponse(err.message, 403, err.code);
    }
    return handleError(err);
  }
}
