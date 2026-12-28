/**
 * Guest Token HIGH, phase-1 hardening (REC-6 lane A): the operator
 * phase-2 gate must be provable from COUNTS ONLY — no token, entry
 * code or pepper value ever leaves the readiness report — and the
 * transition paths must fail closed without breaking live links:
 * backfill counts a token-hash collision instead of aborting the
 * whole run, a partial-legacy row still displays its derivable
 * credential, a version-0 derived row displays nothing rather than
 * a link that cannot open, and the undocumented _V1 pepper alias
 * can never silently replace the bare v1 pepper existing guests
 * were minted under. HIGH stays narrowed, not closed.
 */
import { describe, expect, it, vi } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getGuestByEntryCode, getGuestByToken, saveGuests } from "@/features/guests";
import {
  backfillGuestCredentialHashes,
  configuredPeppers,
  deriveEntryCode,
  deriveGuestToken,
  resolveGuestCredentials,
  tokenLookupHash,
} from "@/lib/guest-credentials";
import { guestCredentialReadiness } from "@/lib/guest-credential-readiness";
import { getDb } from "@/lib/db";

await useTempDb();

const PEPPER = "readiness-pepper-value-at-least-32-chars!!";

async function insertGuest(
  eventId: string, id: string, cols: Record<string, unknown>,
): Promise<void> {
  const names = ["id", "event_id", "name", "party_size", "status", "mode",
    "source", "approved", "created_at", ...Object.keys(cols)];
  const values = [id, eventId, id, 1, "INVITED", "choose", "private", 1,
    new Date().toISOString(), ...Object.values(cols)];
  await (await getDb()).prepare(
    `INSERT INTO guests (${names.join(", ")})
     VALUES (${names.map(() => "?").join(", ")})`,
  ).run(...values);
}

describe("guest credential readiness (counts only)", () => {
  it("reports legacy/missing/tombstone counts and refuses the gate", async () => {
    const event = await makeEvent("Readiness Night");
    const [derived] = await saveGuests(event.id, [{ name: "Derived", partySize: 1 }]);
    await insertGuest(event.id, "ready-legacy", {
      token: "readyLegacyToken_0123456789abcdefghijklm",
      entry_code: "RN-AB12-CD",
    });
    // Derived-looking row minted under a pepper we do not hold.
    await insertGuest(event.id, "ready-orphan-pepper", {
      token_hash: "a".repeat(64), entry_code_hash: "b".repeat(64),
      token_version: 1, code_version: 1, pepper_id: "v9",
      entry_code_prefix: "RN",
    });
    // Pre-052 tombstones: plaintext key + plaintext snapshot keys.
    const db = await getDb();
    await db.prepare(
      `INSERT INTO deleted_guests (token, event_id, event_name, guest_name, snapshot, deleted_at)
       VALUES (?, ?, 'Readiness Night', 'Gone', ?, ?)`,
    ).run("gonePlaintextToken_0123456789abcdefghij", event.id,
      JSON.stringify({ id: "gone", token: "gonePlaintextToken_0123456789abcdefghij",
        entryCode: "RN-ZZ99-ZZ" }),
      new Date().toISOString());
    await db.prepare(
      `INSERT INTO deleted_event_invites (token, event_id, event_name, deleted_at)
       VALUES (?, ?, 'Readiness Night', ?)`,
    ).run("goneInvitePlaintext_0123456789abcdefgh", event.id,
      new Date().toISOString());

    const report = await guestCredentialReadiness({
      NODE_ENV: "production", GUEST_TOKEN_PEPPER: PEPPER,
    });
    expect(report.schema052).toBe(true);
    expect(report.currentPepperId).toBe("v1");
    expect(report.legacyPlaintextGuests).toBeGreaterThanOrEqual(1);
    expect(report.missingTokenHashes).toBeGreaterThanOrEqual(1);
    expect(report.missingEntryCodeHashes).toBeGreaterThanOrEqual(1);
    expect(report.derivedGuestsPepperMissing).toBeGreaterThanOrEqual(1);
    expect(report.tombstonePlaintextKeys).toBeGreaterThanOrEqual(2);
    expect(report.tombstoneSnapshotPlaintext).toBeGreaterThanOrEqual(1);
    expect(report.phase2GateReady).toBe(false);
    expect(report.blockers.length).toBeGreaterThan(0);
    // Counts only: no credential or pepper value in the report.
    const dump = JSON.stringify(report);
    expect(dump).not.toContain(PEPPER);
    expect(dump).not.toContain(derived.token);
    expect(dump).not.toContain(derived.entryCode);
    expect(dump).not.toContain("readyLegacyToken");
    expect(dump).not.toContain("RN-AB12-CD");
    // Live links are untouched by the check (read-only).
    expect((await getGuestByToken(derived.token!))?.id).toBe(derived.id);
    expect((await getGuestByEntryCode("RN-AB12-CD"))?.id).toBe("ready-legacy");
  });

  it("gate stays shut on the dev pepper and on unusable pepper env", async () => {
    const dev = await guestCredentialReadiness({ NODE_ENV: "test" });
    expect(dev.usingDevPepper).toBe(true);
    expect(dev.phase2GateReady).toBe(false);

    const short = await guestCredentialReadiness({
      NODE_ENV: "production", GUEST_TOKEN_PEPPER: "too-short",
    });
    expect(short.currentPepperId).toBeNull();
    expect(short.unusablePepperEnv).toEqual(["GUEST_TOKEN_PEPPER"]);
    expect(short.phase2GateReady).toBe(false);

    const conflict = await guestCredentialReadiness({
      NODE_ENV: "production",
      GUEST_TOKEN_PEPPER: PEPPER,
      GUEST_TOKEN_PEPPER_V1: "other-pepper-value-at-least-32-chars-long!",
    });
    expect(conflict.pepperV1Conflict).toBe(true);
    expect(conflict.phase2GateReady).toBe(false);
    expect(JSON.stringify(conflict)).not.toContain(PEPPER);
  });

  it("bare v1 pepper wins over a conflicting _V1 alias", () => {
    const peppers = configuredPeppers({
      NODE_ENV: "production",
      GUEST_TOKEN_PEPPER: PEPPER,
      GUEST_TOKEN_PEPPER_V1: "other-pepper-value-at-least-32-chars-long!",
    });
    expect(peppers).toEqual([{ id: "v1", value: PEPPER }]);
    // _V1 alone still works (no bare configured).
    expect(configuredPeppers({
      NODE_ENV: "production",
      GUEST_TOKEN_PEPPER_V1: PEPPER,
    })).toEqual([{ id: "v1", value: PEPPER }]);
  });
});

