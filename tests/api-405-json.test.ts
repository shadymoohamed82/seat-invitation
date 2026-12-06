/**
 * S-25 (X10): a GET on a route that has no GET handler must answer
 * 405 with the unified JSON shape { error, code }, not Next.js's
 * bare 405 with an empty body (a client parsing JSON reads that as
 * a bare SyntaxError). Covers the named route
 * GET /api/events/[id]/guests plus every other route that had no
 * GET handler at head c533b047.
 *
 * Two entries were already JSON 405 at that head and are covered
 * here as verify-only, not built: /api/events/[id]/venue-layout
 * and /api/invite/resend. /api/venues/[id]/photo has NO entry: it
 * serves the photo with a real GET at this head (S-15 landed), so
 * a 405 stub there would be wrong.
 * /api/templates/* has no entry: the templates routes do not exist
 * at this head (template library not landed).
 *
 * UPDATE (template library, migration 015): the library HAS landed
 * since — GET /api/templates/[id]/apply has a 405 stub and joins
 * ALL_GETS below. The collection route has a real GET (list) and
 * the [id] route a real GET (one template), so neither belongs here.
 * POST /api/templates/[id] also has a 405 stub; it is pinned in
 * tests/templates.test.ts with the rest of the template routes.
 *
 * The handlers take no arguments, so they are called with no
 * request — the 405 does not depend on the path, the event, or any
 * auth state.
 */
import { describe, expect, it } from "vitest";
import { GET as guestsGet } from "@/app/api/events/[id]/guests/route";
import { GET as loginGet } from "@/app/api/auth/login/route";
import { GET as logoutGet } from "@/app/api/auth/logout/route";
import { GET as registerGet } from "@/app/api/auth/register/route";
import { GET as resetCodeGet } from "@/app/api/auth/reset-code/route";
import { GET as resetGet } from "@/app/api/auth/reset/route";
import { GET as sessionGet } from "@/app/api/auth/sessions/[id]/route";
import { GET as checkinManualGet } from "@/app/api/checkin/manual/route";
import { GET as checkinGet } from "@/app/api/checkin/route";
import { GET as checkinSyncGet } from "@/app/api/checkin/sync/route";
import { GET as assignGet } from "@/app/api/events/[id]/assign/route";
import { GET as claimGet } from "@/app/api/events/[id]/claim/route";
import { GET as duplicateGet } from "@/app/api/events/[id]/duplicate/route";
import { GET as guestByIdGet } from "@/app/api/events/[id]/guests/[guestId]/route";
import { GET as hostSecretGet } from "@/app/api/events/[id]/host-secret/route";
import { GET as recoverGet } from "@/app/api/events/[id]/recover/route";
import { GET as changeGet } from "@/app/api/invite/[token]/change/route";
import { GET as confirmGet } from "@/app/api/invite/[token]/confirm/route";
import { GET as declineGet } from "@/app/api/invite/[token]/decline/route";
import { GET as holdGet } from "@/app/api/invite/[token]/hold/route";
import { GET as rejoinGet } from "@/app/api/invite/[token]/rejoin/route";
import { GET as generalOpenGet } from "@/app/api/invite/general/[eventId]/open/route";
import { GET as generalGet } from "@/app/api/invite/general/[eventId]/route";
import { GET as resendGet } from "@/app/api/invite/resend/route";
import { GET as venueLayoutGet } from "@/app/api/events/[id]/venue-layout/route";
import { GET as visionGet } from "@/app/api/venues/vision/route";
import { GET as templateApplyGet } from "@/app/api/templates/[id]/apply/route";

const ALL_GETS: Array<[string, () => Promise<Response>]> = [
  ["GET /api/events/[id]/guests", guestsGet],
  ["GET /api/auth/login", loginGet],
  ["GET /api/auth/logout", logoutGet],
  ["GET /api/auth/register", registerGet],
  ["GET /api/auth/reset-code", resetCodeGet],
  ["GET /api/auth/reset", resetGet],
  ["GET /api/auth/sessions/[id]", sessionGet],
  ["GET /api/checkin/manual", checkinManualGet],
  ["GET /api/checkin", checkinGet],
  ["GET /api/checkin/sync", checkinSyncGet],
  ["GET /api/events/[id]/assign", assignGet],
  ["GET /api/events/[id]/claim", claimGet],
  ["GET /api/events/[id]/duplicate", duplicateGet],
  ["GET /api/events/[id]/guests/[guestId]", guestByIdGet],
  ["GET /api/events/[id]/host-secret", hostSecretGet],
  ["GET /api/events/[id]/recover", recoverGet],
  ["GET /api/invite/[token]/change", changeGet],
  ["GET /api/invite/[token]/confirm", confirmGet],
  ["GET /api/invite/[token]/decline", declineGet],
  ["GET /api/invite/[token]/hold", holdGet],
  ["GET /api/invite/[token]/rejoin", rejoinGet],
  ["GET /api/invite/general/[eventId]/open", generalOpenGet],
  ["GET /api/invite/general/[eventId]", generalGet],
  ["GET /api/invite/resend", resendGet],
  ["GET /api/events/[id]/venue-layout", venueLayoutGet],
  ["GET /api/venues/vision", visionGet],
  ["GET /api/templates/[id]/apply", templateApplyGet],
];

describe("S-25: JSON 405 for GET on routes without a GET handler", () => {
  it("GET /api/events/[id]/guests answers 405 { error, code: METHOD_NOT_ALLOWED }", async () => {
    const res = await guestsGet();
    expect(res.status).toBe(405);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.code).toBe("METHOD_NOT_ALLOWED");
    expect(typeof data.error).toBe("string");
    expect((data.error as string).length).toBeGreaterThan(0);
  });

  it.each(ALL_GETS)("%s answers 405 with a JSON { error, code } body", async (_name, get) => {
    const res = await get();
    expect(res.status).toBe(405);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.code).toBe("METHOD_NOT_ALLOWED");
    expect(typeof data.error).toBe("string");
  });
});
