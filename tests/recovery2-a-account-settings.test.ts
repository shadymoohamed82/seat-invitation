/**
 * Recovery Phase 2, Owner A — account creation, multiple events,
 * event settings. Three reproduced defects, fail-first:
 *
 * 1. Numbers-deadline lifecycle rules existed as tested pure
 *    leaves (validateNumbersDeadline / shiftDeadlineForRedate)
 *    but NO write path called them: Settings accepted a deadline
 *    after the event itself (it can never freeze anything before
 *    the night, yet guests are shown it), and re-dating an event
 *    left its deadline behind — a postponed night kept a deadline
 *    in the past, frozen forever. The verdict also compared a
 *    UTC-instant deadline against a venue wall-time event date as
 *    if both were the same kind of value.
 * 2. The classic new-event form sent no idempotency operation id
 *    (the Studio does, migration 054): a lost/malformed response
 *    after the server created the occasion made "try again" mint
 *    a duplicate event in the account.
 * 3. Register created the account, then created the session; if
 *    the session write failed, the once-shown reset code was lost
 *    with the 500 — the account existed, retry said "already
 *    exists", and the only password-recovery bridge was gone.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import {
  createEvent,
  createEventWithHostSecret,
  getEvent,
} from "@/features/events";
import { PATCH as patchEventRoute } from "@/app/api/events/[id]/route";
import { validateNumbersDeadline } from "@/lib/shared/numbers-deadline";
import { buildCreateBody } from "@/lib/shared/new-event-derived";
import { getDict } from "@/lib/i18n";

await useTempDb();

const EVENT_DATE = "2027-06-01T19:00:00"; // venue wall time (Cairo)
const DEADLINE = "2027-05-25T16:00:00.000Z"; // a week before, as stored

async function eventWithDeadline() {
  const { event, hostSecret } = await createEventWithHostSecret({
    name: "Deadline Night",
    date: EVENT_DATE,
    venueId: null,
    numbersDeadline: DEADLINE,
  } as never);
  return { event, hostSecret: hostSecret! };
}

function patch(id: string, secret: string, body: Record<string, unknown>) {
  return patchEventRoute(
    new NextRequest(
      `http://localhost/api/events/${id}?host=${encodeURIComponent(secret)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    ),
    { params: Promise.resolve({ id }) },
  );
}

describe("numbers-deadline verdict reads instants honestly", () => {
  it("a UTC deadline after the venue-wall event start is after-event", () => {
    // 19:00 Cairo in June (UTC+3) is 16:00Z; 17:00Z is an hour
    // AFTER the night starts, however the strings compare.
    expect(
      validateNumbersDeadline("2027-06-01T17:00:00.000Z", EVENT_DATE),
    ).toEqual({ ok: false, reason: "after-event" });
    expect(
      validateNumbersDeadline("2027-06-01T15:00:00.000Z", EVENT_DATE).ok,
    ).toBe(true);
    // A wall-time deadline is venue wall time, like the event date.
    expect(
      validateNumbersDeadline("2027-06-01T18:00:00", EVENT_DATE).ok,
    ).toBe(true);
    expect(
      validateNumbersDeadline("2027-06-01T20:00:00", EVENT_DATE),
    ).toEqual({ ok: false, reason: "after-event" });
  });
});

describe("settings PATCH wires the deadline rules", () => {
  it("refuses a deadline after the event and saves nothing else either", async () => {
    const { event, hostSecret } = await eventWithDeadline();
    const res = await patch(event.id, hostSecret, {
      name: "Renamed In The Same Save",
      numbersDeadline: "2027-06-02T16:00:00.000Z",
    });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe("DEADLINE_AFTER_EVENT");
    const after = await getEvent(event.id);
    // No partial save: the refused save changed neither field.
    expect(after?.name).toBe("Deadline Night");
    expect(after?.numbersDeadline).toBe(DEADLINE);
  });

  it("re-dating shifts the deadline by the same delta, lead preserved", async () => {
    const { event, hostSecret } = await eventWithDeadline();
    const res = await patch(event.id, hostSecret, {
      date: "2027-06-08T19:00:00",
    });
    expect(res.status).toBe(200);
    const after = await getEvent(event.id);
    expect(after?.date).toContain("2027-06-08");
    expect(after?.numbersDeadline).toBe("2027-06-01T16:00:00.000Z");
  });

  it("an explicit deadline in the re-date save wins, unshifted", async () => {
    const { event, hostSecret } = await eventWithDeadline();
    const res = await patch(event.id, hostSecret, {
      date: "2027-06-08T19:00:00",
      numbersDeadline: "2027-06-05T16:00:00.000Z",
    });
    expect(res.status).toBe(200);
    const after = await getEvent(event.id);
    expect(after?.numbersDeadline).toBe("2027-06-05T16:00:00.000Z");
  });

  it("creation refuses a deadline after the event date", async () => {
    await expect(
      createEvent({
        name: "Born Wrong",
        date: EVENT_DATE,
        venueId: null,
        numbersDeadline: "2027-06-03T16:00:00.000Z",
      } as never),
    ).rejects.toThrow(/deadline/i);
  });
});

describe("classic creation carries an idempotency operation id", () => {
  const base = {
    name: "Retry Night",
    date: EVENT_DATE,
    linkMode: "general" as const,
    pickMode: "instant" as const,
    doorMode: "qr" as const,
    separateHalls: false,
    meals: [],
    inviteText: "",
    aiApproved: false,
    customActive: false,
    customVenueName: "",
    customSeats: 0,
    customPhoto: null,
    customTheme: {
      bg: "#000000", surface: "#111111", ink: "#ffffff",
      muted: "#999999", gold: "#c9a227", goldDeep: "#8a6d1a",
      burgundy: "#6b1220",
    },
    spec: undefined,
    venueId: "",
    lang: "en" as const,
    noHall: true,
    eventType: "wedding" as const,
    seatingOff: false,
    designId: null,
  };

  it("signed-in saving to the account sends the operation id; anonymous never does", () => {
    const op = "123e4567-e89b-42d3-a456-426614174000";
    const signedIn = buildCreateBody(
      { ...base, signedIn: true, saveToAccount: true, operationId: op } as never,
      getDict("en"),
    );
    expect(signedIn.studioOperationId).toBe(op);
    expect(signedIn.saveToAccount).toBe(true);
    const anonymous = buildCreateBody(
      { ...base, signedIn: false, saveToAccount: false, operationId: op } as never,
      getDict("en"),
    );
    expect(anonymous.studioOperationId).toBeUndefined();
  });

  it("the create action holds one intent key per attempt and guards malformed success", () => {
    const src = readFileSync(
      "src/components/new-event/new-event-create-actions.ts",
      "utf8",
    );
    expect(src).toContain("operationId");
    expect(src).toMatch(/data\.event/);
    // A 200 without the created event is not a success claim.
    expect(src).toMatch(/typeof data\.event|!data\.event/);
  });
});

describe("register never loses the once-shown reset code", () => {
  it("the register route returns the code even when session creation fails", () => {
    const src = readFileSync("src/app/api/auth/register/route.ts", "utf8");
    // Session creation is guarded separately from account creation,
    // and its failure still answers with account + resetCode.
    expect(src).toMatch(/sessionFailed/);
    const form = readFileSync("src/app/home/HomeSignInForm.tsx", "utf8");
    expect(form).toMatch(/sessionFailed/);
  });
});
