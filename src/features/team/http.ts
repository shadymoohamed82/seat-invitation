/**
 * Team route plumbing (premium slice 3): the flag gate and the
 * TeamResult → HTTP mapping every /api/team route shares, so no
 * route invents its own shape. Flag off answers 404 (the Better
 * Auth staged precedent): the surface does not exist while off,
 * and nothing about workspaces leaks. Non-member = 404 (no
 * existence leak); a member without the role = 403.
 */
import type { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { teamWorkspacesEnabled } from "@/lib/shared/team-mode";

export function teamDisabledResponse(): NextResponse | null {
  return teamWorkspacesEnabled()
    ? null
    : errorResponse("Not found", 404, "NOT_FOUND");
}

type TeamFailure = { ok: false; reason: "disabled" | "not-found" | "forbidden" | "invalid" | "demo" | "unverified" };
export function teamErrorResponse(result: TeamFailure): NextResponse {
  switch (result.reason) {
    case "disabled":
    case "not-found":
      return errorResponse("Not found", 404, "NOT_FOUND");
    case "forbidden":
      return errorResponse("Your team role does not allow this.", 403, "FORBIDDEN");
    case "demo":
      return errorResponse("The demo event cannot join a team.", 400, "VALIDATION_FAILED");
    case "unverified":
      return errorResponse("Verify your email address before joining a team.", 403, "FORBIDDEN");
    case "invalid":
      return errorResponse("That team name is not valid.", 400, "VALIDATION_FAILED");
  }
}
