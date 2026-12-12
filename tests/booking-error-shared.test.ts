/**
 * Step 0d pin: BookingError lives in shared error vocabulary.
 *
 * The booking engine's typed error moved from src/lib/booking.ts to
 * src/lib/error-codes.ts so seating-rules, hold-requests and api.ts
 * can use it without importing the booking engine — that import was
 * the booking.ts <-> seating-rules.ts value cycle (C1). This test
 * pins the move: the class is importable from shared and the
 * handleError mapping is unchanged. (Row 3 step (l) deleted the
 * booking-path re-export once its last importer re-pointed here.)
 */
import { describe, expect, it } from "vitest";
import {
  BookingError,
  bookingErrorDef,
  ERROR_CODES,
} from "@/lib/error-codes";
import { handleError } from "@/lib/api";

describe("BookingError lives in shared (step 0d)", () => {
  it("is importable from @/lib/error-codes with its code and name", () => {
    const err = new BookingError("SEAT_UNAVAILABLE", "That seat is not free");
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("BookingError");
    expect(err.code).toBe("SEAT_UNAVAILABLE");
    expect(err.message).toBe("That seat is not free");
  });


  it("bookingErrorDef maps it through the registry, unchanged", () => {
    expect(bookingErrorDef(new BookingError("SEAT_UNAVAILABLE", "x"))).toBe(
      ERROR_CODES.SEAT_UNAVAILABLE,
    );
    expect(bookingErrorDef(new BookingError("FROZEN", "x")).status).toBe(409);
    expect(bookingErrorDef(new BookingError("GUEST_NOT_FOUND", "x")).status).toBe(
      404,
    );
  });

  it("handleError still maps the shared class to its code and status", async () => {
    const res = handleError(
      new BookingError("PARTY_SHORTFALL", "too few seats"),
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe("PARTY_SHORTFALL");
  });
});
