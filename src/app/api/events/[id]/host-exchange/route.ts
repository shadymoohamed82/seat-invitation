import { NextRequest } from "next/server";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";
import { readLimitedBody } from "@/lib/upload-body";
import { isDemoEvent } from "@/lib/host-auth";
import { crossSiteOrigin } from "@/lib/auth-middleware";
import { getEventOwnerAccountId } from "@/lib/host-accounts";
import { accountAuthorityEnabled } from "@/lib/shared/account-authority-mode";
import {
  clearHostAccessCookies,
  exchangeHostSecret,
  hostAccessCsrfOk,
  hostAccessFromRequest,
  mintHostAccess,
  setHostAccessCookies,
} from "@/lib/host-access";

/**
 * Host-secret exchange: trade the `?host=` secret ONCE for an
 * HttpOnly cookie (src/lib/host-access.ts), so the secret leaves
 * the URL. Old secret links keep working — this route is where
 * they land. POST with `{ secret }` exchanges; POST with no secret
 * but a valid cookie renews it (CSRF double-submit required, it
 * is a cookie-auth mutation); DELETE clears the cookies (sign
 * this browser out). Regenerating the secret revokes every
 * outstanding cookie server-side. The secret is never echoed.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "authEvent", `host-exchange:${id}`);
  if (limited) return limited;
  // Login-CSRF / cookie fixation (maturity-A): this POST SETS the
  // host-access cookie, so a cross-site form carrying an attacker's
  // own secret must not plant it in the victim's browser — same
  // Origin defence as login/register/reset. Absent Origin
  // (non-browser) stays allowed; browsers always send it on POST.
  if (crossSiteOrigin(req)) {
    return errorResponse("That change could not be verified as coming from this page — reload and try again.", 403, "CSRF_FAILED");
  }
  try {
    if (isDemoEvent(id)) {
      return errorResponse("The demo needs no management link.", 400);
    }
    // Account authority: once an event belongs to an account, the
    // legacy secret/deputy is retired organizer authority — the
    // same rule resolveEventCaller applies. Without this, exchange
    // kept minting and renewing host-access cookies for a retired
    // secret (claimed before the flip, hash still live) even though
    // every gated route refused them. Legacy UNOWNED events keep
    // exchanging until claimed (safe transition).
    if (accountAuthorityEnabled() && (await getEventOwnerAccountId(id)) !== null) {
      return errorResponse("That management link is not valid for this event.", 403, "FORBIDDEN");
    }
    // Hard-A: bounded read (was unbounded req.json()); a real
    // host/deputy secret is a short token, never kilobytes.
    const bounded = await readLimitedBody(req, 4 * 1024);
    if (!bounded.ok) return errorResponse("That request is too big.", 413);
    const body = (bounded.bytes.length === 0
      ? {}
      : (() => { try { return JSON.parse(new TextDecoder().decode(bounded.bytes)); } catch { return {}; } })()
    ) as { secret?: unknown };
    const secret = typeof body.secret === "string" && body.secret.length <= 512
      ? body.secret : null;
    if (secret) {
      const exchanged = await exchangeHostSecret(id, secret);
      if (!exchanged) {
        return errorResponse("That management link is not valid for this event.", 403, "FORBIDDEN");
      }
      const res = json({ role: exchanged.role, expiresAt: exchanged.expiresAt });
      setHostAccessCookies(req, res, exchanged);
      return res;
    }
    // Renew: a still-valid cookie re-mints itself with a fresh
    // expiry. CSRF-checked like every cookie-auth mutation.
    const access = await hostAccessFromRequest(req, id);
    if (!access) {
      return errorResponse("That management link is not valid for this event.", 403, "FORBIDDEN");
    }
    if (!hostAccessCsrfOk(req, access)) {
      return errorResponse(
        "That change could not be verified as coming from this page — reload and try again.",
        403,
        "CSRF_FAILED",
      );
    }
    const minted = await mintHostAccess(id, access.role);
    if (!minted) {
      return errorResponse("That management link is not valid for this event.", 403, "FORBIDDEN");
    }
    const res = json({ role: access.role, expiresAt: minted.expiresAt });
    setHostAccessCookies(req, res, minted);
    return res;
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "authEvent", `host-exchange:${id}`);
  if (limited) return limited;
  // Logout-CSRF: clearing another browser's host cookie cross-site
  // is refused the same way (the renew path already double-submits).
  if (crossSiteOrigin(req)) {
    return errorResponse("That change could not be verified as coming from this page — reload and try again.", 403, "CSRF_FAILED");
  }
  const res = json({ ok: true });
  clearHostAccessCookies(req, res);
  return res;
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
