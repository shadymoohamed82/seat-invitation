/**
 * Recovery6 Lane B: door PIN slow-hash migration + team invite
 * bound-email mitigation. Fail-first: new PINs must be salted
 * scrypt (not fast unsalted sha256, not plaintext); legacy rows
 * keep opening the door and upgrade on first successful verify;
 * a bound-email seat's unverified state is visible to those who
 * manage people; an invite whose creator lost power cannot be
 * accepted even if revocation was bypassed/raced.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import {
  doorPinMatches, getEvent, hashDoorPin, updateEventSettings,
  verifyDoorPin, upgradeDoorPinIfLegacy, doorPinNeedsUpgrade,
} from "@/features/events";
import {
  acceptInvite, createInvite, createWorkspace, listMembers,
} from "@/features/team";
import { makeEvent, useTempDb } from "./setup";

const PW = "correct-horse-battery-staple";
beforeEach(async () => { await useTempDb(); });
afterEach(() => { delete process.env.TEAM_WORKSPACES; });

describe("door PIN slow-hash migration", () => {
  it("a newly set PIN is stored salted-scrypt, never sha256/plaintext", async () => {
    const event = await makeEvent(`PIN ${Date.now()}`);
    await updateEventSettings(event.id, { doorPin: "2468" }, "host");
    const stored = (await getEvent(event.id))!.doorPin!;
    expect(stored.startsWith("scrypt-pin$v1$")).toBe(true);
    expect(stored).not.toContain("2468");
    expect(await verifyDoorPin(stored, "2468")).toBe(true);
    expect(await verifyDoorPin(stored, "٢٤٦٨")).toBe(true);
    expect(await verifyDoorPin(stored, "0000")).toBe(false);
    expect(doorPinNeedsUpgrade(stored)).toBe(false);
    // Salted: same PIN set again stores a different value.
    await updateEventSettings(event.id, { doorPin: "2468" }, "host");
    expect((await getEvent(event.id))!.doorPin).not.toBe(stored);
  });

  it("legacy sha256 and plaintext rows still open, then upgrade in place", async () => {
    const event = await makeEvent(`Legacy ${Date.now()}`);
    const db = await getDb();
    for (const legacy of [hashDoorPin("1357"), "1357"]) {
      await db.prepare("UPDATE events SET door_pin = ? WHERE id = ?").run(legacy, event.id);
      expect(doorPinNeedsUpgrade(legacy)).toBe(true);
      expect(await verifyDoorPin(legacy, "1357")).toBe(true);
      expect(await verifyDoorPin(legacy, "9999")).toBe(false);
      // Wrong PIN must not upgrade (no oracle, no write).
      expect(await upgradeDoorPinIfLegacy(event.id, legacy, "9999")).toBe(false);
      expect((await getEvent(event.id))!.doorPin).toBe(legacy);
      expect(await upgradeDoorPinIfLegacy(event.id, legacy, "1357")).toBe(true);
      const upgraded = (await getEvent(event.id))!.doorPin!;
      expect(upgraded.startsWith("scrypt-pin$v1$")).toBe(true);
      expect(await verifyDoorPin(upgraded, "1357")).toBe(true);
      // CAS: a stale caller holding the old value cannot overwrite.
      expect(await upgradeDoorPinIfLegacy(event.id, legacy, "1357")).toBe(false);
      expect((await getEvent(event.id))!.doorPin).toBe(upgraded);
    }
  });

  it("tampered scrypt params refuse instead of weakening/DoS", async () => {
    const event = await makeEvent(`Tamper ${Date.now()}`);
    await updateEventSettings(event.id, { doorPin: "2468" }, "host");
    const stored = (await getEvent(event.id))!.doorPin!;
    expect(await verifyDoorPin(stored.replace("$4096$", "$2$"), "2468")).toBe(false);
    expect(await verifyDoorPin("scrypt-pin$v1$999999999$8$1$00$00", "2468")).toBe(false);
    expect(doorPinMatches(stored, "2468")).toBe(false); // sync legacy path never accepts new form
  });
});

describe("team bound-email mitigation", () => {
  it("owner sees the seat email is unverified; member sees no identity", async () => {
    process.env.TEAM_WORKSPACES = "on";
    const { account: owner } = await createAccount("o6@example.com", PW);
    const { account: mate } = await createAccount("m6@example.com", PW);
    const ws = await createWorkspace(owner.id, "Acme6");
    if (!ws.ok) throw new Error("ws");
    const inv = await createInvite(owner.id, ws.value.id, "member", "m6@example.com");
    if (!inv.ok) throw new Error("inv");
    expect((await acceptInvite(mate.id, mate.email, inv.value.token)).ok).toBe(true);
    const asOwner = await listMembers(owner.id, ws.value.id);
    if (!asOwner.ok) throw new Error("list");
    const seat = asOwner.value.find((m) => m.accountId === mate.id)!;
    expect(seat.email).toBe("m6@example.com");
    expect(seat.emailVerified).toBe(false);
    const asMate = await listMembers(mate.id, ws.value.id);
    if (!asMate.ok) throw new Error("list2");
    expect(asMate.value.every((m) => m.email === null && m.emailVerified === null)).toBe(true);
  });

  it("invite dies if its creator lost power, even bypassing revocation", async () => {
    process.env.TEAM_WORKSPACES = "on";
    const { account: owner } = await createAccount("o7@example.com", PW);
    const { account: admin } = await createAccount("a7@example.com", PW);
    const { account: mate } = await createAccount("m7@example.com", PW);
    const ws = await createWorkspace(owner.id, "Acme7");
    if (!ws.ok) throw new Error("ws");
    const invA = await createInvite(owner.id, ws.value.id, "admin", "a7@example.com");
    if (!invA.ok) throw new Error("invA");
    expect((await acceptInvite(admin.id, admin.email, invA.value.token)).ok).toBe(true);
    const inv = await createInvite(admin.id, ws.value.id, "member", "m7@example.com");
    if (!inv.ok) throw new Error("inv");
    // Simulate the race/bypass: creator row gone, invite not revoked.
    const db = await getDb();
    await db.prepare("DELETE FROM workspace_members WHERE workspace_id = ? AND account_id = ?")
      .run(ws.value.id, admin.id);
    expect(await acceptInvite(mate.id, mate.email, inv.value.token))
      .toEqual({ ok: false, reason: "not-found" });
    const members = await listMembers(owner.id, ws.value.id);
    if (!members.ok) throw new Error("list");
    expect(members.value.some((m) => m.accountId === mate.id)).toBe(false);
  });
});