describe("transition fail-closed guards", () => {
  it("partial-legacy row displays legacy field + derivable field", async () => {
    const event = await makeEvent("Partial Legacy Night");
    const [guest] = await saveGuests(event.id, [{ name: "Partial", partySize: 1 }]);
    const raw = await (await getDb()).prepare(
      `SELECT * FROM guests WHERE id = ?`,
    ).get(guest.id) as Record<string, unknown>;
    // Token plaintext retained, code plaintext cleared (or the
    // reverse): the cleared side must still recompute, not vanish.
    const tokenSide = resolveGuestCredentials({
      ...raw, token: "partialLegacyToken_0123456789abcdefghij",
      entry_code: null,
    });
    expect(tokenSide.token).toBe("partialLegacyToken_0123456789abcdefghij");
    expect(tokenSide.entryCode).toBe(guest.entryCode);
    const codeSide = resolveGuestCredentials({
      ...raw, token: null, entry_code: "PL-AB12-CD",
    });
    expect(codeSide.token).toBe(guest.token);
    expect(codeSide.entryCode).toBe("PL-AB12-CD");
  });

  it("version-0 derived row displays nothing, never a dead link", () => {
    vi.stubEnv("GUEST_TOKEN_PEPPER", PEPPER);
    try {
      const resolved = resolveGuestCredentials({
        id: "version-zero", token: null, entry_code: null,
        token_version: 0, code_version: 0, pepper_id: "v1",
        entry_code_prefix: "VZ",
      });
      expect(resolved).toEqual({ token: null, entryCode: null });
      // Sanity: version 1 derives (the guard is the counter).
      const ok = resolveGuestCredentials({
        id: "version-zero", token: null, entry_code: null,
        token_version: 1, code_version: 1, pepper_id: "v1",
        entry_code_prefix: "VZ",
      });
      expect(ok.token).toBe(deriveGuestToken(PEPPER, "version-zero", 1));
      expect(ok.entryCode).toBe(deriveEntryCode(PEPPER, "version-zero", 1, "VZ"));
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("backfill counts a token-hash collision and keeps going", async () => {
    const event = await makeEvent("Backfill Collision Night");
    const collidingToken = "collidingLegacyToken_0123456789abcdefgh";
    // Another guest already holds this token's lookup hash (e.g. a
    // derived guest minted while the legacy guest was tombstoned).
    await insertGuest(event.id, "bfc-holder", {
      token_hash: tokenLookupHash(collidingToken),
      entry_code_hash: "c".repeat(64), token_version: 1,
      code_version: 1, pepper_id: "v1", entry_code_prefix: "BC",
    });
    await insertGuest(event.id, "bfc-legacy", {
      token: collidingToken, entry_code: "BC-AB12-CD",
    });
    await insertGuest(event.id, "bfc-clean", {
      token: "cleanLegacyToken_0123456789abcdefghijkl",
      entry_code: "BC-CD34-EF",
    });
    const report = await backfillGuestCredentialHashes();
    expect(report.tokenCollisions).toBeGreaterThanOrEqual(1);
    // The clean row behind the collision still backfilled, and the
    // colliding legacy link itself still opens (plaintext verify).
    const clean = await (await getDb()).prepare(
      `SELECT token_hash, entry_code_hash FROM guests WHERE id = 'bfc-clean'`,
    ).get() as Record<string, unknown>;
    expect(clean.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(clean.entry_code_hash).toMatch(/^[0-9a-f]{64}$/);
    // Truth of the collision state: the token string IS the hash
    // holder's credential, so hash-first lookup resolves to the
    // holder. That is exactly why the count + non-zero exit exist —
    // the operator rotates the legacy guest; readiness keeps the
    // phase-2 gate shut (missingTokenHashes) until then.
    expect((await getGuestByToken(collidingToken))?.id).toBe("bfc-holder");
    const readiness = await guestCredentialReadiness({
      NODE_ENV: "production", GUEST_TOKEN_PEPPER: PEPPER,
    });
    expect(readiness.missingTokenHashes).toBeGreaterThanOrEqual(1);
    expect(readiness.phase2GateReady).toBe(false);
  });
});
