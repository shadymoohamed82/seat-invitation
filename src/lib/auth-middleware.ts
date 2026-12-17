/**
 * Unified host auth middleware (v2.11, architecture round Phase 3 —
 * proposal 2, step 3). ONE place resolves who the caller is for an
 * event and whether they may do the action — the per-route gating
 * duplication it replaces used to live in every host route
 * (isHostRequest / verifyHostSecret scattered across ~15 files,
 * each with its own idea of who counts as "host").
 *
 * WHO A CALLER CAN BE, in precedence order:
 * 1. demo explore — the demo event is open to any visitor (v2.2);
 *    role "host", via "demo".
 * 2. account owner — a valid session cookie whose account owns the
 *    event (events.owner_account_id); role "host", via "account".
 * 3. secret link — a valid per-event host secret (?host=); role
 *    "host", via "secret". Unchanged from v1.2.
 * 4. deputy — a valid per-event deputy secret; role "deputy", via
 *    "deputy". Unchanged from v2.6.
 * 5. team member — flag TEAM_WORKSPACES=on only: signed-in account
 *    in the event's workspace; role "team" + teamRole, gated by
 *    the deny-by-default team matrix (design §4). Flag off: never
 *    resolved, today's behaviour byte-for-byte.
 * 6. nobody — role null. The route answers 403.
 *
 * THE RBAC MATRIX (proposal 2, v1) — who may do what on an event:
 * - host (owner account, secret link, or demo explore): everything.
 * - deputy: dashboard, guests, settings (except deputy / secret /
 *   recovery), seating, duplicate, door. CANNOT delete the event,
 *   name/remove a deputy, regenerate the host secret, use recovery,
 *   or read the audit history. (Two tightenings vs the old
 *   isHostRequest behaviour, which let a deputy delete the event
 *   and read the audit trail: both are host-only by the matrix.)
 * - door: check-in only, event-scoped, entry-code credential —
 *   deliberately NOT gated here (see v1.4 §4: the offline outbox
 *   carries no secret; the entry code IS the credential).
 * - guest: own invitation only (token-scoped) — unchanged, not
 *   resolved here.
 *
 * CSRF (double-submit, per session): a mutation whose ONLY
 * credential is the session cookie must carry the CSRF token —
 * `si_csrf` cookie value in the `x-csrf-token` header, matching the
 * hash on the session row. Secret / deputy / demo callers never
 * need it: their credential is per-request (a query param the
 * browser does not send ambiently), so CSRF — which exploits
 * ambient cookie auth — does not apply to them. That is also why
 * the existing secret-link dashboard keeps working untouched: its
 * fetches carry no CSRF header, and they do not need one.
 *
 * Tenant isolation: an account that does not own the event and
 * holds no secret for it is nobody here — account A can never read
 * or modify account B's event (proved by the permission-matrix
 * tests, one route at a time, never by reading this file).
 */
