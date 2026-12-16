/**
 * Counts-report access — one decision for the report page, through
 * the unified event caller (auth-middleware) instead of a page-local
 * owner/secret/deputy check.
 *
 * Product call (check4 open item, closed check5 slice C): the report
 * payload is aggregate counts only (countsReport — no guest names,
 * phones, tokens, entry codes or notes by construction), so every
 * caller who may "view" the event may read it: host (owner account,
 * secret, host cookie, demo), deputy, and every team role including
 * viewer. A viewer observes the numbers; there is no guest-level
 * field in the payload to redact.
 *
 * Routing through resolveEventCaller also keeps the states honest:
 * Better Auth owners and host-cookie callers are recognised, team
 * membership is read per request (revocation bites next request),
 * flag-off team access stays denied, and a retired secret/deputy
 * (account authority on, owned event) stops working here exactly as
 * it does on the API — the old page check let it through.
 */
import { NextRequest } from "next/server";
import {
  EVENT_PERMISSIONS,
  resolveEventCaller,
  type EventRole,
} from "./auth-middleware";
import { canTeamEvent, type WorkspaceRole } from "./shared/team-permissions";
import { isTeamViewer } from "./shared/viewer-guest";

export interface ReportAccess {
  allowed: boolean;
  /** Team viewer: counts only, role chip shown on the page. */
  viewerOnly: boolean;
  role: EventRole | null;
  teamRole: WorkspaceRole | null;
}

export async function resolveReportAccess(
  eventId: string,
  opts: { cookieHeader?: string | null; hostSecret?: string | null },
): Promise<ReportAccess> {
  const url = new URL(`http://internal/events/${encodeURIComponent(eventId)}/report`);
  if (opts.hostSecret) url.searchParams.set("host", opts.hostSecret);
  const req = new NextRequest(url, {
    headers: opts.cookieHeader ? { cookie: opts.cookieHeader } : undefined,
  });
  const caller = await resolveEventCaller(req, eventId);
  const allowed = caller.role === "team"
    ? canTeamEvent(caller.teamRole, "view")
    : caller.role !== null && EVENT_PERMISSIONS.view.includes(caller.role);
  return {
    allowed,
    viewerOnly: isTeamViewer(caller.role, caller.teamRole),
    role: caller.role,
    teamRole: caller.teamRole,
  };
}
