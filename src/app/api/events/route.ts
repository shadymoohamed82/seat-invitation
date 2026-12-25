import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { getEvent, listVisibleEvents, publicEvent } from "@/features/events";
import { hostLink } from "@/lib/host-auth";
import { claimEvent, getEventOwnerAccountId } from "@/lib/host-accounts";
import { requireAccount, resolveAccountSession } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
// Direction 3, event creation (D-EC10): the create schema + the
// transactional core live in the shared module — this route is the
// thin HTTP shell (rate limit, body parse, 201 body). The AI
// confirm route calls the same functions; no second create path.
import { AccountRequiredForCreationError, executeEventCreation } from "@/features/events";
import { createSchema, isRetiredVenueId } from "@/lib/shared/event-create-schema";
import { getVenue } from "@/features/seating";
// Access-control slice 2 (account-to-create) + slice 5 staged
// flip: behind ACCESS_LOCK_MODE — off = env check only, zero
// change; shadow AND enforce-publish = log would-blocks, create
// exactly as today; enforce = anonymous creation refused
// ACCOUNT_REQUIRED, second unpublished draft refused DRAFT_LIMIT.
import {
  accessLockMode,
  assertDraftSlotInTransaction,
  createGateEnforced,
  DraftLimitError,
  gateCreateEvent,
} from "@/features/access";
import { getDb, lockOperationId, withTransaction } from "@/lib/db";
import { accountAuthorityEnabled } from "@/lib/shared/account-authority-mode";

export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "read", "events");
  if (limited) return limited;
  try {
    // P0-1 (Wave 5): the list is SCOPED, never all events. The rule
    // lives in listVisibleEvents (events.ts): anonymous sees the
    // demo only; a signed-in account sees the demo + its own events.
    // resolveAccountSession — not requireAccount — is the right
    // resolver here: requireAccount answers 401 with no session,
    // but an anonymous caller must still get the demo (200), not an
    // error. A dead session token resolves to null, i.e. anonymous.
    // A host secret (?host=) is deliberately NOT read here: a
    // secret link opens its own event through its own route and
    // must never expand this list.
    const session = await resolveAccountSession(req);
    return json({ events: await listVisibleEvents(session?.account.id ?? null) });
  } catch (err) {
    return handleError(err);
  }
}

/**
 * Studio publish idempotency (migration 054, the 053 pattern):
 * the Studio draft's id arrives as studioOperationId; only its
 * account-scoped sha256 is stored, on the event row, stamped
 * inside the creation transaction. A retry — partial save, lost
 * response, closed tab — replays the original occasion with
 * replayed:true and NO secrets re-issued (account-owned events
 * are secretless under account authority anyway). The account
 * is inside the hash, so another account can never replay or
 * claim this occasion; the owner assert below is belt-and-braces
 * against a key stamped by any future path. The draft id is not
 * a credential and is accepted on no read/guest route.
 */
const studioOperationKey = (accountId: string, operationId: string): string =>
  createHash("sha256")
    .update(`studio-create\0${accountId}\0${operationId}`)
    .digest("hex");

async function studioReplayResponse(key: string, accountId: string) {
  const db = await getDb();
  const found = await db
    .prepare(
      `SELECT id, owner_account_id FROM events WHERE studio_operation_key = ?`,
    )
    .get(key);
  if (!found) return null;
  const eventId = String(found.id);
  const owner = (found.owner_account_id as string | null) ?? null;
  if (owner !== null && owner !== accountId) {
    return errorResponse(
      "This draft was already used for another occasion — start a new draft and try again.",
      409,
      "CONFLICT",
    );
  }
  // First create's claim may have failed post-commit (claimed:
  // false then). Replay re-attempts the claim for the SAME
  // account and reports truthfully; it never re-claims for
  // anyone else and never re-audits a claim that already landed
  // (claimEvent's conditional UPDATE is the guard).
  let claimed = owner === accountId;
  let warning: string | undefined;
  if (!claimed) {
    try {
      const result = await claimEvent(eventId, accountId);
      claimed = result.outcome === "claimed" || result.outcome === "already_mine";
    } catch {
      claimed = (await getEventOwnerAccountId(eventId).catch(() => null)) === accountId;
    }
    if (!claimed) {
      warning =
        "The event was created but could not be saved to your account — contact support before sharing it.";
    }
  }
  const event = await getEvent(eventId);
  if (!event) return errorResponse("Event not found", 404);
  return json(
    {
      event: publicEvent(event),
      hostSecret: null,
      recoveryCode: null,
      hostLink: null,
      claimed,
      replayed: true,
      ...(warning ? { warning } : {}),
    },
    201,
  );
}

