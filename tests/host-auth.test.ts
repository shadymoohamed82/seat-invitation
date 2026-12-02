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
import { DEMO_EVENT_ID as DEMO_ID_FROM_DEMO } from "@/lib/demo";
import { createEventWithHostSecret } from "@/lib/events";

/** A minimal request shape — isHostRequest only reads ?host=. */
function reqWithHost(secret: string | null) {
  const params = new URLSearchParams();
  if (secret) params.set("host", secret);
  return { nextUrl: { searchParams: params } };
}

useTempDb();

describe("host secret", () => {
  it("provisions a secret whose hash — not the secret — is stored", () => {
    const event = makeEvent(`Host auth ${Date.now()}-${Math.random()}`);
    expect(getHostSecretHash(event.id)).toBeNull();
    const secret = provisionHostSecret(event.id);
    expect(secret).toBeTruthy();
    expect(secret!.length).toBe(43); // 32 random bytes, base64url
    const stored = getHostSecretHash(event.id);
    expect(stored).toBeTruthy();
    expect(stored).not.toBe(secret);
    expect(stored).toBe(hashSecret(secret!));
    expect(stored!.length).toBe(64); // SHA-256 hex
  });

  it("allows the correct secret and denies no secret, a wrong secret, and another event's secret", () => {
    const event = makeEvent(`Host auth ${Date.now()}-${Math.random()}`);
    const other = makeEvent(`Host auth other ${Date.now()}-${Math.random()}`);
    const secret = provisionHostSecret(event.id)!;
    const otherSecret = provisionHostSecret(other.id)!;
    expect(verifyHostSecret(event.id, secret)).toBe(true);
    expect(verifyHostSecret(event.id, null)).toBe(false);
    expect(verifyHostSecret(event.id, undefined)).toBe(false);
    expect(verifyHostSecret(event.id, "")).toBe(false);
    expect(verifyHostSecret(event.id, "not-a-real-secret")).toBe(false);
    expect(verifyHostSecret(event.id, otherSecret)).toBe(false);
    expect(verifyHostSecret(other.id, secret)).toBe(false);
  });

  it("denies everything when the event has no secret yet", () => {
    const event = makeEvent(`Host auth none ${Date.now()}-${Math.random()}`);
    expect(verifyHostSecret(event.id, "anything-at-all")).toBe(false);
  });

  it("regenerating ends the old secret immediately and the new one works", () => {
    const event = makeEvent(`Host auth regen ${Date.now()}-${Math.random()}`);
    const oldSecret = provisionHostSecret(event.id)!;
    const newSecret = regenerateHostSecret(event.id, oldSecret);
    expect(newSecret).toBeTruthy();
    expect(newSecret).not.toBe(oldSecret);
    expect(verifyHostSecret(event.id, oldSecret)).toBe(false);
    expect(verifyHostSecret(event.id, newSecret)).toBe(true);
  });

  it("regenerating with a wrong current secret changes nothing", () => {
    const event = makeEvent(`Host auth regen wrong ${Date.now()}-${Math.random()}`);
    const secret = provisionHostSecret(event.id)!;
    expect(regenerateHostSecret(event.id, "wrong-secret")).toBeNull();
    expect(verifyHostSecret(event.id, secret)).toBe(true);
  });

  it("provisioning twice returns null — an existing secret is never overwritten by accident", () => {
    const event = makeEvent(`Host auth twice ${Date.now()}-${Math.random()}`);
    const first = provisionHostSecret(event.id)!;
    expect(provisionHostSecret(event.id)).toBeNull();
    expect(verifyHostSecret(event.id, first)).toBe(true);
  });

  it("createEventWithHostSecret creates the event and its secret in one step", () => {
    const { event, hostSecret } = createEventWithHostSecret({
      name: `Host auth create ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect(event.id).toBeTruthy();
    expect(verifyHostSecret(event.id, hostSecret)).toBe(true);
  });
});

describe("demo explore mode (v2.2)", () => {
  it("the demo id in host-auth is the same id demo.ts seeds", () => {
    expect(DEMO_EVENT_ID).toBe(DEMO_ID_FROM_DEMO);
    expect(DEMO_EVENT_ID).toBe("demo-meridian-labs-annual-dinner");
  });

  it("isDemoEvent is true only for the demo id", () => {
    expect(isDemoEvent(DEMO_EVENT_ID)).toBe(true);
    expect(isDemoEvent("some-other-event")).toBe(false);
    expect(isDemoEvent("")).toBe(false);
  });

  it("isHostRequest allows the demo event with NO secret, and still gates non-demo events", () => {
    // The gate keys on the id, not on how the event was made — no demo
    // row needs to exist for the gate itself to answer.
    const other = makeEvent(`Host auth other ${Date.now()}-${Math.random()}`);
    const otherSecret = provisionHostSecret(other.id)!;
    expect(isHostRequest(reqWithHost(null), DEMO_EVENT_ID)).toBe(true);
    expect(isHostRequest(reqWithHost("wrong"), DEMO_EVENT_ID)).toBe(true);
    expect(isHostRequest(reqWithHost(null), other.id)).toBe(false);
    expect(isHostRequest(reqWithHost("wrong"), other.id)).toBe(false);
    expect(isHostRequest(reqWithHost(otherSecret), other.id)).toBe(true);
    expect(isHostRequest(reqWithHost(otherSecret), DEMO_EVENT_ID)).toBe(true);
  });

  it("regenerateDemoHostSecret replaces the demo secret without a current one", () => {
    const { event, hostSecret: oldSecret } = createEventWithHostSecret({
      id: DEMO_EVENT_ID,
      name: "Demo explore regen",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect(event.id).toBe(DEMO_EVENT_ID);
    const fresh = regenerateDemoHostSecret();
    expect(fresh).toBeTruthy();
    expect(fresh).not.toBe(oldSecret);
    expect(verifyHostSecret(DEMO_EVENT_ID, oldSecret)).toBe(false);
    expect(verifyHostSecret(DEMO_EVENT_ID, fresh)).toBe(true);
  });
});
