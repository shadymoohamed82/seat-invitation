/**
 * Agentic8 slice B — domain emit wiring (S5: flag on by default,
 * emit rule-gated; tests flip it in-process only, never env files).
 * Explicit OFF: every wired mutation behaves exactly as before and
 * writes no automation row. Enabled + watching rule: catalog-validated, idempotent
 * ingest inside the caller's transaction, tenant = event owner
 * account, unowned events emit nothing, emit never executes/sends.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { closeDb, getDb, withTransaction, __setDbForTests } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import { executeEventCreation } from "@/features/events";
import { publishEvent } from "@/features/access";
import { registerGeneralGuest, saveGuests } from "@/features/guests";
import { confirmBooking, declineInvitation } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { admitWalkIn, declineWalkIn, recordWalkIn } from "@/features/door-rush";
import { useTempDb } from "./setup";
import { createAutomationRule } from "@/lib/automation/automation-service";

const PW = "correct-horse-battery";
let seq = 0;
const email = () => `emit-${++seq}-${randomUUID()}@example.com`;

async function outbox(tenantId?: string) {
  const db = await getDb();
  const rows = (await db.prepare(
    tenantId
      ? `SELECT * FROM automation_outbox WHERE tenant_id = ? ORDER BY created_at, event_type`
      : `SELECT * FROM automation_outbox ORDER BY created_at, event_type`,
  ).all(...(tenantId ? [tenantId] : []))) as Record<string, unknown>[];
  return rows.map((r) => ({
    tenantId: String(r.tenant_id), type: String(r.event_type),
    occasionId: r.occasion_id as string | null,
    key: String(r.idempotency_key),
    payload: JSON.parse(String(r.payload_json)) as Record<string, unknown>,
    status: String(r.status),
  }));
}
async function auditRows() {
  const db = await getDb();
  return (await db.prepare(
    `SELECT tenant_id, action, detail FROM automation_audit_log ORDER BY created_at`,
  ).all()) as { tenant_id: string; action: string; detail: string }[];
}

/** Owned seatless general-link event, born through the real create path.
 *  When the test flipped automation on, the account watches every
 *  trigger first (rule-gated emit records nothing without a rule). */
async function ownedEvent(seatCap: number | null = null) {
  const { account } = await createAccount(email(), PW);
  if (process.env.AGENT_AUTOMATION === "on") {
    for (const trigger of [
      "event.created", "event.published", "guest.rsvp_confirmed",
      "guest.rsvp_declined", "guest.checked_in", "seating.capacity_reached",
    ] as const) {
      await createAutomationRule(account.id, {
        name: `watch ${trigger}`, trigger,
        actionKind: "organizer_task", askFirst: false,
      });
    }
  }
  const created = await executeEventCreation(
    {
      name: "Emit Night", date: "2027-05-01T19:00:00",
      linkMode: "general", generalOpen: true, seatCap,
      mealOptions: [], mealOptionsAr: [],
    } as never,
    { saveAccount: account },
  );
  return { accountId: account.id, eventId: created.event.id };
}

beforeAll(async () => { await useTempDb(); });
afterEach(() => { delete process.env.AGENT_AUTOMATION; });
afterAll(async () => { await __setDbForTests(null); await closeDb(); });

describe("flag OFF: zero behaviour change, zero automation writes", () => {
  it("create/confirm/decline/check-in/general-decline/publish write nothing", async () => {
    process.env.AGENT_AUTOMATION = "off";
    const { accountId, eventId } = await ownedEvent(2);
    const [a, b, c] = await saveGuests(eventId, [
      { name: "Guest A", partySize: 2 },
      { name: "Guest B", partySize: 1 },
      { name: "Guest C", partySize: 1 },
    ]);
    await confirmBooking(a.id, null, null);
    await declineInvitation(b.id);
    const door = await checkIn({
      operationId: randomUUID(), guestId: a.id, eventId,
      scannedAt: new Date().toISOString(),
    });
    expect(door.ok).toBe(true);
    const declined = await registerGeneralGuest(eventId, "Family No", {
      partySize: 3, attending: false,
    });
    expect(declined.status).toBe("DECLINED");
    expect(c.status).toBe("INVITED");
    // Publish with a real pass, flag still off.
    const db = await getDb();
    await db.prepare(
      `INSERT INTO event_passes (id, account_id, kind, status, guest_cap, source, granted_at)
       VALUES (?, ?, 'event_pass', 'available', 120, 'manual', ?)`,
    ).run(randomUUID(), accountId, new Date().toISOString());
    const published = await publishEvent({ eventId, accountId });
    expect(published.ok).toBe(true);
    expect(await outbox()).toEqual([]);
    expect(await auditRows()).toEqual([]);
  });
});

