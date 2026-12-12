/**
 * Host-secret tests (v1.2 — P0-3, secret-link auth).
 *
 * The rule, from the researched capability-URL pattern: the secret is
 * unguessable (256-bit random), only its SHA-256 hash is stored, and
 * regenerating it ends the old link immediately. These tests prove all
 * four cases the feature promises: no secret → denied, wrong secret →
 * denied, correct secret → allowed, revoked/regenerated → old denied.
 * They also prove the hash is not the secret (a leaked database does
 * not hand out host access).
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import {
  DEMO_EVENT_ID,
  getHostSecretHash,
  hashSecret,
  isDemoEvent,
  isHostRequest,
  provisionHostSecret,
  regenerateDemoHostSecret,
  regenerateHostSecret,
  verifyHostSecret,
} from "@/lib/host-auth";
import { DEMO_EVENT_ID as DEMO_ID_FROM_DEMO } from "@/features/events";
import { createEventWithHostSecret } from "@/features/events";

/** A minimal request shape — isHostRequest only reads ?host=. */
function reqWithHost(secret: string | null) {
  const params = new URLSearchParams();
  if (secret) params.set("host", secret);
  return { nextUrl: { searchParams: params } };
}

await useTempDb();

describe("host secret", () => {
  it("provisions a secret whose hash — not the secret — is stored", async () => {
    const event = await makeEvent(`Host auth ${Date.now()}-${Math.random()}`);
    expect(await getHostSecretHash(event.id)).toBeNull();
    const secret = await provisionHostSecret(event.id);
    expect(secret).toBeTruthy();
    expect(secret!.length).toBe(43); // 32 random bytes, base64url
    const stored = await getHostSecretHash(event.id);
    expect(stored).toBeTruthy();
    expect(stored).not.toBe(secret);
    expect(stored).toBe(hashSecret(secret!));
    expect(stored!.length).toBe(64); // SHA-256 hex
  });

  it("allows the correct secret and denies no secret, a wrong secret, and another event's secret", async () => {
    const event = await makeEvent(`Host auth ${Date.now()}-${Math.random()}`);
    const other = await makeEvent(`Host auth other ${Date.now()}-${Math.random()}`);
    const secret = (await provisionHostSecret(event.id))!;
    const otherSecret = (await provisionHostSecret(other.id))!;
    expect(await verifyHostSecret(event.id, secret)).toBe(true);
    expect(await verifyHostSecret(event.id, null)).toBe(false);
    expect(await verifyHostSecret(event.id, undefined)).toBe(false);
    expect(await verifyHostSecret(event.id, "")).toBe(false);
    expect(await verifyHostSecret(event.id, "not-a-real-secret")).toBe(false);
    expect(await verifyHostSecret(event.id, otherSecret)).toBe(false);
    expect(await verifyHostSecret(other.id, secret)).toBe(false);
  });

  it("denies everything when the event has no secret yet", async () => {
    const event = await makeEvent(`Host auth none ${Date.now()}-${Math.random()}`);
    expect(await verifyHostSecret(event.id, "anything-at-all")).toBe(false);
  });

  it("regenerating ends the old secret immediately and the new one works", async () => {
    const event = await makeEvent(`Host auth regen ${Date.now()}-${Math.random()}`);
    const oldSecret = (await provisionHostSecret(event.id))!;
    const newSecret = await regenerateHostSecret(event.id, oldSecret);
    expect(newSecret).toBeTruthy();
    expect(newSecret).not.toBe(oldSecret);
    expect(await verifyHostSecret(event.id, oldSecret)).toBe(false);
    expect(await verifyHostSecret(event.id, newSecret)).toBe(true);
  });

  it("regenerating with a wrong current secret changes nothing", async () => {
    const event = await makeEvent(`Host auth regen wrong ${Date.now()}-${Math.random()}`);
    const secret = (await provisionHostSecret(event.id))!;
    expect(await regenerateHostSecret(event.id, "wrong-secret")).toBeNull();
    expect(await verifyHostSecret(event.id, secret)).toBe(true);
  });

  it("provisioning twice returns null — an existing secret is never overwritten by accident", async () => {
    const event = await makeEvent(`Host auth twice ${Date.now()}-${Math.random()}`);
    const first = (await provisionHostSecret(event.id))!;
    expect(await provisionHostSecret(event.id)).toBeNull();
    expect(await verifyHostSecret(event.id, first)).toBe(true);
  });

  it("createEventWithHostSecret creates the event and its secret in one step", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Host auth create ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect(event.id).toBeTruthy();
    expect(await verifyHostSecret(event.id, hostSecret)).toBe(true);
  });
});

describe("demo explore mode (v2.2)", () => {
  it("the demo id in host-auth is the same id demo.ts seeds", async () => {
    expect(DEMO_EVENT_ID).toBe(DEMO_ID_FROM_DEMO);
    expect(DEMO_EVENT_ID).toBe("demo-meridian-labs-annual-dinner");
  });

  it("isDemoEvent is true only for the demo id", async () => {
    expect(isDemoEvent(DEMO_EVENT_ID)).toBe(true);
    expect(isDemoEvent("some-other-event")).toBe(false);
    expect(isDemoEvent("")).toBe(false);
  });

  it("isHostRequest allows the demo event with NO secret, and still gates non-demo events", async () => {
    // The gate keys on the id, not on how the event was made — no demo
    // row needs to exist for the gate itself to answer.
    const other = await makeEvent(`Host auth other ${Date.now()}-${Math.random()}`);
    const otherSecret = (await provisionHostSecret(other.id))!;
    expect(await isHostRequest(await reqWithHost(null), DEMO_EVENT_ID)).toBe(true);
    expect(await isHostRequest(await reqWithHost("wrong"), DEMO_EVENT_ID)).toBe(true);
    expect(await isHostRequest(await reqWithHost(null), other.id)).toBe(false);
    expect(await isHostRequest(await reqWithHost("wrong"), other.id)).toBe(false);
    expect(await isHostRequest(await reqWithHost(otherSecret), other.id)).toBe(true);
    expect(await isHostRequest(await reqWithHost(otherSecret), DEMO_EVENT_ID)).toBe(true);
  });

  it("regenerateDemoHostSecret replaces the demo secret without a current one", async () => {
    const { event, hostSecret: oldSecret } = await createEventWithHostSecret({
      id: DEMO_EVENT_ID,
      name: "Demo explore regen",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect(event.id).toBe(DEMO_EVENT_ID);
    const fresh = await regenerateDemoHostSecret();
    expect(fresh).toBeTruthy();
    expect(fresh).not.toBe(oldSecret);
    expect(await verifyHostSecret(DEMO_EVENT_ID, oldSecret)).toBe(false);
    expect(await verifyHostSecret(DEMO_EVENT_ID, fresh)).toBe(true);
  });
});
