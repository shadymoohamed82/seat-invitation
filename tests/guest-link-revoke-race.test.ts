/**
 * Lane C — revoke guest link under concurrency (Postgres dialect
 * path, pg-mem).
 *
 * Defect pinned: revokeGuestLink read token_version/code_version,
 * added 1 in JS, then wrote the derived credentials — no row lock,
 * no CAS, no atomic increment. Two concurrent revokes on Postgres
 * (production) both read version N, both mint version N+1, and
 * write the SAME token + entry code: the second revoke does not
 * invalidate the credential the first one handed out, so a link
 * the host believes they killed twice is still live. SQLite hides
 * this (BEGIN IMMEDIATE serialises writers); pg-mem interleaves
 * statements at every await like real Postgres connections do,
 * which is what makes the race visible here. What pg-mem cannot
 * prove is row-lock enforcement (it parses FOR UPDATE but does
 * not enforce it — booking-party-race precedent), so the fix must
 * be a single-statement atomic guard, not a lock clause alone.
 *
 * Sibling pinned: entry-code allocation clash-checks with a SELECT
 * before writing, so a code minted concurrently by another
 * transaction (invisible to that SELECT) collides on the
 * uq_guests_entry_code_hash unique index at apply time and fails
 * the WHOLE transaction (a guest import, a registration, a
 * revoke) instead of bumping the version and retrying. The
 * collision test below reproduces exactly that apply-time state:
 * allocation already passed its clash check, the hash being
 * written is already owned by another guest.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { __setDbForTests, closeDb, getDb, row, withTransaction } from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import { ensureVenues } from "@/features/seating";
import { createEvent } from "@/features/events";
import {
  getGuestByEntryCode,
  getGuestById,
  getGuestByToken,
  revokeGuestLink,
  saveGuests,
} from "@/features/guests";
import {
  allocateGuestCredentials,
  applyGuestCredentials,
  currentPepper,
  deriveEntryCode,
  deriveGuestToken,
  entryCodeLookupHash,
} from "@/lib/guest-credentials";

beforeAll(async () => {
  await __setDbForTests(await createPgMemAdapter());
});

afterAll(async () => {
  await closeDb();
});

const uniq = () => `${Date.now()}-${Math.random()}`;

async function makeEvent(name: string) {
  await ensureVenues();
  return createEvent({
    name: `${name} ${uniq()}`,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
}

async function rawGuest(id: string) {
  return row<Record<string, unknown>>(
    await (await getDb()).prepare(`SELECT * FROM guests WHERE id = ?`).get(id),
  )!;
}

describe("revokeGuestLink — concurrent revokes each invalidate the previous", () => {
  it("two racing revokes advance both versions twice; the first mint is dead", async () => {
    const event = await makeEvent("Revoke Race Night");
    const [guest] = await saveGuests(event.id, [
      { name: "Forwarded Twice", partySize: 1 },
    ]);
    const before = await rawGuest(guest.id);
    const v0 = Number(before.token_version);
    const c0 = Number(before.code_version);
    const pepper = currentPepper()!.value;
    const prefix = before.entry_code_prefix as string;

    await Promise.all([
      revokeGuestLink(guest.id, "host"),
      revokeGuestLink(guest.id, "host"),
    ]);

    const after = await rawGuest(guest.id);
    // Each revoke landed its own version — neither overwrote the
    // other's mint with the same derived credential.
    expect(Number(after.token_version)).toBe(v0 + 2);
    expect(Number(after.code_version)).toBe(c0 + 2);
    // The credential minted by the FIRST of the two revokes
    // (version v0+1) is dead: the second revoke killed it.
    expect(
      await getGuestByToken(deriveGuestToken(pepper, guest.id, v0 + 1)),
    ).toBeUndefined();
    expect(
      await getGuestByEntryCode(
        deriveEntryCode(pepper, guest.id, c0 + 1, prefix),
      ),
    ).toBeUndefined();
    // The surviving credential is the second mint and it works.
    const survivor = await getGuestById(guest.id);
    expect(survivor?.token).toBe(deriveGuestToken(pepper, guest.id, v0 + 2));
    expect(survivor?.token).not.toBe(guest.token);
    expect((await getGuestByToken(survivor!.token!))?.id).toBe(guest.id);
    expect(
      (await getGuestByEntryCode(survivor!.entryCode!))?.id,
    ).toBe(guest.id);
  });

  it("a revoke storm still lands one version per revoke", async () => {
    const event = await makeEvent("Revoke Storm Night");
    const [guest] = await saveGuests(event.id, [
      { name: "Storm Guest", partySize: 1 },
    ]);
    const before = await rawGuest(guest.id);
    const v0 = Number(before.token_version);

    await Promise.all(
      Array.from({ length: 4 }, () => revokeGuestLink(guest.id, "host")),
    );

    const after = await rawGuest(guest.id);
    expect(Number(after.token_version)).toBe(v0 + 4);
    expect(Number(after.code_version)).toBe(Number(before.code_version) + 4);
    const pepper = currentPepper()!.value;
    for (let v = v0 + 1; v < v0 + 4; v++) {
      expect(
        await getGuestByToken(deriveGuestToken(pepper, guest.id, v)),
      ).toBeUndefined();
    }
  });
});

describe("applyGuestCredentials — apply-time collision bumps and retries", () => {
  it("entry-code hash already owned by another guest: bump, re-derive, land", async () => {
    const event = await makeEvent("Code Collision Night");
    const [owner, newcomer] = await saveGuests(event.id, [
      { name: "Code Owner", partySize: 1 },
      { name: "Code Newcomer", partySize: 1 },
    ]);
    const ownerRaw = await rawGuest(owner.id);
    const pepper = currentPepper()!.value;

    // Allocation for the newcomer passed its clash check; a racing
    // transaction then committed the owner's code first — the
    // exact state apply meets when the unique index fires.
    const cred = await allocateGuestCredentials(await getDb(), {
      guestId: newcomer.id,
      eventName: event.name,
      tokenVersion: 5,
      codeVersion: 5,
      excludeGuestId: newcomer.id,
    });
    cred.entryCode = owner.entryCode!;
    cred.entryCodeHash = ownerRaw.entry_code_hash as string;

    await withTransaction(async (tx) => {
      await applyGuestCredentials(tx, newcomer.id, cred);
    });

    // The version bumped past the collision and the stored hash is
    // the re-derived code at the bumped version — the transaction
    // did not die on the unique index.
    expect(cred.codeVersion).toBe(6);
    const expectedCode = deriveEntryCode(
      pepper, newcomer.id, 6, cred.entryCodePrefix,
    );
    expect(cred.entryCode).toBe(expectedCode);
    const after = await rawGuest(newcomer.id);
    expect(Number(after.code_version)).toBe(6);
    expect(after.entry_code_hash).toBe(
      entryCodeLookupHash(pepper, expectedCode),
    );
    expect((await getGuestByEntryCode(expectedCode))?.id).toBe(newcomer.id);
    // The owner's code still resolves to the owner, untouched.
    expect((await getGuestByEntryCode(owner.entryCode!))?.id).toBe(owner.id);
  });

  it("token hash already owned by another guest: bump, re-derive, land", async () => {
    const event = await makeEvent("Token Collision Night");
    const [owner, newcomer] = await saveGuests(event.id, [
      { name: "Token Owner", partySize: 1 },
      { name: "Token Newcomer", partySize: 1 },
    ]);
    const ownerRaw = await rawGuest(owner.id);
    const pepper = currentPepper()!.value;

    const cred = await allocateGuestCredentials(await getDb(), {
      guestId: newcomer.id,
      eventName: event.name,
      tokenVersion: 5,
      codeVersion: 5,
      excludeGuestId: newcomer.id,
    });
    cred.token = owner.token!;
    cred.tokenHash = ownerRaw.token_hash as string;

    await withTransaction(async (tx) => {
      await applyGuestCredentials(tx, newcomer.id, cred);
    });

    expect(cred.tokenVersion).toBe(6);
    expect(cred.token).toBe(deriveGuestToken(pepper, newcomer.id, 6));
    const after = await rawGuest(newcomer.id);
    expect(Number(after.token_version)).toBe(6);
    expect((await getGuestByToken(cred.token))?.id).toBe(newcomer.id);
    expect((await getGuestByToken(owner.token!))?.id).toBe(owner.id);
  });
});