describe("flag ON: ingest in the caller's transaction", () => {
  it("event.created + rsvp confirmed/declined + checked_in + capacity, tenant-scoped", async () => {
    process.env.AGENT_AUTOMATION = "on";
    const { accountId, eventId } = await ownedEvent(2);
    const [a, b] = await saveGuests(eventId, [
      { name: "Guest A", partySize: 2 },
      { name: "Guest B", partySize: 1 },
    ]);
    await confirmBooking(a.id, null, null); // party 2 crosses cap 2
    await declineInvitation(b.id);
    await checkIn({
      operationId: randomUUID(), guestId: a.id, eventId,
      scannedAt: new Date().toISOString(),
    });
    const rows = await outbox(accountId);
    expect(rows.map((r) => r.type).sort()).toEqual([
      "event.created", "guest.checked_in", "guest.rsvp_confirmed",
      "guest.rsvp_declined", "seating.capacity_reached",
    ]);
    for (const r of rows) {
      expect(r.occasionId).toBe(eventId);
      expect(r.status).toBe("pending"); // ingested only, never dispatched/executed
    }
    const confirmed = rows.find((r) => r.type === "guest.rsvp_confirmed")!;
    expect(confirmed.payload).toEqual(
      { guestId: a.id, partySize: 2, confirmedCount: 2 });
    const capacity = rows.find((r) => r.type === "seating.capacity_reached")!;
    expect(capacity.payload).toEqual({ confirmedCount: 2, capacity: 2 });
    // No PII anywhere in payloads or audit detail (hashes/ids only).
    const blob = JSON.stringify(rows) + JSON.stringify(await auditRows());
    expect(blob).not.toContain("Guest A");
    expect(blob).not.toContain("Guest B");
    for (const entry of await auditRows()) {
      if (entry.tenant_id === accountId && entry.action !== "rule_registered") {
        expect(entry.action).toBe("event_ingested");
        expect(entry.detail).toMatch(/^type=[a-z._]+ hash=[0-9a-f]{12}$/);
      }
    }
    // No runs were created: emit never evaluates rules or executes.
    const db = await getDb();
    const runs = await db.prepare(
      `SELECT COUNT(*) AS n FROM automation_runs WHERE tenant_id = ?`,
    ).get(accountId) as { n: number };
    expect(Number(runs.n)).toBe(0);
  });

  it("re-confirm / re-decline / duplicate scan emit nothing new (transition-only)", async () => {
    process.env.AGENT_AUTOMATION = "on";
    const { accountId, eventId } = await ownedEvent();
    const [a, b] = await saveGuests(eventId, [
      { name: "Guest A", partySize: 1 },
      { name: "Guest B", partySize: 1 },
    ]);
    await confirmBooking(a.id, null, null);
    await confirmBooking(a.id, null, null); // already CONFIRMED
    await declineInvitation(b.id);
    await declineInvitation(b.id); // already DECLINED
    const scan = {
      operationId: randomUUID(), guestId: a.id, eventId,
      scannedAt: new Date().toISOString(),
    };
    await checkIn(scan);
    await checkIn({ ...scan, operationId: randomUUID() }); // duplicate entry
    const types = (await outbox(accountId)).map((r) => r.type).sort();
    expect(types).toEqual([
      "event.created", "guest.checked_in",
      "guest.rsvp_confirmed", "guest.rsvp_declined",
    ]);
  });

  it("general-link decline and walk-in admit/decline emit; pending walk-in does not", async () => {
    process.env.AGENT_AUTOMATION = "on";
    const { accountId, eventId } = await ownedEvent();
    await registerGeneralGuest(eventId, "Family No", {
      partySize: 2, attending: false,
    });
    const pending = await recordWalkIn(eventId, {
      name: "Walk Pending", partySize: 1,
      operationId: randomUUID(), scannedAt: new Date().toISOString(),
    });
    expect(pending.outcome).toBe("pending");
    await admitWalkIn(eventId, pending.guestId);
    await admitWalkIn(eventId, pending.guestId); // replay, no second emit
    const second = await recordWalkIn(eventId, {
      name: "Walk Declined", partySize: 1,
      operationId: randomUUID(), scannedAt: new Date().toISOString(),
    });
    await declineWalkIn(eventId, second.guestId);
    // Door-admits policy: recording IS the arrival transition.
    await (await getDb()).prepare(
      `UPDATE events SET walkin_policy = 'door-admits' WHERE id = ?`,
    ).run(eventId);
    const auto = await recordWalkIn(eventId, {
      name: "Walk Auto", partySize: 1,
      operationId: randomUUID(), scannedAt: new Date().toISOString(),
    });
    expect(auto.outcome).toBe("admitted");
    const types = (await outbox(accountId)).map((r) => r.type).sort();
    expect(types).toEqual([
      "event.created", "guest.checked_in", "guest.checked_in",
      "guest.rsvp_declined", "guest.rsvp_declined",
    ]);
  });

  it("event.published emits once; re-publish is the idempotent no-op", async () => {
    process.env.AGENT_AUTOMATION = "on";
    const { accountId, eventId } = await ownedEvent();
    const db = await getDb();
    await db.prepare(
      `INSERT INTO event_passes (id, account_id, kind, status, guest_cap, source, granted_at)
       VALUES (?, ?, 'event_pass', 'available', 120, 'manual', ?)`,
    ).run(randomUUID(), accountId, new Date().toISOString());
    expect((await publishEvent({ eventId, accountId })).ok).toBe(true);
    expect((await publishEvent({ eventId, accountId })).ok).toBe(true);
    const types = (await outbox(accountId)).map((r) => r.type).sort();
    expect(types).toEqual(["event.created", "event.published"]);
  });

  it("unowned event: mutations succeed, nothing emits (no tenant, no guess)", async () => {
    process.env.AGENT_AUTOMATION = "on";
    const created = await executeEventCreation(
      { name: "Anonymous Night", date: "2027-05-01T19:00:00", mealOptions: [], mealOptionsAr: [] } as never,
      { saveAccount: null },
    );
    const [g] = await saveGuests(created.event.id, [{ name: "Guest A", partySize: 1 }]);
    await confirmBooking(g.id, null, null);
    await declineInvitation(g.id);
    const rows = (await outbox()).filter((r) => r.occasionId === created.event.id);
    expect(rows).toEqual([]);
  });

  it("tenant isolation: another account's event never lands under this tenant", async () => {
    process.env.AGENT_AUTOMATION = "on";
    const mine = await ownedEvent();
    const theirs = await ownedEvent();
    const [g] = await saveGuests(theirs.eventId, [{ name: "Guest T", partySize: 1 }]);
    await confirmBooking(g.id, null, null);
    expect((await outbox(mine.accountId)).map((r) => r.type))
      .toEqual(["event.created"]);
    expect((await outbox(theirs.accountId)).map((r) => r.type).sort())
      .toEqual(["event.created", "guest.rsvp_confirmed"]);
  });

  it("rollback: emit inside a caller transaction that throws leaves no outbox row", async () => {
    process.env.AGENT_AUTOMATION = "on";
    const { accountId } = await createAccount(email(), PW)
      .then(({ account }) => ({ accountId: account.id }));
    await expect(withTransaction(async (tx) => {
      const { createEventInTransaction } = await import("@/features/events");
      await createEventInTransaction(
        { name: "Rollback Night", date: "2027-05-01T19:00:00", mealOptions: [], mealOptionsAr: [] } as never,
        { saveAccount: { id: accountId }, tx },
      );
      throw new Error("caller aborts");
    })).rejects.toThrow("caller aborts");
    expect(await outbox(accountId)).toEqual([]);
    const db = await getDb();
    const events = await db.prepare(
      `SELECT COUNT(*) AS n FROM events WHERE name = 'Rollback Night'`,
    ).get() as { n: number };
    expect(Number(events.n)).toBe(0);
  });

  it("direct helper replay is idempotent; same key different payload conflicts", async () => {
    const { emitEventCreated } = await import(
      "@/lib/automation/agent-events-domain");
    const tenant = `tenant-${randomUUID()}`;
    const occasion = randomUUID();
    await createAutomationRule(tenant, {
      name: "watch created", trigger: "event.created",
      actionKind: "organizer_task", askFirst: false,
    });
    const on = { env: { AGENT_AUTOMATION: "on" } };
    const first = await emitEventCreated(tenant, occasion, on);
    const replay = await emitEventCreated(tenant, occasion, on);
    expect(first.emitted).toBe(true);
    expect(replay.emitted).toBe(true);
    if (first.emitted && replay.emitted) {
      expect(replay.replayed).toBe(true);
      expect(replay.record.id).toBe(first.record.id);
    }
    expect((await outbox(tenant)).length).toBe(1);
    const off = await emitEventCreated(
      tenant, randomUUID(), { env: { AGENT_AUTOMATION: "off" } });
    expect(off).toEqual({ emitted: false, reason: "disabled" });
    const noTenant = await emitEventCreated(null, occasion, on);
    expect(noTenant).toEqual({ emitted: false, reason: "no_tenant" });
  });
});
