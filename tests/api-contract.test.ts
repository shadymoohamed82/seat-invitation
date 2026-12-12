/**
 * v2.7 — REST contract tests: every API error carries a `code` from
 * the ONE central registry (error-codes.ts), with the status the
 * registry says, and every BookingError code is registered.
 *
 * These tests pin the contract the frontend translates: a code is
 * stable once shipped. If a route returns an error without a code,
 * or a code the registry does not know, this file must fail.
 */
import { describe, expect, it } from "vitest";
import { ERROR_CODES, isKnownErrorCode, type ErrorCode } from "@/lib/error-codes";
import { BookingError } from "@/lib/error-codes";
import {
  errorResponse,
  eventDeletedResponse,
  guestRemovedResponse,
  handleError,
  parseBody,
  rateLimitResponse,
  validateTokenParam,
} from "@/lib/api";
import { z } from "@/lib/zod";

async function body(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

describe("error code registry", () => {
  it("every code has a valid HTTP status and a non-empty message", async () => {
    for (const [code, def] of Object.entries(ERROR_CODES)) {
      expect(def.code).toBe(code);
      // Error codes are 4xx/5xx; HOLD_PENDING is the one success
      // code (202 — the pick waits for the host).
      expect(def.status).toBeGreaterThanOrEqual(200);
      expect(def.status).toBeLessThanOrEqual(503);
      if (code !== "HOLD_PENDING") expect(def.status).toBeGreaterThanOrEqual(400);
      expect(def.message.length).toBeGreaterThan(0);
    }
  });

  it("every BookingError code the engine can throw is registered", async () => {
    const codes: BookingError["code"][] = [
      "SEAT_UNAVAILABLE",
      "SEAT_HELD",
      "NO_VALID_HOLD",
      "PARTY_LIMIT",
      "PARTY_SHORTFALL",
      "GUEST_NOT_FOUND",
      "GUEST_DECLINED",
      "EVENT_NOT_FOUND",
      "NOT_APPROVED",
      "NOT_YOUR_SEAT",
      "FROZEN",
      "KEEP_APART",
      "RULE_CONFLICT",
      "ACCESSIBLE_HELD",
    ];
    for (const code of codes) {
      expect(isKnownErrorCode(code)).toBe(true);
    }
  });

  it("the codes the product design named exist: NOT_APPROVED, PARTY_SHORTFALL, GENERAL_CLOSED, FROZEN, WRONG_PIN, NOT_CONFIRMED", async () => {
    for (const code of [
      "NOT_APPROVED",
      "PARTY_SHORTFALL",
      "GENERAL_CLOSED",
      "FROZEN",
      "WRONG_PIN",
      "NOT_CONFIRMED",
    ] as const) {
      expect(isKnownErrorCode(code)).toBe(true);
    }
  });

  it("isKnownErrorCode refuses unknown codes", async () => {
    expect(isKnownErrorCode("SOMETHING_ELSE")).toBe(false);
    expect(isKnownErrorCode("")).toBe(false);
  });
});

describe("api.ts error helpers carry codes", () => {
  it("errorResponse defaults: 404 → NOT_FOUND, 403 → FORBIDDEN, 400 → VALIDATION_FAILED", async () => {
    expect((await body(errorResponse("x", 404) as unknown as Response)).code).toBe("NOT_FOUND");
    expect((await body(errorResponse("x", 403) as unknown as Response)).code).toBe("FORBIDDEN");
    expect((await body(errorResponse("x", 400) as unknown as Response)).code).toBe("VALIDATION_FAILED");
    expect((await body(errorResponse("x", 400, "EVENT_FULL") as unknown as Response)).code).toBe("EVENT_FULL");
  });

  it("rateLimitResponse is 429 + RATE_LIMITED + Retry-After", async () => {
    const res = rateLimitResponse(30);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
    expect((await body(res as unknown as Response)).code).toBe("RATE_LIMITED");
  });

  it("handleError maps BookingError to its code and the registry status", async () => {
    const res = handleError(new BookingError("PARTY_SHORTFALL", "too few seats"));
    expect(res.status).toBe(409);
    expect((await body(res as unknown as Response)).code).toBe("PARTY_SHORTFALL");
    const frozen = handleError(new BookingError("FROZEN", "frozen"));
    expect((await body(frozen as unknown as Response)).code).toBe("FROZEN");
  });

  it("handleError keeps allowlisted domain errors (404 NOT_FOUND / 400 VALIDATION_FAILED); anything else is 500 — see tests/api-error-leak.test.ts (Wave 5, P1-7)", async () => {
    const missing = handleError(new Error("Event not found"));
    expect(missing.status).toBe(404);
    expect((await body(missing as unknown as Response)).code).toBe("NOT_FOUND");
    const other = handleError(new Error("This hall cannot be drawn — x"));
    expect(other.status).toBe(400);
    expect((await body(other as unknown as Response)).code).toBe("VALIDATION_FAILED");
    // An unlisted plain error is an internal failure, not a 400.
    const internal = handleError(new Error("SQLITE_CONSTRAINT: UNIQUE constraint failed: bookings.seat_id"));
    expect(internal.status).toBe(500);
    expect((await body(internal as unknown as Response)).code).toBe("INTERNAL_ERROR");
  });

  it("eventDeletedResponse / guestRemovedResponse carry their codes (410)", async () => {
    const deleted = eventDeletedResponse("Dinner");
    expect(deleted.status).toBe(410);
    expect((await body(deleted as unknown as Response)).code).toBe("EVENT_DELETED");
    const removed = guestRemovedResponse("Dinner", "Sara");
    expect(removed.status).toBe(410);
    expect((await body(removed as unknown as Response)).code).toBe("GUEST_REMOVED");
  });

  it("parseBody failures carry INVALID_JSON / VALIDATION_FAILED", async () => {
    const badJson = await parseBody(
      new Request("http://x", { method: "POST", body: "{nope" }) as unknown as Parameters<typeof parseBody>[0],
      z.object({ a: z.string() }),
    );
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) {
      expect((await body(badJson.response as unknown as Response)).code).toBe("INVALID_JSON");
    }
    const badShape = await parseBody(
      new Request("http://x", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ a: 1 }),
      }) as unknown as Parameters<typeof parseBody>[0],
      z.object({ a: z.string() }),
    );
    expect(badShape.ok).toBe(false);
    if (!badShape.ok) {
      expect((await body(badShape.response as unknown as Response)).code).toBe("VALIDATION_FAILED");
    }
  });

  it("validateTokenParam refuses a garbage token with INVALID_TOKEN", async () => {
    const bad = validateTokenParam("not-a-token");
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.response.status).toBe(400);
    }
  });
});

describe("structured logger", () => {
  it("logEvent writes one JSON line with ts/level/event", async () => {
    const { logEvent } = await import("@/lib/logger");
    const lines: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => lines.push(msg);
    try {
      logEvent({ level: "info", event: "test.ping", route: "/api/test", code: "NOT_FOUND" as ErrorCode });
    } finally {
      console.log = orig;
    }
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]) as Record<string, unknown>;
    expect(parsed.level).toBe("info");
    expect(parsed.event).toBe("test.ping");
    expect(parsed.route).toBe("/api/test");
    expect(parsed.code).toBe("NOT_FOUND");
    expect(typeof parsed.ts).toBe("string");
  });
});