function isStudioKeyUniqueViolation(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /studio_operation_key|idx_events_studio_op/.test(message)
    && /unique|duplicate/i.test(message);
}

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "import", "events");
  if (limited) return limited;
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;
  // v2.23: the Summit Hall (cinema rows) and the Theatre Hall were
  // retired from the options — no picker offers them, and no NEW
  // event may be created on one. The check is on the id itself, so
  // it refuses on a fresh database (where the row was never seeded
  // and the lookup below would otherwise answer 404) and on an old
  // database that still holds the row (where it would otherwise
  // answer 201). Existing events and duplicates are untouched —
  // they go through the service layer, not this route.
  if (body.data.venueId && isRetiredVenueId(body.data.venueId)) {
    return errorResponse(
      "That hall is no longer offered — pick one of the current halls.",
      400,
      "VALIDATION_FAILED",
    );
  }
  // Tenant isolation: a raw venueId is a BUILT-IN hall only — the
  // same rule the pickers (listBuiltInVenues) and the AI create
  // gate (isBuiltInVenueId) already state. getVenue returns any
  // row, including another organizer's custom hall, whose
  // name/layout/photo would then ride this event's guest payload;
  // venues carry no owner, so a custom id can never be proved
  // "mine" here. An organizer's own custom hall enters as a
  // customVenue snapshot, via the owner-scoped saved-halls route,
  // or carried by Duplicate — never as a raw id. Refused with the
  // same 404 as an unknown id: no existence oracle. Route layer
  // only, like the retired guard above — the service layer keeps
  // building on custom venues for Duplicate/customVenue.
  if (body.data.venueId) {
    const venue = await getVenue(body.data.venueId);
    if (venue?.isCustom) return errorResponse("Venue not found", 404);
  }
  // Saving to an account needs the account first (and the CSRF
  // token, since it is a cookie-auth mutation) — checked BEFORE
  // creating anything, so a failed save never leaves an orphan event.
  let saveAccount: { id: string } | null = null;
  if (body.data.saveToAccount) {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) {
      // A studio operation without an account is refused with
      // the named ACCOUNT_REQUIRED (never an unowned replayable
      // event); every other save keeps requireAccount's answer.
      return body.data.studioOperationId && auth.response.status === 401
        ? errorResponse(
            "Sign in to create your event — your account holds all your events.",
            403, "ACCOUNT_REQUIRED",
          )
        : auth.response;
    }
    saveAccount = auth.account;
  }
  // Account authority (default-on): the account is the front
  // door. A signed-in organizer's event is always born owned
  // (no secret issued); anonymous creation is refused — there is
  // no losable link to fall back on. Explicit off = rollback.
  if (accountAuthorityEnabled() && !saveAccount) {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) {
      return errorResponse(
        "Sign in to create your event — your account holds all your events.",
        403, "ACCOUNT_REQUIRED",
      );
    }
    saveAccount = auth.account;
  }
  // Studio operation: an account is mandatory — never mint an
  // unowned replayable event. The Studio always sends
  // saveToAccount, so this only fires for a caller that sent an
  // operation id without an account; anonymous is refused with
  // the existing ACCOUNT_REQUIRED, a CSRF failure keeps its own
  // truthful code.
  let studioKey: string | null = null;
  if (body.data.studioOperationId) {
    if (!saveAccount) {
      const auth = await requireAccount(req, { mutating: true });
      if (!auth.ok) {
        return auth.response.status === 401
          ? errorResponse(
              "Sign in to create your event — your account holds all your events.",
              403, "ACCOUNT_REQUIRED",
            )
          : auth.response;
      }
      saveAccount = auth.account;
    }
    studioKey = studioOperationKey(saveAccount.id, body.data.studioOperationId);
    // Replay check BEFORE the draft-limit gate below: a
    // legitimate resume under enforce mode must get its own
    // occasion back, not DRAFT_LIMIT for the draft it already
    // holds. The in-transaction re-check further down closes
    // the concurrent double-POST race this read cannot.
    const replay = await studioReplayResponse(studioKey, saveAccount.id);
    if (replay) return replay;
  }
  const lockMode = accessLockMode();
  if (lockMode !== "off") {
    // The draft belongs to an account: under enforce, a signed-in
    // host's create is claimed to their account even when the form
    // did not ask to save it (an unowned draft would dodge the
    // one-draft limit). Cookie-auth mutation, so CSRF applies.
    let gateAccountId = saveAccount?.id ?? null;
    if (!saveAccount) {
      const session = await resolveAccountSession(req).catch(() => null);
      if (session && createGateEnforced(lockMode)) {
        const auth = await requireAccount(req, { mutating: true });
        if (!auth.ok) return auth.response;
        saveAccount = auth.account;
        gateAccountId = saveAccount.id;
      } else if (session) {
        // Shadow / enforce-publish: name the account in the
        // would-block log only — creation itself stays exactly
        // as today (unclaimed).
        gateAccountId = session.account.id;
      }
    }
    // Shadow logs the would-block and returns null; enforce
    // refuses anonymous / second-draft with the named code. The
    // register wall (screens slice) preserves the form intent —
    // this refusal creates nothing, so nothing is lost.
    const gated = await gateCreateEvent(gateAccountId);
    if (gated) return gated;
    if (createGateEnforced(lockMode) && saveAccount) {
      // Per-account draft-creation rate limit on top of the
      // per-IP import preset (slice A §5.4).
      const accountLimited = await enforceRateLimit(
        req, "import", `events-create:${saveAccount.id}`,
      );
      if (accountLimited) return accountLimited;
    }
  }
  try {
    // The one create path (features/events/creation-orchestration.ts): one
    // transaction (custom venue + event + tables/seats + host
    // secret + recovery code), then the post-commit finalisation
    // (best-effort ai_draft_created audit + optional account
    // claim). The host secret is returned ONCE, with the event.
    // The host must save the link now — only its hash is stored
    // (see host-auth.ts). v2.6 (P0-1): the recovery code rides
    // with it, also shown once — it is the host's way back in
    // when the link is lost.
    // Studio operation: lock, re-check, create and stamp the
    // key in ONE transaction — a crash between create and stamp
    // would reopen the exact duplicate window this closes. The
    // advisory lock serialises concurrent double-POSTs of the
    // same draft (SQLite BEGIN IMMEDIATE already does); the
    // unique index is the backstop, and its violation re-reads
    // and replays instead of answering 500. The draft-slot
    // assertion runs only on the create side of the re-check,
    // so the race loser replays rather than hitting DRAFT_LIMIT
    // for its own occasion.
    if (studioKey && saveAccount) {
      const account = saveAccount;
      const key = studioKey;
      type StudioOutcome =
        | { replay: true }
        | { created: Awaited<ReturnType<typeof executeEventCreation>> };
      let outcome: StudioOutcome;
      try {
        outcome = await withTransaction(async (tx): Promise<StudioOutcome> => {
          await lockOperationId(tx, `studio-create:${key}`);
          const existing = await tx
            .prepare(`SELECT id FROM events WHERE studio_operation_key = ?`)
            .get(key);
          if (existing) return { replay: true };
          if (createGateEnforced(lockMode)) {
            await assertDraftSlotInTransaction(tx, account.id);
          }
          const created = await executeEventCreation(body.data, {
            saveAccount: account,
            joinTransaction: true,
          });
          await tx
            .prepare(`UPDATE events SET studio_operation_key = ? WHERE id = ?`)
            .run(key, created.event.id);
          return { created };
        });
      } catch (err) {
        if (isStudioKeyUniqueViolation(err)) {
          const replay = await studioReplayResponse(key, account.id);
          if (replay) return replay;
        }
        throw err;
      }
      if ("replay" in outcome) {
        const replay = await studioReplayResponse(key, account.id);
        if (replay) return replay;
        // The row vanished between lock and re-read (deleted
        // occasion): say so plainly instead of minting a new
        // one under a spent operation id.
        return errorResponse("Event not found", 404);
      }
      const { event, hostSecret, recoveryCode, claimed, warning } = outcome.created;
      return json(
        {
          event: publicEvent(event),
          hostSecret,
          recoveryCode,
          hostLink: hostSecret ? hostLink(req.nextUrl.origin, event.id, hostSecret) : null,
          claimed,
          replayed: false,
          ...(warning ? { warning } : {}),
        },
        201,
      );
    }
    // Enforce: creation runs inside a transaction holding the
    // account row lock, so the one-draft check and the ownership
    // claim are atomic against a concurrent create (exactly one
    // draft wins; the loser rolls back and answers DRAFT_LIMIT).
    const created =
      createGateEnforced(lockMode) && saveAccount
        ? await withTransaction(async (tx) => {
            await assertDraftSlotInTransaction(tx, saveAccount.id);
            return executeEventCreation(body.data, {
              saveAccount,
              joinTransaction: true,
            });
          })
        : await executeEventCreation(body.data, { saveAccount });
    const { event, hostSecret, recoveryCode, claimed, warning } = created;
    return json(
      {
        event: publicEvent(event),
        hostSecret,
        recoveryCode,
        hostLink: hostSecret ? hostLink(req.nextUrl.origin, event.id, hostSecret) : null,
        claimed,
        ...(warning ? { warning } : {}),
      },
      201,
    );
  } catch (err) {
    if (err instanceof DraftLimitError) {
      return errorResponse(err.message, 403, err.code);
    }
    if (err instanceof AccountRequiredForCreationError) {
      return errorResponse(err.message, 403, err.code);
    }
    return handleError(err);
  }
}
