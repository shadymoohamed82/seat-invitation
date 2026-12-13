/**
 * POST /api/ai/create — the confirm endpoint (D-EC2 / D-EC10).
 *
 * The ONE gold tap on the proposal card calls this route, and
 * nothing else creates an event from the assistant: the chat
 * route never writes, the stream ending never writes, a chip tap
 * never writes, typing "yes" never writes.
 *
 * Order: signed-in host only (requireAccount, mutating — D-EC5;
 * anonymous / secret-link / demo / deputy callers get 401/403
 * here, never a created event) → `import` 10/min per account
 * (D-EC12, no new preset) → strict zod parse → full proposal
 * re-validation (the confirm gate is the authority; client
 * validation is cosmetic) → template ownership re-check →
 * idempotency claim + create in ONE transaction (O-EC.2) →
 * claim after commit (the form route's pattern) → best-effort
 * audit row `ai_event_created` (O-EC.4) + telemetry row
 * (action "create", event_id set).
 *
 * The response carries ONLY { eventId, eventName, date, time,
 * place, claimed, warning } — never the host secret, host link,
 * or recovery code (D-EC3). Date/time/place are copied from the
 * created record, never from the proposal text.
 *
 * Idempotency (O-EC.2): the client sends the proposal's
 * server-minted UUID key. The key is claimed (INSERT … ON
 * CONFLICT DO NOTHING) and the event id stamped on it inside
 * the SAME transaction as the create, so a double tap — or a
 * retry after a dropped response — replays the SAME event
 * (HTTP 200) instead of creating a second one. A create that
 * fails rolls the key claim back with it, so a retry stays
 * possible. Keys are account-scoped (account_id + key) and live
 * in the shared DB, so they survive serverless instances.
 * B1: a key is only honoured when it was MINTED for this
 * account at proposal emission (`recordMintedCreateKey`, called
 * by the chat route when the card renders). A forged UUID, or
 * another account's key, has no mint row here and is 400
 * VALIDATION_FAILED — never followed, never a fresh event.
 *
 * Confirm is NOT an AI call: no model claim, no budget count,
 * telemetry model "none", prompt version "create-v1".
 */
import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import {
  assertDraftSlotInTransaction,
  DraftLimitError,
  gateCreateEvent,
} from "@/features/access";
import { getDb, nowIso, withTransaction } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { getEvent } from "@/features/events";
import { getVenue } from "@/features/seating";
import {
  createEventInTransaction,
  finalizeEventCreation,
} from "@/features/events";
import {
  createProposalSchema,
  loadOwnedTemplate,
  proposalToCreateInput,
  scopeHashFor,
  templateCreateFields,
  validateCreateProposal,
  writeAiTelemetry,
} from "@/features/ai";

const createBodySchema = z
  .object({
    proposal: createProposalSchema,
    idempotencyKey: z.string().uuid(),
  })
  .strict();

