/**
 * v2.6 (P0-1) — host recovery + named deputy.
 * A lost host link must not lock the host out of their own event,
 * and a deputy must be able to run the dashboard — revocable without
 * touching the host link. Wrong recovery codes are refused.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { createEventWithHostSecret } from "@/features/events";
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

await useTempDb();

function makeReq(secret: string | null): { nextUrl: { searchParams: URLSearchParams } } {
  return {
    nextUrl: { searchParams: new URLSearchParams(secret ? `host=${secret}` : "") },
  };
}

describe("host recovery", () => {
  it("creation provisions a recovery code; the code recovers a fresh host secret", async () => {
    const { event, hostSecret, recoveryCode } = await createEventWithHostSecret({
      name: "Recovery Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect(recoveryCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(await hasRecoveryCode(event.id)).toBe(true);
    expect(await verifyRecoveryCode(event.id, recoveryCode)).toBe(true);

    // The host lost the link: the code buys a FRESH secret…
    const fresh = await recoverHostSecret(event.id, recoveryCode);
    expect(fresh).toBeTruthy();
    expect(fresh).not.toBe(hostSecret);
    expect(await verifyHostSecret(event.id, fresh!)).toBe(true);
    // …and the old link dies immediately.
    expect(await verifyHostSecret(event.id, hostSecret)).toBe(false);
    // The same code still works if the new link is lost too.
    expect(await verifyRecoveryCode(event.id, recoveryCode)).toBe(true);
  });

  it("a wrong recovery code is refused, with no new secret", async () => {
    const { event, recoveryCode } = await createEventWithHostSecret({
      name: "Wrong Code Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const wrong = recoveryCode.slice(0, -1) + (recoveryCode.endsWith("A") ? "B" : "A");
    expect(await verifyRecoveryCode(event.id, wrong)).toBe(false);
    expect(await recoverHostSecret(event.id, wrong)).toBeNull();
    expect(await recoverHostSecret(event.id, "")).toBeNull();
    expect(await recoverHostSecret(event.id, "not-a-code")).toBeNull();
  });

  it("provisioning a code twice replaces it", async () => {
    const event = await makeEvent("Reprovision Dinner");
    const first = await provisionRecoveryCode(event.id);
    const second = await provisionRecoveryCode(event.id);
    expect(second).not.toBe(first);
    expect(await verifyRecoveryCode(event.id, second)).toBe(true);
    expect(await verifyRecoveryCode(event.id, first)).toBe(false);
  });
});

describe("named deputy", () => {
  it("a deputy can run the dashboard; revoking kills only the deputy", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: "Deputy Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const { deputyName, deputySecret } = await provisionDeputy(event.id, "Layla");
    expect(deputyName).toBe("Layla");
    expect(await getDeputy(event.id)).toEqual({ name: "Layla" });
    expect(await verifyDeputySecret(event.id, deputySecret)).toBe(true);
    expect(await verifyDeputySecret(event.id, "wrong")).toBe(false);
    // The deputy passes the host gate (dashboard, guests, settings).
    expect(await isHostRequest(await makeReq(deputySecret), event.id)).toBe(true);
    expect(await isHostRequest(await makeReq(hostSecret), event.id)).toBe(true);

    await revokeDeputy(event.id);
    expect(await getDeputy(event.id)).toBeNull();
    expect(await verifyDeputySecret(event.id, deputySecret)).toBe(false);
    expect(await isHostRequest(await makeReq(deputySecret), event.id)).toBe(false);
    // …and the host link is untouched.
    expect(await verifyHostSecret(event.id, hostSecret)).toBe(true);
    expect(await isHostRequest(await makeReq(hostSecret), event.id)).toBe(true);
  });

  it("naming a new deputy replaces the old one; empty names are refused", async () => {
    const event = await makeEvent("Two Deputies Dinner");
    const first = await provisionDeputy(event.id, "Omar");
    const second = await provisionDeputy(event.id, "Mona");
    expect(await verifyDeputySecret(event.id, first.deputySecret)).toBe(false);
    expect(await verifyDeputySecret(event.id, second.deputySecret)).toBe(true);
    expect(await getDeputy(event.id)).toEqual({ name: "Mona" });
    await expect(provisionDeputy(event.id, "   ")).rejects.toThrow(/Name the deputy/);
  });
});
