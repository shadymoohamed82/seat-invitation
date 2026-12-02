/**
 * v2.6 (P0-1) — host recovery + named deputy.
 * A lost host link must not lock the host out of their own event,
 * and a deputy must be able to run the dashboard — revocable without
 * touching the host link. Wrong recovery codes are refused.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { createEventWithHostSecret } from "@/lib/events";
import {
  getDeputy,
  hasRecoveryCode,
  provisionDeputy,
  provisionRecoveryCode,
  recoverHostSecret,
  revokeDeputy,
  verifyDeputySecret,
  verifyRecoveryCode,
} from "@/lib/host-recovery";
import { isHostRequest, verifyHostSecret } from "@/lib/host-auth";

useTempDb();

function makeReq(secret: string | null): { nextUrl: { searchParams: URLSearchParams } } {
  return {
    nextUrl: { searchParams: new URLSearchParams(secret ? `host=${secret}` : "") },
  };
}

describe("host recovery", () => {
  it("creation provisions a recovery code; the code recovers a fresh host secret", () => {
    const { event, hostSecret, recoveryCode } = createEventWithHostSecret({
      name: "Recovery Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect(recoveryCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(hasRecoveryCode(event.id)).toBe(true);
    expect(verifyRecoveryCode(event.id, recoveryCode)).toBe(true);

    // The host lost the link: the code buys a FRESH secret…
    const fresh = recoverHostSecret(event.id, recoveryCode);
    expect(fresh).toBeTruthy();
    expect(fresh).not.toBe(hostSecret);
    expect(verifyHostSecret(event.id, fresh!)).toBe(true);
    // …and the old link dies immediately.
    expect(verifyHostSecret(event.id, hostSecret)).toBe(false);
    // The same code still works if the new link is lost too.
    expect(verifyRecoveryCode(event.id, recoveryCode)).toBe(true);
  });

  it("a wrong recovery code is refused, with no new secret", () => {
    const { event, recoveryCode } = createEventWithHostSecret({
      name: "Wrong Code Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const wrong = recoveryCode.slice(0, -1) + (recoveryCode.endsWith("A") ? "B" : "A");
    expect(verifyRecoveryCode(event.id, wrong)).toBe(false);
    expect(recoverHostSecret(event.id, wrong)).toBeNull();
    expect(recoverHostSecret(event.id, "")).toBeNull();
    expect(recoverHostSecret(event.id, "not-a-code")).toBeNull();
  });

  it("provisioning a code twice replaces it", () => {
    const event = makeEvent("Reprovision Dinner");
    const first = provisionRecoveryCode(event.id);
    const second = provisionRecoveryCode(event.id);
    expect(second).not.toBe(first);
    expect(verifyRecoveryCode(event.id, second)).toBe(true);
    expect(verifyRecoveryCode(event.id, first)).toBe(false);
  });
});

describe("named deputy", () => {
  it("a deputy can run the dashboard; revoking kills only the deputy", () => {
    const { event, hostSecret } = createEventWithHostSecret({
      name: "Deputy Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const { deputyName, deputySecret } = provisionDeputy(event.id, "Layla");
    expect(deputyName).toBe("Layla");
    expect(getDeputy(event.id)).toEqual({ name: "Layla" });
    expect(verifyDeputySecret(event.id, deputySecret)).toBe(true);
    expect(verifyDeputySecret(event.id, "wrong")).toBe(false);
    // The deputy passes the host gate (dashboard, guests, settings).
    expect(isHostRequest(makeReq(deputySecret), event.id)).toBe(true);
    expect(isHostRequest(makeReq(hostSecret), event.id)).toBe(true);

    revokeDeputy(event.id);
    expect(getDeputy(event.id)).toBeNull();
    expect(verifyDeputySecret(event.id, deputySecret)).toBe(false);
    expect(isHostRequest(makeReq(deputySecret), event.id)).toBe(false);
    // …and the host link is untouched.
    expect(verifyHostSecret(event.id, hostSecret)).toBe(true);
    expect(isHostRequest(makeReq(hostSecret), event.id)).toBe(true);
  });

  it("naming a new deputy replaces the old one; empty names are refused", () => {
    const event = makeEvent("Two Deputies Dinner");
    const first = provisionDeputy(event.id, "Omar");
    const second = provisionDeputy(event.id, "Mona");
    expect(verifyDeputySecret(event.id, first.deputySecret)).toBe(false);
    expect(verifyDeputySecret(event.id, second.deputySecret)).toBe(true);
    expect(getDeputy(event.id)).toEqual({ name: "Mona" });
    expect(() => provisionDeputy(event.id, "   ")).toThrow(/Name the deputy/);
  });
});
