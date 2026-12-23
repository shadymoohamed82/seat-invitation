/**
 * Lane C — recordLinkResend internal path + audit-row correctness.
 * Phone proof is identifiers, not a secret: the recording function
 * itself must never yield the bearer invite path for it (the route
 * discarding the return value is one forgotten line from a leak).
 * Audit rows: one row per guest+method per hour (retry/double-tap
 * refreshes it, never duplicates), tenant-scoped on write and read,
 * host list bounded and carrying no token/code/phone/internal field.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { listLinkResends, recordLinkResend, saveGuests } from "@/features/guests";

await useTempDb();

const uniq = () => `${Date.now()}-${Math.random()}`;

describe("recordLinkResend path exposure", () => {
  it("phone records for the host but returns no invite path or token", async () => {
    const event = await makeEvent(`ResendAudit Phone ${uniq()}`);
    const [g] = await saveGuests(event.id, [
      { name: "Phone Guest", partySize: 1, phone: "+201001112222" },
    ]);
    const result = await recordLinkResend(g, "phone");
    expect(result).toBeNull();
    const resends = await listLinkResends(event.id);
    expect(resends).toHaveLength(1);
    expect(resends[0].method).toBe("phone");
    // Host row shape is exactly the four host-visible fields.
    expect(Object.keys(resends[0]).sort()).toEqual(
      ["guestId", "guestName", "method", "requestedAt"].sort(),
    );
    const serialized = JSON.stringify(resends);
    expect(serialized).not.toContain(g.token!);
    expect(serialized).not.toContain(g.entryCode!);
    expect(serialized).not.toContain("01001112222");
    expect(serialized).not.toContain("/invite/");
  });

  it("entry-code returns the path; repeats refresh one audit row, not duplicates", async () => {
    const event = await makeEvent(`ResendAudit Code ${uniq()}`);
    const [g] = await saveGuests(event.id, [{ name: "Code Guest", partySize: 1 }]);
    expect(await recordLinkResend(g, "entry-code")).toBe(`/invite/${g.token}`);
    expect(await recordLinkResend(g, "entry-code")).toBe(`/invite/${g.token}`);
    expect(await recordLinkResend(g, "phone")).toBeNull();
    expect(await recordLinkResend(g, "phone")).toBeNull();
    const resends = await listLinkResends(event.id);
    // One row per method — a double-tap/retry is one host-visible ask.
    expect(resends).toHaveLength(2);
    expect(resends.map((r) => r.method).sort()).toEqual(["entry-code", "phone"]);
  });

  it("a stale/revoked snapshot token yields no path (revoke race)", async () => {
    const event = await makeEvent(`ResendAudit Stale ${uniq()}`);
    const [g] = await saveGuests(event.id, [{ name: "Stale Guest", partySize: 1 }]);
    // Snapshot taken before a link revocation rotated the token:
    // proving the OLD entry code must not hand out the current link.
    const stale = { ...g, token: "revoked-old-token" };
    expect(await recordLinkResend(stale, "entry-code")).toBeNull();
  });

  it("foreign-tenant snapshot records nothing and yields no path", async () => {
    const eventA = await makeEvent(`ResendAudit A ${uniq()}`);
    const eventB = await makeEvent(`ResendAudit B ${uniq()}`);
    const [g] = await saveGuests(eventA.id, [{ name: "Tenant Guest", partySize: 1 }]);
    const foreign = { ...g, eventId: eventB.id };
    expect(await recordLinkResend(foreign, "entry-code")).toBeNull();
    expect(await recordLinkResend(foreign, "phone")).toBeNull();
    expect(await listLinkResends(eventA.id)).toHaveLength(0);
    expect(await listLinkResends(eventB.id)).toHaveLength(0);
  });
});

describe("listLinkResends tenant scoping + bound", () => {
  it("a corrupt cross-event row never surfaces the foreign guest's name", async () => {
    const eventA = await makeEvent(`ResendAudit CorruptA ${uniq()}`);
    const eventB = await makeEvent(`ResendAudit CorruptB ${uniq()}`);
    const [foreignGuest] = await saveGuests(eventB.id, [
      { name: "Foreign Secret Name", partySize: 1 },
    ]);
    const db = await getDb();
    // Simulate a pre-composite-FK / corrupt legacy row: event A's
    // resend row naming event B's guest.
    await db.prepare("PRAGMA foreign_keys = OFF").run();
    try {
      await db
        .prepare(
          `INSERT INTO guest_link_resends (id, event_id, guest_id, method, requested_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(`corrupt-${uniq()}`, eventA.id, foreignGuest.id, "phone", new Date().toISOString());
    } finally {
      await db.prepare("PRAGMA foreign_keys = ON").run();
    }
    const resends = await listLinkResends(eventA.id);
    expect(JSON.stringify(resends)).not.toContain("Foreign Secret Name");
    expect(resends).toHaveLength(0);
  });

  it("host list is bounded to the newest 50 rows", async () => {
    const event = await makeEvent(`ResendAudit Bound ${uniq()}`);
    const guests = await saveGuests(
      event.id,
      Array.from({ length: 55 }, (_, i) => ({ name: `Bound Guest ${i}`, partySize: 1 })),
    );
    const db = await getDb();
    for (const [i, g] of guests.entries()) {
      await db
        .prepare(
          `INSERT INTO guest_link_resends (id, event_id, guest_id, method, requested_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(
          `bound-${i}-${uniq()}`,
          event.id,
          g.id,
          "phone",
          new Date(Date.now() + i * 1000).toISOString(),
        );
    }
    const resends = await listLinkResends(event.id);
    expect(resends).toHaveLength(50);
    expect(resends[0].guestName).toBe("Bound Guest 54");
  });
});

describe("recordLinkResend dedupe race", () => {
  it("concurrent asks by the same guest+method land as ONE audit row", async () => {
    const event = await makeEvent(`ResendAudit Race ${uniq()}`);
    const [g] = await saveGuests(event.id, [{ name: "Race Guest", partySize: 1 }]);
    // Double-tap / retry storm: every ask checks for a recent row
    // before any of them inserts — check-then-insert must not
    // duplicate the host-visible ask.
    const phone = await Promise.all(
      Array.from({ length: 8 }, () => recordLinkResend(g, "phone")),
    );
    expect(phone).toEqual(Array(8).fill(null));
    const code = await Promise.all(
      Array.from({ length: 8 }, () => recordLinkResend(g, "entry-code")),
    );
    expect(code).toEqual(Array(8).fill(`/invite/${g.token}`));
    const resends = await listLinkResends(event.id);
    expect(resends).toHaveLength(2);
    expect(resends.map((r) => r.method).sort()).toEqual(["entry-code", "phone"]);
  });

  it("an ask more than an hour after the last one is a new history row", async () => {
    const event = await makeEvent(`ResendAudit History ${uniq()}`);
    const [g] = await saveGuests(event.id, [{ name: "History Guest", partySize: 1 }]);
    const db = await getDb();
    await db
      .prepare(
        `INSERT INTO guest_link_resends (id, event_id, guest_id, method, requested_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        `history-${uniq()}`,
        event.id,
        g.id,
        "phone",
        new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
      );
    expect(await recordLinkResend(g, "phone")).toBeNull();
    // History is kept: dedupe is a rolling hour, never one row
    // per guest+method forever (a plain UNIQUE would break this).
    expect(await listLinkResends(event.id)).toHaveLength(2);
  });
});
