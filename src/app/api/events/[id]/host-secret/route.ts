import { NextRequest } from "next/server";
import {
  provisionHostSecretBodySchema as provisionSchema,
  regenerateHostSecretBodySchema as regenerateSchema,
} from "@/lib/shared/api-schemas/events";
import { verifyRecoveryCode } from "@/lib/host-recovery";
import { getEvent } from "@/features/events";
import {
  hostLink,
  isDemoEvent,
  provisionHostSecret,
  regenerateDemoHostSecret,
  regenerateHostSecret,
  regenerateHostSecretAsOwner,
  verifyHostSecret,
} from "@/lib/host-auth";
import { authorizeEvent } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { extractHostSecret } from "@/lib/sanitize";
import { accountAuthorityEnabled } from "@/lib/shared/account-authority-mode";
import { readLimitedBody } from "@/lib/upload-body";

/**
 * Host secret — provision and regenerate (v1.2, secret-link auth).
 *
 * POST: create a host secret for an event that has none (legacy events
 * created before v1.2). SECURITY A: provisioning requires PROOF OF
 * OWNERSHIP — the owning account session (CSRF on cookie auth), or
 * the legacy recovery code in the body, or demo explore. Knowing the
 * event id (public-link visible) proves nothing; the old route
 * provisioned to any unauthenticated caller while OpenAPI already
 * claimed host-only. An event with neither owner nor recovery code
 * cannot be proved and answers 403 (operator intervention). The raw
 * secret is returned ONCE — only its hash is stored. If the event
 * already has one, this answers 409: use PUT to regenerate instead.
 *
 * PUT: regenerate the secret. The CURRENT secret must be supplied
 * (?host= or body.hostSecret) — regenerating is itself a host action,
 * and it ends the old link immediately.
 */

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "authEvent", `host-secret:${id}`);
  if (limited) return limited;
  // Body is optional (owner-session callers send {} or nothing);
  // when present it must match the schema.
  // Hard-A: bounded read (was unbounded req.json()).
  const bounded = await readLimitedBody(req, 4 * 1024);
  if (!bounded.ok) return errorResponse("That request is too big.", 413);
  const raw = bounded.bytes.length === 0
    ? {}
    : (() => { try { return JSON.parse(new TextDecoder().decode(bounded.bytes)); } catch { return {}; } })();
  const body = provisionSchema.safeParse(raw ?? {});
  if (!body.success) {
    return errorResponse("The request was not valid.", 400, "VALIDATION_FAILED");
  }
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    // Slice 6: no new host secret is issued under account
    // authority — sign in; a legacy link claims, then retires.
    if (accountAuthorityEnabled() && !isDemoEvent(id)) {
      return errorResponse(
        "Management links are retired — sign in to your account to manage this event.",
        403, "FORBIDDEN",
      );
    }
    if (!isDemoEvent(id)) {
      const recoveryOk = body.data.recoveryCode
        ? await verifyRecoveryCode(id, body.data.recoveryCode)
        : false;
      if (!recoveryOk) {
        // Account owner only (deputy/stranger/nobody refused, CSRF
        // enforced for cookie auth by the middleware).
        const auth = await authorizeEvent(req, id, "regenerateSecret", {
          mutating: true,
          forbiddenMessage:
            "Creating a management link needs proof this event is yours — sign in as its owner or use the recovery code.",
        });
        if (!auth.ok) return auth.response;
        // authorizeEvent also passes a valid host secret, but an
        // event being provisioned has none — and a deputy secret
        // never passes regenerateSecret. Demo handled above.
        if (auth.caller.via !== "account") {
          return errorResponse(
            "Creating a management link needs proof this event is yours — sign in as its owner or use the recovery code.",
            403, "FORBIDDEN",
          );
        }
      }
    }
    const hostSecret = await provisionHostSecret(id);
    if (!hostSecret) {
      return errorResponse(
        "This event already has a management link — regenerate it from the dashboard instead.",
        409,
      );
    }
    return json(
      { hostSecret, hostLink: hostLink(req.nextUrl.origin, id, hostSecret) },
      201,
    );
  } catch (err) {
    return handleError(err);
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "authEvent", `host-secret:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, regenerateSchema);
  if (!body.ok) return body.response;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    // Slice 6: no new host secret is issued under account
    // authority — sign in; a legacy link claims, then retires.
    if (accountAuthorityEnabled() && !isDemoEvent(id)) {
      return errorResponse(
        "Management links are retired — sign in to your account to manage this event.",
        403, "FORBIDDEN",
      );
    }
    // Demo explore (v2.2): the demo is open to every visitor, so its
    // management link can be taken without a current secret — the link grants
    // nothing explore mode doesn't already give; it only puts a real
    // secret in the visitor's tab, which the "Reset demo" button needs.
    if (isDemoEvent(id)) {
      const hostSecret = await regenerateDemoHostSecret();
      return json({
        hostSecret,
        hostLink: hostLink(req.nextUrl.origin, id, hostSecret),
      });
    }
    const current =
      extractHostSecret(body.data.hostSecret) ||
      req.nextUrl.searchParams.get("host");
    // Secret-link caller: the current secret proves it (no CSRF —
    // the credential travels per-request, not as an ambient cookie).
    if (await verifyHostSecret(id, current)) {
      const hostSecret = await regenerateHostSecret(id, current);
      // CAS loser (a concurrent regeneration won): rejected, never
      // handed a dead secret.
      if (!hostSecret) return errorResponse("The management link was just regenerated — use the newest link.", 409, "HOST_SECRET_CONFLICT");
      return json({ hostSecret, hostLink: hostLink(req.nextUrl.origin, id, hostSecret) });
    }
    // Account owner (or nobody): the unified middleware decides,
    // with CSRF when the only credential is the session cookie.
    // An account owner never held the current secret, so the
    // regenerate runs through the owner path (no current check).
    const auth = await authorizeEvent(req, id, "regenerateSecret", { mutating: true, forbiddenMessage: "The current management link is not valid for this event — regeneration needs it." });
    if (!auth.ok) return auth.response;
    const hostSecret = await regenerateHostSecretAsOwner(id);
    if (!hostSecret) return errorResponse("The management link was just regenerated — use the newest link.", 409, "HOST_SECRET_CONFLICT");
    return json({ hostSecret, hostLink: hostLink(req.nextUrl.origin, id, hostSecret) });
  } catch (err) {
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