export async function POST(req: NextRequest) {
  const started = Date.now();
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const account = auth.account;

    const limited = await enforceRateLimit(req, "import", `ai-create:${account.id}`);
    if (limited) return limited;

    const body = await parseBody(req, createBodySchema);
    if (!body.ok) return body.response;
    const { proposal, idempotencyKey } = body.data;

    const validated = await validateCreateProposal(proposal);
    if (!validated.ok) {
      return errorResponse(
        "That proposal is missing something — fix the row and try again.",
        400,
        "VALIDATION_FAILED",
      );
    }
    const validProposal = validated.proposal;

    // Template extras ride only when the template is still the
    // caller's own (ownership re-checked server-side, D-EC9).
    // A templateId that is not owned is a tampered proposal.
    let templateFields: Parameters<typeof proposalToCreateInput>[1] = {};
    if (validProposal.templateId) {
      const snapshot = await loadOwnedTemplate(validProposal.templateId, account.id);
      if (!snapshot) {
        return errorResponse(
          "That proposal is missing something — fix the row and try again.",
          400,
          "VALIDATION_FAILED",
        );
      }
      templateFields = templateCreateFields(snapshot);
    }

    // Access slice 2: AI creation makes a draft, so the
    // one-draft limit applies (account already required above).
    // Shadow logs the would-block; the authoritative check runs
    // inside the claim transaction below, on the non-replay path
    // only — an idempotent replay answers its existing draft.
    const gated = await gateCreateEvent(account.id);
    if (gated) {
      // A replay must not be refused for the draft it created:
      // only refuse when this key has not already made an event.
      const prior = (await (await getDb())
        .prepare(
          `SELECT event_id FROM ai_create_keys WHERE account_id = ? AND idempotency_key = ?`,
        )
        .get(account.id, idempotencyKey)) as { event_id: string | null } | undefined;
      if (!prior?.event_id) return gated;
    }

    const input = proposalToCreateInput(validProposal, templateFields);

    // B1 — the key must have been minted for THIS account at
    // proposal emission. A forged UUID, or another account's key
    // replayed here, has no mint row and is 400 (treated as
    // missing, research-isolation §6.3.3) — never followed, never
    // a fresh event. Checked before the claim transaction, so an
    // unminted key claims nothing.
    const minted = (await (await getDb())
      .prepare(
        `SELECT event_id FROM ai_create_keys WHERE account_id = ? AND idempotency_key = ?`,
      )
      .get(account.id, idempotencyKey)) as { event_id: string | null } | undefined;
    if (!minted) {
      return errorResponse(
        "That proposal is missing something — fix the row and try again.",
        400,
        "VALIDATION_FAILED",
      );
    }

    // Claim + create + stamp, atomically. A replay (the key
    // already carries an event id) returns the SAME event.
    const outcome = await withTransaction(async (tx) => {
      await tx
        .prepare(
          `INSERT INTO ai_create_keys (account_id, idempotency_key, event_id, created_at)
           VALUES (?, ?, NULL, ?)
           ON CONFLICT (account_id, idempotency_key) DO NOTHING`,
        )
        .run(account.id, idempotencyKey, nowIso());
      const claimed = await tx
        .prepare(
          `SELECT event_id FROM ai_create_keys WHERE account_id = ? AND idempotency_key = ?`,
        )
        .get(account.id, idempotencyKey);
      const existingId =
        claimed && typeof claimed.event_id === "string" ? claimed.event_id : null;
      if (existingId) {
        const existing = await getEvent(existingId);
        if (!existing) {
          // The key says created but the event row is gone —
          // refuse rather than invent a second event.
          throw new Error("ai_create_keys points at a missing event");
        }
        return { event: existing, replay: true as const };
      }
      await assertDraftSlotInTransaction(tx, account.id);
      const created = await createEventInTransaction(input, {
        saveAccount: account,
        tx,
      });
      await tx
        .prepare(
          `UPDATE ai_create_keys SET event_id = ? WHERE account_id = ? AND idempotency_key = ?`,
        )
        .run(created.event.id, account.id, idempotencyKey);
      return { event: created.event, replay: false as const };
    });

    let claimed = true;
    let warning: string | undefined;
    if (!outcome.replay) {
      // Claim after commit, the form route's pattern: a claim
      // failure must not roll the event back, and never invents
      // a second event on retry (the key already stamps it).
      const finalised = await finalizeEventCreation(outcome.event, {
        saveAccount: account,
      });
      claimed = finalised.claimed;
      warning = finalised.warning;
      try {
        await recordAudit(outcome.event.id, "ai_event_created", "host", "create-v1");
      } catch {
        // Best-effort only — the event is created either way.
      }
    }

    const venue = outcome.event.venueId
      ? await getVenue(outcome.event.venueId)
      : undefined;
    const payload = {
      eventId: outcome.event.id,
      eventName: outcome.event.name,
      date: outcome.event.date,
      time: outcome.event.date.slice(11, 16),
      place: venue?.name ?? null,
      claimed,
      ...(warning ? { warning } : {}),
    };

    // Telemetry is the creation's receipt: one row per event
    // created, never one per replay tap.
    if (!outcome.replay) {
      await writeAiTelemetry({
        stage: "event-create",
        scope: {
          kind: "account",
          eventId: null,
          accountId: account.id,
          via: "account",
          scopeHash: scopeHashFor("account", account.id),
        },
        eventId: outcome.event.id,
        action: "create",
        model: "none",
        promptVersion: "create-v1",
        inputChars: JSON.stringify(body.data).length,
        outputChars: 0,
        sourcesCount: 0,
        latencyMs: Date.now() - started,
      });
    }

    return json(payload, outcome.replay ? 200 : 201);
  } catch (err) {
    if (err instanceof DraftLimitError) {
      return errorResponse(err.message, 403, err.code);
    }
    return handleError(err);
  }
}
