/**
 * Wave 5 Worker D — P1-7 error leakage.
 *
 * REGRESSION: handleError used to return ANY plain Error's raw message
 * to the client as 400 (404 when the message matched /not found/i).
 * A database/constraint failure therefore leaked internals
 * ("duplicate key value violates unique constraint ...",
 * "SQLITE_CONSTRAINT: UNIQUE constraint failed: ...") and an
 * internal failure was mislabelled as a client error.
 *
 * The contract pinned here:
 * - expected DOMAIN errors (the allowlist in src/lib/api.ts — the
 *   plain-Error messages the services throw today) keep their
 *   message, code and status;
 * - everything else — DB/constraint internals, driver errors, plain
 *   "failed" messages, non-Error throws — answers 500
 *   INTERNAL_ERROR with the registry's generic message, and the
 *   detail goes only to the structured server log.
 */
import { describe, expect, it } from "vitest";
import { BookingError } from "@/lib/error-codes";
import { ERROR_CODES } from "@/lib/error-codes";
import { handleError } from "@/lib/api";

const GENERIC = ERROR_CODES.INTERNAL_ERROR.message;

async function body(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

describe("P1-7 — internal errors never leak to the client", () => {
  it("a Postgres unique-violation message is answered 500 INTERNAL_ERROR, generic text only", async () => {
    const res = handleError(
      new Error(
        'duplicate key value violates unique constraint "bookings_seat_id_key" — Key (seat_id)=(seat-123) already exists.',
      ),
    );
    expect(res.status).toBe(500);
    const data = await body(res as unknown as Response);
    expect(data.code).toBe("INTERNAL_ERROR");
    expect(data.error).toBe(GENERIC);
    expect(JSON.stringify(data)).not.toContain("bookings_seat_id_key");
    expect(JSON.stringify(data)).not.toContain("seat-123");
    expect(JSON.stringify(data)).not.toContain("duplicate key");
  });

  it("a SQLite constraint message is answered 500 INTERNAL_ERROR, generic text only", async () => {
    const res = handleError(
      new Error("SQLITE_CONSTRAINT: UNIQUE constraint failed: bookings.seat_id"),
    );
    expect(res.status).toBe(500);
    const data = await body(res as unknown as Response);
    expect(data.code).toBe("INTERNAL_ERROR");
    expect(data.error).toBe(GENERIC);
    expect(JSON.stringify(data)).not.toContain("SQLITE_CONSTRAINT");
    expect(JSON.stringify(data)).not.toContain("bookings.seat_id");
  });

  it("a missing-table / missing-relation driver message is answered 500, not 404", async () => {
    for (const msg of [
      'relation "events" does not exist',
      "no such table: events",
      "column \"door_pin\" does not exist",
      "Connection terminated unexpectedly",
    ]) {
      const res = handleError(new Error(msg));
      expect(res.status, msg).toBe(500);
      const data = await body(res as unknown as Response);
      expect(data.code).toBe("INTERNAL_ERROR");
      expect(data.error).toBe(GENERIC);
      expect(JSON.stringify(data)).not.toContain(msg);
    }
  });

  it("a plain internal failure ('Event creation failed') is 500, not a 400 with the raw message", async () => {
    for (const msg of [
      "Event creation failed",
      "Event update failed",
      "Venue creation failed",
      "Registration failed",
      "Host secret could not be created",
      "Database has not been migrated (missing table 'events'). Run 'npm run db:migrate' before starting the server",
      "Nested transactions are not supported",
      "Rate-limit counter claim returned no row",
    ]) {
      const res = handleError(new Error(msg));
      expect(res.status, msg).toBe(500);
      const data = await body(res as unknown as Response);
      expect(data.code).toBe("INTERNAL_ERROR");
      expect(data.error).toBe(GENERIC);
    }
  });

  it("a non-Error throw is 500 INTERNAL_ERROR with the generic message", async () => {
    const res = handleError("boom");
    expect(res.status).toBe(500);
    const data = await body(res as unknown as Response);
    expect(data.code).toBe("INTERNAL_ERROR");
    expect(data.error).toBe(GENERIC);
  });

  it("the internal detail is still logged server-side (structured log, not the response)", async () => {
    const lines: string[] = [];
    const orig = console.error;
    console.error = (msg: string) => lines.push(msg);
    try {
      handleError(
        new Error("SQLITE_CONSTRAINT: UNIQUE constraint failed: bookings.seat_id"),
        "POST /api/test",
      );
    } finally {
      console.error = orig;
    }
    expect(lines.length).toBeGreaterThan(0);
    const parsed = JSON.parse(lines[lines.length - 1]) as Record<string, unknown>;
    expect(parsed.event).toBe("api.error");
    expect(parsed.code).toBe("INTERNAL_ERROR");
    expect(String(parsed.message)).toContain("SQLITE_CONSTRAINT");
  });
});

describe("P1-7 — expected domain errors keep their message, code and status", () => {
  it("BookingError is untouched (409 with its code)", async () => {
    const res = handleError(new BookingError("SEAT_UNAVAILABLE", "That seat was just taken"));
    expect(res.status).toBe(409);
    const data = await body(res as unknown as Response);
    expect(data.code).toBe("SEAT_UNAVAILABLE");
    expect(data.error).toBe("That seat was just taken");
  });

  it("'Event not found' / 'Guest not found' / 'Venue not found' stay 404 NOT_FOUND", async () => {
    for (const msg of ["Event not found", "Guest not found", "Venue not found"]) {
      const res = handleError(new Error(msg));
      expect(res.status, msg).toBe(404);
      const data = await body(res as unknown as Response);
      expect(data.code).toBe("NOT_FOUND");
      expect(data.error).toBe(msg);
    }
  });

  it("validation-style domain errors stay 400 VALIDATION_FAILED with their message", async () => {
    for (const msg of [
      "Name is required",
      "This event is full",
      "That date is in the past.",
      "That date could not be read — pick it from the calendar",
      "That deadline is not a valid date and time.",
      "A guest cannot be kept apart from themselves.",
      "Those two guests are already kept apart.",
      "That seating rule already exists.",
      "An email and a password of at least 12 characters are needed.",
      "An account with this email already exists — sign in instead.",
      "Name the deputy first.",
      "Could not process this photo.",
      "General link is closed for this event",
      "Only a custom hall's map can be changed.",
      "That description is too long — at most 500 characters.",
      "A theatre row holds 4 to 20 seats.",
      "Round tables hold 6 to 12 seats.",
      "A hall needs at least one table.",
    ]) {
      const res = handleError(new Error(msg));
      expect(res.status, msg).toBe(400);
      const data = await body(res as unknown as Response);
      expect(data.code).toBe("VALIDATION_FAILED");
      expect(data.error).toBe(msg);
    }
  });

  it("hall-drawing failures keep their reason (prefix allowlist)", async () => {
    for (const msg of [
      "This hall cannot be drawn — Table T-01 sits outside the hall.",
      "This hall does not fit — too many round tables for the room.",
      "This hall does not fit — Table T-02 must hold 1 to 20 seats.",
    ]) {
      const res = handleError(new Error(msg));
      expect(res.status, msg).toBe(400);
      const data = await body(res as unknown as Response);
      expect(data.code).toBe("VALIDATION_FAILED");
      expect(data.error).toBe(msg);
    }
  });
});