import type { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "./api";
import { hostSecretFromRequest, isDemoEvent, verifyHostSecret } from "./host-auth";
import { verifyDeputySecret } from "./host-recovery";
import {
  CSRF_COOKIE,
  CSRF_HEADER,
  SESSION_COOKIE,
  verifyCsrfToken,
  verifySessionToken,
  type HostAccount,
  type HostSession,
} from "./host-accounts";
import { getEventOwnerAccountId } from "./host-accounts";
import { resolveBetterSession } from "./shared/better-session";
import { teamWorkspacesEnabled } from "./shared/team-mode";
import { canTeamEvent, type WorkspaceRole } from "./shared/team-permissions";
import { resolveTeamEventRole } from "./shared/team-event-role";
import { hostAccessCsrfOk, hostAccessFromRequest, type HostAccess } from "./host-access";
import { accountAuthorityEnabled } from "./shared/account-authority-mode";

export type EventRole = "host" | "deputy" | "team";

export interface EventCaller {
  role: EventRole | null;
  via: "account" | "secret" | "deputy" | "demo" | "team" | "host-cookie" | null;
  /** Verified host-access cookie when via === "host-cookie" (CSRF). */
  hostAccess: HostAccess | null;
  /** Workspace role when role === "team" (flag on only), else null. */
  teamRole: WorkspaceRole | null;
  accountId: string | null;
  accountEmail: string | null;
  /** The session id when via === "account" — needed for the CSRF check. */
  sessionId: string | null;
}

export const ANONYMOUS_CALLER: EventCaller = {
  role: null,
  via: null,
  accountId: null,
  accountEmail: null,
  sessionId: null,
  teamRole: null,
  hostAccess: null,
};

/**
 * Legacy session first, Better Auth session second (dual-read,
 * flag-gated inside resolveBetterSession — off = null, no DB read,
 * today's behaviour byte-for-byte).
 */
async function verifyAnySession(req: NextRequest) {
  const legacy = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (legacy) return legacy;
  return resolveBetterSession(req);
}

/**
 * Resolve the caller's role for one event. Reads the session cookie
 * first (an account owner never needs the secret link), then the
 * secret link, then the deputy secret. Demo explore short-circuits.
 */
export async function resolveEventCaller(
  req: NextRequest,
  eventId: string,
): Promise<EventCaller> {
  if (isDemoEvent(eventId)) {
    return { role: "host", via: "demo", accountId: null, accountEmail: null, sessionId: null, teamRole: null, hostAccess: null };
  }
  const verified = await verifyAnySession(req);
  {
    if (verified) {
      const owner = await getEventOwnerAccountId(eventId);
      if (owner !== null && owner === verified.account.id) {
        return {
          role: "host",
          via: "account",
          accountId: verified.account.id,
          accountEmail: verified.account.email,
          sessionId: verified.session.id,
          teamRole: null,
          hostAccess: null,
        };
      }
      // A signed-in account that does NOT own this event falls
      // through to the secret/deputy checks below — owning other
      // events grants nothing here (tenant isolation).
    }
  }
  // Slice 6 account authority: once an event belongs to an
  // account, secret/deputy/host-cookie stop being organizer
  // authority — account + team roles only. Legacy UNOWNED events
  // keep the secret path until claimed (safe transition).
  const secretRetired = accountAuthorityEnabled()
    && (await getEventOwnerAccountId(eventId)) !== null;
  const cookieAccess = secretRetired ? null : await hostAccessFromRequest(req, eventId);
  if (cookieAccess) {
    return {
      role: cookieAccess.role, via: "host-cookie",
      accountId: null, accountEmail: null, sessionId: null, teamRole: null,
      hostAccess: cookieAccess,
    };
  }
  if (!secretRetired && await verifyHostSecret(eventId, hostSecretFromRequest(req))) {
    return { role: "host", via: "secret", accountId: null, accountEmail: null, sessionId: null, teamRole: null, hostAccess: null };
  }
  if (!secretRetired && await verifyDeputySecret(eventId, hostSecretFromRequest(req))) {
    return { role: "deputy", via: "deputy", accountId: null, accountEmail: null, sessionId: null, teamRole: null, hostAccess: null };
  }
  // Team workspace member (premium slice 3, flag OFF default):
  // a signed-in account in the event's workspace. Last in
  // precedence — owner/secret/deputy keep today's meaning, and
  // flag-off this branch never runs (no DB read, zero change).
  if (verified && teamWorkspacesEnabled()) {
    const resolved = await resolveTeamEventRole(verified.account.id, eventId);
    // Workspace ownership is not event ownership: after a workspace
    // transfer the new workspace owner holds role "owner" over
    // events another account owns. The matrix's owner row carries
    // credential/destructive actions (delete, regenerate secret,
    // deputy, door PIN, audit) that belong to the EVENT owner
    // alone, so a non-event-owner workspace owner is capped at
    // admin here — manage/settings/export stay, takeover does not.
    const teamRole = resolved === "owner"
      && (await getEventOwnerAccountId(eventId)) !== verified.account.id
      ? "admin" as const
      : resolved;
    if (teamRole) {
      return {
        role: "team", via: "team",
        accountId: verified.account.id,
        accountEmail: verified.account.email,
        sessionId: verified.session.id,
        teamRole,
        hostAccess: null,
      };
    }
  }
  return ANONYMOUS_CALLER;
}

/** The RBAC matrix: which roles may do each event action. */
export type EventAction =
  | "view"
  | "manage"
  | "settings"
  | "deleteEvent"
  | "manageDeputy"
  | "regenerateSecret"
  | "viewAudit"
  | "export"
  | "ai";

export const EVENT_PERMISSIONS: Record<EventAction, ("host" | "deputy")[]> = {
  /** Read host data (dashboard payload, guests list, export). */
  view: ["host", "deputy"],
  /** Day-to-day host work: guests, assign, seating, rules, keep-apart, venue layout, duplicate, resends. */
  manage: ["host", "deputy"],
  /** Settings changes (door PIN is host-only — enforced in the route). */
  settings: ["host", "deputy"],
  /** Deleting the event — host only (deputy could do this before v2.11; the matrix forbids it). */
  deleteEvent: ["host"],
  /** Naming / revoking the deputy — host only. */
  manageDeputy: ["host"],
  /** Regenerating the host secret — host only. */
  regenerateSecret: ["host"],
  /** Reading the audit history — host only (deputy could do this before v2.11; the matrix forbids it). */
  viewAudit: ["host"],
  /** Guest-list CSV (phones + entry codes): host/deputy; team viewer never (team matrix). */
  export: ["host", "deputy"],
  /** AI writing assistant (Direction 3, stage 1, D-AI7): host only —
      deputies never spend the host's AI budget. */
  ai: ["host"],
};

export type Authorized = { ok: true; caller: EventCaller };
export type NotAuthorized = { ok: false; response: NextResponse };

/**
 * The CSRF check for a cookie-auth mutation: the `si_csrf` cookie
 * value must arrive again in the `x-csrf-token` header and match
 * the hash stored on the session row. True when the caller is NOT
 * cookie-authenticated (nothing ambient to forge) — the caller
 * decides that, this only checks the cookie case.
 */
/**
 * Hard-A login-CSRF defence for pre-auth credential POSTs
 * (login/register/reset): browsers always send Origin on a POST,
 * so a present-but-foreign Origin is a cross-site form/fetch and
 * refuses. Absent Origin (non-browser clients, tests) is allowed —
 * those callers hold no ambient cookie a forgery could ride.
 */
export function crossSiteOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== req.headers.get("host");
  } catch {
    return true;
  }
}

