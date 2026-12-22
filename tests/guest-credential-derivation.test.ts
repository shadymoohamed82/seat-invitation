/**
 * Guest token + entry code at rest (2026-12-21, Option C derivation,
 * phase 1 expand+backfill): new/rotated guests store NO usable
 * credential — token/entry_code columns are NULL, only lookup hashes
 * + version counters + pepper id. Re-display recomputes. Legacy
 * plaintext rows keep working (hash-first lookup, plaintext verify
 * fallback during transition, lazy hash backfill) so existing live
 * links never break before the operator sets the pepper; creation
 * fails closed in production when the pepper is unset.
 */
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { useTempDb, makeEvent } from "./setup";
import {
  buildGuestCsv,
  findGuestForResend,
  getDeletedGuestByToken,
  getGuestByEntryCode,
  getGuestById,
  getGuestByToken,
  listGuests,
  removeGuest,
  restoreGuest,
  revokeGuestLink,
  saveGuests,
} from "@/features/guests";
import { deleteEvent, getDeletedEventByToken } from "@/features/events";
import {
  allocateGuestCredentials,
  backfillGuestCredentialHashes,
  configuredPeppers,
  deriveEntryCode,
  entryCodeLookupHash,
  lazyBackfillGuestHashes,
} from "@/lib/guest-credentials";
import { getDb } from "@/lib/db";

await useTempDb();

async function rawGuest(id: string) {
  return (await getDb())
    .prepare(`SELECT * FROM guests WHERE id = ?`)
    .get(id) as Promise<Record<string, unknown>>;
}

