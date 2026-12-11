import { NextRequest } from "next/server";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import {
  getOrganizerProfile,
  organizerProfileInputSchema,
  upsertOrganizerProfile,
} from "@/features/organizer";

/**
 * Organizer profile (Phase 4, Direction 1+2, step O1 — migration 017).
 *
 * GET /api/organizer/profile — the signed-in host's own profile,
 * or `{ profile: null }` when no row exists yet ("no profile yet"
 * — the reader falls back to today's per-event values). Anonymous
 * gets 401; the response carries profile fields only, never the
 * account email.
 * PUT /api/organizer/profile — create or replace the signed-in
 * host's own profile (a PUT replaces the whole profile; an omitted
 * field reads as NULL). Cookie-auth mutation, so CSRF is required
 * (the reset-code route precedent). 201 on create, 200 on update.
 * POST answers 405 with the unified JSON shape (S-25).
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "read", "organizer-profile:get");
  if (limited) return limited;
  try {
    const auth = await requireAccount(req);
    if (!auth.ok) return auth.response;
    const profile = await getOrganizerProfile(auth.account.id);
    return json({ profile });
  } catch (err) {
    return handleError(err);
  }
}

export async function PUT(req: NextRequest) {
  const limited = await enforceRateLimit(req, "import", "organizer-profile:put");
  if (limited) return limited;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, organizerProfileInputSchema);
    if (!body.ok) return body.response;
    const { profile, created } = await upsertOrganizerProfile(auth.account.id, body.data);
    return json({ profile }, created ? 201 : 200);
  } catch (err) {
    return handleError(err);
  }
}

/**
 * S-25: a POST here is a wrong-method call, not a missing route.
 * Next.js answers a missing handler with a bare 405 and an empty
 * body, which a client parsing JSON reads as a SyntaxError. Answer
 * the unified { error, code } shape instead.
 */
export async function POST() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