export async function checkCsrf(req: NextRequest, caller: EventCaller): Promise<boolean> {
  if (caller.via === "host-cookie") {
    return caller.hostAccess ? hostAccessCsrfOk(req, caller.hostAccess) : false;
  }
  if ((caller.via !== "account" && caller.via !== "team") || !caller.sessionId) return true;
  if (caller.sessionId.startsWith("ba:")) {
    // Better Auth session: no si_csrf pair exists, so mutations
    // require a same-origin Origin header (Better Auth's own CSRF
    // defence on its routes). Missing/foreign Origin refuses.
    const origin = req.headers.get("origin");
    if (!origin) return false;
    try {
      return new URL(origin).host === req.headers.get("host");
    } catch {
      return false;
    }
  }
  const cookieValue = req.cookies.get(CSRF_COOKIE)?.value ?? null;
  const headerValue = req.headers.get(CSRF_HEADER);
  if (!cookieValue || !headerValue || cookieValue !== headerValue) return false;
  return verifyCsrfToken(caller.sessionId, headerValue);
}

/**
 * Gate one event action. Returns the caller on success, or the
 * exact response the route must return (403 FORBIDDEN for no
 * access / wrong role, 403 CSRF_FAILED for a cookie-auth mutation
 * without a valid CSRF token). `mutating` marks cookie-auth
 * mutations; GETs never need CSRF.
 */
export async function authorizeEvent(
  req: NextRequest,
  eventId: string,
  action: EventAction,
  opts?: { mutating?: boolean; forbiddenMessage?: string },
): Promise<Authorized | NotAuthorized> {
  const caller = await resolveEventCaller(req, eventId);
  const allowed = caller.role === "team"
    ? canTeamEvent(caller.teamRole, action)
    : caller.role !== null && EVENT_PERMISSIONS[action].includes(caller.role);
  if (!allowed) {
    return {
      ok: false,
      response: errorResponse(
        opts?.forbiddenMessage ??
          "This needs the management link — open the dashboard from your management link and try again.",
        403,
        "FORBIDDEN",
      ),
    };
  }
  if (opts?.mutating && !(await checkCsrf(req, caller))) {
    return {
      ok: false,
      response: errorResponse(
        "That change could not be verified as coming from this page — reload and try again.",
        403,
        "CSRF_FAILED",
      ),
    };
  }
  return { ok: true, caller };
}

/** The audit actor for a resolved caller (never a credential). */
export function auditActor(caller: EventCaller): "host" | "deputy" | "team" {
  if (caller.role === "deputy") return "deputy";
  return caller.role === "team" ? "team" : "host";
}

/* ------------------------------------------------------------------ */
/* Account-only routes (no event): /api/auth/*, claim                 */
/* ------------------------------------------------------------------ */

export type AccountAuth =
  | { ok: true; account: HostAccount; session: HostSession }
  | { ok: false; response: NextResponse };

/**
 * Resolve the signed-in account from the session cookie, or 401.
 * With `mutating`, a cookie-auth mutation must also pass the CSRF
 * check (403 CSRF_FAILED). GETs pass mutating: false (default).
 */
export async function requireAccount(
  req: NextRequest,
  opts?: { mutating?: boolean },
): Promise<AccountAuth> {
  const verified = await verifyAnySession(req);
  if (!verified) {
    return {
      ok: false,
      response: errorResponse("Sign in to continue.", 401, "UNAUTHORIZED"),
    };
  }
  if (opts?.mutating) {
    const caller: EventCaller = {
      role: "host",
      via: "account",
      accountId: verified.account.id,
      accountEmail: verified.account.email,
      sessionId: verified.session.id,
      teamRole: null,
      hostAccess: null,
    };
    if (!(await checkCsrf(req, caller))) {
      return {
        ok: false,
        response: errorResponse(
          "That change could not be verified as coming from this page — reload and try again.",
          403,
          "CSRF_FAILED",
        ),
      };
    }
  }
  return { ok: true, account: verified.account, session: verified.session };
}

/**
 * The signed-in account, if any — null when anonymous or the
 * session is dead. No error: creation with saveToAccount=false and
 * public reads use this without gating.
 */
export async function resolveAccountSession(
  req: NextRequest,
): Promise<{ account: HostAccount; session: HostSession } | null> {
  return verifyAnySession(req);
}