describe("derived guest credentials (phase 1)", () => {
  it("new guest: no usable token/code at rest, journeys unchanged", async () => {
    const event = await makeEvent("Meridian Labs Annual Dinner");
    const [guest] = await saveGuests(event.id, [{ name: "Layla", partySize: 2 }]);
    expect(guest.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(guest.entryCode).toMatch(/^ML-[A-Z0-9]{4}-[A-Z0-9]{2}$/);

    const raw = await rawGuest(guest.id);
    expect(raw.token).toBeNull();
    expect(raw.entry_code).toBeNull();
    expect(raw.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(raw.entry_code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(raw.pepper_id).toBeTruthy();
    const dump = JSON.stringify(raw);
    expect(dump).not.toContain(guest.token);
    expect(dump).not.toContain(guest.entryCode);

    // Lookup by hash, re-display by recompute: identical everywhere.
    expect((await getGuestByToken(guest.token!))?.id).toBe(guest.id);
    expect((await getGuestByEntryCode(guest.entryCode!))?.id).toBe(guest.id);
    expect((await getGuestById(guest.id))?.token).toBe(guest.token);
    const listed = (await listGuests(event.id)).find((g) => g.id === guest.id);
    expect(listed?.token).toBe(guest.token);
    expect(listed?.entryCode).toBe(guest.entryCode);
    const resend = await findGuestForResend({
      entryCode: guest.entryCode!, name: "Layla",
    });
    expect(resend?.token).toBe(guest.token);
    expect(await buildGuestCsv(event.id)).toContain(guest.entryCode);
    // Wrong credentials fail closed.
    expect(await getGuestByToken("A".repeat(43))).toBeUndefined();
    expect(await getGuestByEntryCode("ML-XXXX-XX")).toBeUndefined();
  });

  it("entry codes stay unique across a bulk import", async () => {
    const event = await makeEvent("Unique Codes Night");
    const guests = await saveGuests(
      event.id,
      Array.from({ length: 60 }, (_, i) => ({ name: `Guest ${i}`, partySize: 1 })),
    );
    expect(new Set(guests.map((g) => g.entryCode)).size).toBe(60);
    expect(new Set(guests.map((g) => g.token)).size).toBe(60);
  });

  it("legacy plaintext row: link+code keep working, hashes backfill lazily", async () => {
    const event = await makeEvent("Legacy Wedding");
    const legacyToken = "legacyTokenValue_0123456789abcdefghijklmnop";
    await (await getDb()).prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
       VALUES (?, ?, 'Old Guest', 1, ?, 'LW-AB12-CD', 'INVITED', 'choose', 'private', 1, ?)`,
    ).run("legacy-guest-1", event.id, legacyToken, new Date().toISOString());

    const byToken = await getGuestByToken(legacyToken);
    expect(byToken?.id).toBe("legacy-guest-1");
    expect(byToken?.token).toBe(legacyToken); // re-display during transition
    expect(byToken?.entryCode).toBe("LW-AB12-CD");
    const raw = await rawGuest("legacy-guest-1");
    expect(raw.token_hash).toMatch(/^[0-9a-f]{64}$/); // lazy backfill
    expect((await getGuestByEntryCode("LW-AB12-CD"))?.id).toBe("legacy-guest-1");
    expect((await rawGuest("legacy-guest-1")).entry_code_hash)
      .toMatch(/^[0-9a-f]{64}$/);
  });

  it("backfill fills every legacy hash and reports counts", async () => {
    const event = await makeEvent("Backfill Night");
    const db = await getDb();
    for (const n of [1, 2]) {
      await db.prepare(
        `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
         VALUES (?, ?, ?, 1, ?, ?, 'INVITED', 'choose', 'private', 1, ?)`,
      ).run(`bf-${n}`, event.id, `BF ${n}`, `bfToken${n}_0123456789abcdefghijklmnopqrs`,
        `BN-000${n}-AA`, new Date().toISOString());
    }
    const first = await backfillGuestCredentialHashes();
    expect(first.tokenHashes).toBeGreaterThanOrEqual(2);
    expect(first.entryCodeHashes).toBeGreaterThanOrEqual(2);
    const second = await backfillGuestCredentialHashes();
    expect(second.tokenHashes).toBe(0);
    expect(second.entryCodeHashes).toBe(0);
  });

  it("lazy backfill with a stale record never writes the old hash", async () => {
    const event = await makeEvent("Race Night");
    const db = await getDb();
    await db.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
       VALUES ('race-1', ?, 'Race', 1, 'currentToken_0123456789abcdefghijklmnopq', 'RN-AB12-CD', 'INVITED', 'choose', 'private', 1, ?)`,
    ).run(event.id, new Date().toISOString());
    // Stale snapshot from before a rotation: plaintext A, row holds B.
    await lazyBackfillGuestHashes({
      id: "race-1", token: "staleToken_0123456789abcdefghijklmnopqrs",
      entry_code: "RN-ZZ99-ZZ", token_hash: null, entry_code_hash: null,
    });
    let raw = await rawGuest("race-1");
    expect(raw.token_hash).toBeNull();
    expect(raw.entry_code_hash).toBeNull();
    // Matching snapshot writes both hashes.
    await lazyBackfillGuestHashes({
      id: "race-1", token: "currentToken_0123456789abcdefghijklmnopq",
      entry_code: "RN-AB12-CD", token_hash: null, entry_code_hash: null,
    });
    raw = await rawGuest("race-1");
    expect(raw.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(raw.entry_code_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("revoke rotates by version bump: old dies, new works, nothing plaintext", async () => {
    const event = await makeEvent("Revoke Night");
    const [guest] = await saveGuests(event.id, [{ name: "Omar", partySize: 1 }]);
    const rotated = await revokeGuestLink(guest.id, "host");
    expect(rotated.token).not.toBe(guest.token);
    expect(rotated.entryCode).not.toBe(guest.entryCode);
    expect(await getGuestByToken(guest.token!)).toBeUndefined();
    expect(await getGuestByEntryCode(guest.entryCode!)).toBeUndefined();
    expect((await getGuestByToken(rotated.token!))?.id).toBe(guest.id);
    expect((await getGuestByEntryCode(rotated.entryCode!))?.id).toBe(guest.id);
    const raw = await rawGuest(guest.id);
    expect(raw.token).toBeNull();
    expect(raw.entry_code).toBeNull();
    expect(JSON.stringify(raw)).not.toContain(rotated.token);
  });

  it("production without pepper: creation fails closed, legacy links still open", async () => {
    const event = await makeEvent("Pepper Gate Night");
    const legacyToken = "pepperGateLegacy_0123456789abcdefghijklmnop";
    await (await getDb()).prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
       VALUES ('pepper-legacy', ?, 'Legacy', 1, ?, 'PG-AB12-CD', 'INVITED', 'choose', 'private', 1, ?)`,
    ).run(event.id, legacyToken, new Date().toISOString());

    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GUEST_TOKEN_PEPPER", "");
    try {
      await expect(
        saveGuests(event.id, [{ name: "New", partySize: 1 }]),
      ).rejects.toThrow(/GUEST_TOKEN_PEPPER/);
      // Existing live guest is NOT broken by the missing pepper.
      expect((await getGuestByToken(legacyToken))?.id).toBe("pepper-legacy");
      expect((await getGuestByEntryCode("PG-AB12-CD"))?.id).toBe("pepper-legacy");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("tombstones store hashes only; remove/restore keeps the same link", async () => {
    const event = await makeEvent("Tombstone Night");
    const [guest] = await saveGuests(event.id, [{ name: "Mona", partySize: 1 }]);
    await removeGuest(guest.id);
    const tomb = await (await getDb())
      .prepare(`SELECT * FROM deleted_guests WHERE event_id = ?`)
      .get(event.id) as Record<string, unknown>;
    const dump = JSON.stringify(tomb);
    expect(dump).not.toContain(guest.token);
    expect(dump).not.toContain(guest.entryCode);
    expect((await getDeletedGuestByToken(guest.token!))?.guestName).toBe("Mona");
    expect(await restoreGuest(guest.id, event.id)).toBe(true);
    const restored = await getGuestById(guest.id);
    expect(restored?.token).toBe(guest.token);
    expect(restored?.entryCode).toBe(guest.entryCode);
  });

  it("deleted-event tombstone is hash-only and still answers 410 lookup", async () => {
    const event = await makeEvent("Delete Me Night");
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    expect(await deleteEvent(event.id)).toBe(true);
    const rows = await (await getDb())
      .prepare(`SELECT * FROM deleted_event_invites WHERE event_id = ?`)
      .all(event.id) as Record<string, unknown>[];
    expect(rows.length).toBe(1);
    expect(JSON.stringify(rows)).not.toContain(guest.token);
    expect((await getDeletedEventByToken(guest.token!))?.eventId).toBe(event.id);
  });

  it("F1: allocation clash-checks entry codes under EVERY pepper", async () => {
    const event = await makeEvent("Rotation Clash Night");
    const v1 = "v1-pepper-value-at-least-32-chars-long!!";
    const v2 = "v2-pepper-value-at-least-32-chars-long!!";
    // The code a new guest would derive under v2 at version 1…
    const wouldBe = deriveEntryCode(v2, "clash-new", 1, "RC");
    // …already belongs to an existing guest hashed under v1.
    await (await getDb()).prepare(
      `INSERT INTO guests (id, event_id, name, party_size, entry_code_hash, status, mode, source, approved, created_at)
       VALUES ('clash-old', ?, 'Old', 1, ?, 'INVITED', 'choose', 'private', 1, ?)`,
    ).run(event.id, entryCodeLookupHash(v1, wouldBe), new Date().toISOString());
    vi.stubEnv("GUEST_TOKEN_PEPPER", v1);
    vi.stubEnv("GUEST_TOKEN_PEPPER_V2", v2);
    vi.stubEnv("GUEST_TOKEN_PEPPER_CURRENT", "v2");
    try {
      const cred = await allocateGuestCredentials(await getDb(), {
        guestId: "clash-new", eventName: "Rotation Clash Night",
      });
      expect(cred.entryCode).not.toBe(wouldBe);
      expect(cred.codeVersion).toBeGreaterThan(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("F1: backfill refuses a code that collides under another pepper", async () => {
    const event = await makeEvent("Backfill Clash Night");
    const v1 = "v1-pepper-value-at-least-32-chars-long!!";
    const v2 = "v2-pepper-value-at-least-32-chars-long!!";
    const db = await getDb();
    // Existing derived guest holds BC-AB12-CD hashed under v1.
    await db.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, entry_code_hash, status, mode, source, approved, created_at)
       VALUES ('bf-clash-old', ?, 'Old', 1, ?, 'INVITED', 'choose', 'private', 1, ?)`,
    ).run(event.id, entryCodeLookupHash(v1, "BC-AB12-CD"), new Date().toISOString());
    // Legacy guest carries the same code in plaintext, no hash yet.
    await db.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
       VALUES ('bf-clash-legacy', ?, 'Legacy', 1, 'bfClashToken_0123456789abcdefghijklmnop', 'BC-AB12-CD', 'INVITED', 'choose', 'private', 1, ?)`,
    ).run(event.id, new Date().toISOString());
    vi.stubEnv("GUEST_TOKEN_PEPPER", v1);
    vi.stubEnv("GUEST_TOKEN_PEPPER_V2", v2);
    vi.stubEnv("GUEST_TOKEN_PEPPER_CURRENT", "v2");
    try {
      const report = await backfillGuestCredentialHashes();
      expect(report.entryCodeCollisions).toBeGreaterThanOrEqual(1);
      // Not written: writing the v2 hash would make one code resolve
      // to two guests depending on pepper order (wrong-person door).
      expect((await rawGuest("bf-clash-legacy")).entry_code_hash).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("F2: dev pepper only in explicit development/test, never unset/prod", () => {
    expect(configuredPeppers({ NODE_ENV: "test" })).toHaveLength(1);
    expect(configuredPeppers({ NODE_ENV: "development" })).toHaveLength(1);
    // Operator shell (NODE_ENV unset) must NOT silently get the
    // public dev pepper — backfill there would fake the phase-2 gate.
    expect(configuredPeppers({})).toEqual([]);
    expect(configuredPeppers({ NODE_ENV: "production" })).toEqual([]);
    // The public dev value configured in production is rejected.
    expect(configuredPeppers({
      NODE_ENV: "production",
      GUEST_TOKEN_PEPPER: "seat-invitation-dev-only-guest-pepper-do-not-use-in-prod",
    })).toEqual([]);
  });

  it("F3: legacy remove/restore keeps the door code (hash at removal)", async () => {
    const event = await makeEvent("Legacy Undo Night");
    await (await getDb()).prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
       VALUES ('legacy-undo-1', ?, 'Old Undo', 1, 'legacyUndoToken_0123456789abcdefghijklm', 'LU-AB12-CD', 'INVITED', 'choose', 'private', 1, ?)`,
    ).run(event.id, new Date().toISOString());
    await removeGuest("legacy-undo-1");
    expect(await restoreGuest("legacy-undo-1", event.id)).toBe(true);
    // The restored guest's old door code still resolves to them.
    expect((await getGuestByEntryCode("LU-AB12-CD"))?.id).toBe("legacy-undo-1");
    expect((await rawGuest("legacy-undo-1")).entry_code_hash)
      .toMatch(/^[0-9a-f]{64}$/);
  });

  it("plaintext guest lookup SQL lives only in the named legacy fallback", () => {
    const src = path.join(process.cwd(), "src");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name)) {
          const text = fs.readFileSync(p, "utf8");
          if (/FROM guests WHERE (token|entry_code) = \?/.test(text)) {
            offenders.push(path.relative(process.cwd(), p));
          }
        }
      }
    };
    walk(src);
    expect(offenders.sort()).toEqual([
      "src/features/events/live/fingerprints.ts",
      "src/features/guests/guests.ts",
      "src/lib/guest-credentials.ts",
    ]);
  });
});
