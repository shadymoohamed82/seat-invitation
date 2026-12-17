import { NextRequest } from "next/server";
import { duplicateEventBodySchema as duplicateSchema } from "@/lib/shared/api-schemas/events";
import { duplicateEventWithFilm } from "./duplicate-composition";
import { publicEvent } from "@/features/events";
import { hostLink } from "@/lib/host-auth";
import { authorizeEvent, checkCsrf, resolveAccountSession } from "@/lib/auth-middleware";
import {
  accessLockMode,
  createGateEnforced,
  gateCreateEvent,
  listUnpublishedDrafts,
} from "@/features/access";
import { claimEvent, getEventOwnerAccountId } from "@/lib/host-accounts";
import { deleteEvent } from "@/features/events";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { GuestCapError } from "@/lib/shared/guest-cap";
import { accountAuthorityEnabled } from "@/lib/shared/account-authority-mode";

/**
 * Duplicate an event (v1.4). Host-only: no valid host secret, no copy.
 * The body carries the NEW name and date (both required — a copy can
 * never go live with the old ones) and whether the guest list comes
 * along (names only, nobody booked).
 */

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `duplicate:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, duplicateSchema);
  if (!body.ok) return body.response;
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Duplicating needs the management link — open the dashboard from your management link and try again." });
  if (!auth.ok) return auth.response;
  // Access slice 2 + slice 5 staged flip: a duplicate is a NEW
  // draft (own pass to publish later), so account-to-create +
  // one-draft apply at full enforce; shadow and enforce-publish
  // only log the would-block. A secret-only grandfathered host
  // keeps their existing night untouched; the new event needs
  // an account (slice A §3.2). Off = no session read, as today.
  const lockMode = accessLockMode();
  // Account authority (default-on): a duplicate is a creation, so
  // the session matters even with the access lock off — a signed-in
  // organizer repeating the demo (or a legacy secret event) gets a
  // copy born owned by their account, never a fresh secret event.
  const session =
    lockMode === "off" && !accountAuthorityEnabled()
      ? null
      : await resolveAccountSession(req).catch(() => null);
  // RoundPerm: a team member or deputy duplicating the organizer's
  // night is doing the organizer's work — the copy belongs to the
  // EVENT OWNER and no host secret/recovery code is handed to the
  // helper. (Before: manage alone minted a copy whose secret the
  // member/deputy kept forever, surviving removal/revocation.)
  const helperCopy = auth.caller.role === "team" || auth.caller.role === "deputy";
  const sourceOwnerId = helperCopy ? await getEventOwnerAccountId(id) : null;
  if (auth.caller.role === "team" && !sourceOwnerId) {
    return errorResponse("Duplicating needs the event owner — ask them to repeat this night.", 403, "FORBIDDEN");
  }
  if (lockMode !== "off") {
    const gated = await gateCreateEvent(
      helperCopy && sourceOwnerId ? sourceOwnerId : session?.account.id ?? null);
    if (gated) return gated;
  }
  try {
    // Slice 6: an account caller's copy is born owned, no secret.
    const accountCopy = accountAuthorityEnabled() && auth.caller.via === "account";
    // Activate slice A: under account authority a duplicate must
    // never mint a fresh secret event — that was anonymous
    // creation through the side door (anonymous demo duplicate,
    // legacy-secret duplicate, deputy of an unowned event). A
    // signed-in caller takes the copy into their own account
    // (demo explore stays free; CREATING from it needs the
    // account); with no account and no event owner to claim for,
    // refuse ACCOUNT_REQUIRED and create nothing.
    const sessionCopy = accountAuthorityEnabled() && !accountCopy
      && !(helperCopy && sourceOwnerId !== null) && session !== null;
    if (accountAuthorityEnabled() && !accountCopy && !sessionCopy
        && !(helperCopy && sourceOwnerId !== null)) {
      return errorResponse(
        "Sign in to repeat this event — your account holds the copy.",
        403, "ACCOUNT_REQUIRED",
      );
    }
    // The copy is claimed through the ambient session cookie
    // while the event caller may be demo/secret (no CSRF pair
    // checked yet) — verify the pair explicitly, or a cross-site
    // POST could mint events into a signed-in organizer's account.
    if (sessionCopy && session && !(await checkCsrf(req, {
      role: "host", via: "account", accountId: session.account.id,
      accountEmail: session.account.email, sessionId: session.session.id,
      teamRole: null, hostAccess: null,
    }))) {
      return errorResponse(
        "That change could not be verified as coming from this page — reload and try again.",
        403, "CSRF_FAILED",
      );
    }
    const secretlessCopy = accountCopy || sessionCopy
      || (helperCopy && sourceOwnerId !== null);
    const dupInput = {
      name: body.data.name,
      date: body.data.date,
      withGuests: body.data.withGuests,
      inviteText: body.data.inviteText,
    };
    const { event, hostSecret, recoveryCode } = secretlessCopy
      ? await duplicateEventWithFilm(id, dupInput, { issueHostSecret: false })
      : await duplicateEventWithFilm(id, dupInput);
    // Slice D journey fix: an account organizer repeating their
    // night must find the copy in their own account list — flag-off
    // the copy was born unowned and stranded behind the returned
    // host secret (the losable link account-based access replaces).
    // Claim it for the owning account caller in every mode; the
    // secret is still issued flag-off exactly as before, and a
    // secret/deputy caller claims nothing.
    if (auth.caller.via === "account" && auth.caller.accountId) {
      await claimEvent(event.id, auth.caller.accountId);
    } else if (sessionCopy && session) {
      await claimEvent(event.id, session.account.id);
    } else if (helperCopy && sourceOwnerId) {
      await claimEvent(event.id, sourceOwnerId);
    }
    // The draft-slot re-check claims for the session account — only
    // a full host caller may claim their own copy that way; a
    // helper's copy is already the event owner's (above).
    if (createGateEnforced(lockMode) && session && !helperCopy) {
      // The copy is the account's draft: claim it, then re-check
      // the slot. Duplicate creation is multi-step (no single
      // transaction to hold the account lock), so a concurrent
      // create could have taken the slot meanwhile — the oldest
      // draft keeps it and this just-made copy is removed rather
      // than leaving a second draft behind.
      await claimEvent(event.id, session.account.id);
      const drafts = await listUnpublishedDrafts(session.account.id);
      if (drafts.length > 1 && drafts[0].eventId !== event.id) {
        await deleteEvent(event.id);
        return errorResponse(
          "You already have a private draft — open it to your guests, or finish it, before starting another.",
          403,
          "DRAFT_LIMIT",
        );
      }
    }
    // Like creation, the host secret is returned ONCE, with the event.
    return json(
      { event: publicEvent(event), hostSecret, recoveryCode, hostLink: hostSecret ? hostLink(req.nextUrl.origin, event.id, hostSecret) : null },
      201,
    );
  } catch (err) {
    if (err instanceof GuestCapError) return errorResponse(err.message, 403, err.code);
    return handleError(err);
  }
}

/**
 * S-25: a GET here is a wrong-method call, not a missing route.
 * Next.js answers a missing handler with a bare 405 and an empty
 * body, which a client parsing JSON reads as a SyntaxError. Answer
 * the unified { error, code } shape instead.
 */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
