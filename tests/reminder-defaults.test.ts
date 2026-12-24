/**
 * Proactive reminder defaults (Shady 2026-12-18): the system reminds
 * the organizer from system state; "remind me" is the special case.
 * Defaults are real, visible, pausable rules; drafts wait for exact
 * organizer approval and nothing is ever sent to a guest.
 */
import {
  afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi,
} from "vitest";
import {
  DbAutomationStore, listAutomationInbox, runAutomationWorkerOnce,
} from "@/lib/automation";
import {
  DEFAULT_REMINDER_RULE_IDS, ensureDefaultReminderRules,
  evaluateReminderDefaults, sweepProactiveReminders,
  type ReminderEventFacts,
} from "@/lib/automation/reminder-defaults";
import {
  automationOverview, decideAutomationRun, setAutomationRuleEnabled,
} from "@/lib/automation/automation-service";
import { closeDb, getDb, __setDbForTests } from "@/lib/db";
import { makeEvent, useTempDb } from "./setup";
import { createAccount } from "@/lib/host-accounts";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const H = 3600_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * H).toISOString();

const facts = (over: Partial<ReminderEventFacts> = {}): ReminderEventFacts => ({
  occasionId: "occ-1", tenantId: "tenant-1", eventAt: at(24 * 5),
  numbersDeadline: null, doorMode: "name-list", doorCredentialSet: false,
  awaiting: 3, pendingApproval: 0, confirmed: 2,
  hasSeating: false, unseatedConfirmed: 0, ...over,
});

let seq = 0;
async function tenant(label: string): Promise<string> {
  const { account } = await createAccount(
    `${label}-${seq++}@example.test`, "correct-horse-battery");
  return account.id;
}

async function ownedEvent(
  accountId: string,
  over: { date?: string; deadline?: string | null; doorMode?: string;
    credential?: string | null } = {},
): Promise<string> {
  const event = await makeEvent();
  await (await getDb()).prepare(
    `UPDATE events SET owner_account_id = ?, date = ?,
       numbers_deadline = ?, door_mode = ?, door_credential_hash = ?
     WHERE id = ?`,
  ).run(accountId, over.date ?? at(24 * 5), over.deadline ?? null,
    over.doorMode ?? "name-list", over.credential ?? null, event.id);
  return event.id;
}

async function guest(
  eventId: string, status: string, approved = 1,
): Promise<string> {
  const id = `g-${seq++}`;
  await (await getDb()).prepare(
    `INSERT INTO guests (id, event_id, name, party_size, token,
       entry_code, status, mode, source, approved, created_at)
     VALUES (?, ?, ?, 1, ?, ?, ?, 'private', 'host', ?, ?)`,
  ).run(id, eventId, `Guest ${id}`, `tok-${id}`, `code-${id}`,
    status, approved, NOW.toISOString());
  return id;
}

beforeAll(async () => { await useTempDb(); });
afterAll(async () => { await __setDbForTests(null); await closeDb(); });

// Deterministic clock (2026-12-19 fix): the worker/engine paths below
// take an injected `now: () => NOW`, but the organizer service layer
// (decideAutomationRun, overview sweep) reads the real clock. With a
// fixed 2026-12-18 fixture, the 24h approval window created at NOW
// read as APPROVAL_EXPIRED once real time passed 2026-12-19. Freeze
// only Date at NOW so every path shares the fixture clock; timers
// stay real so async DB work is unaffected.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => { vi.useRealTimers(); });

describe("pure evaluation — persona branches on data", () => {
  it("awaiting reply fires early (7d) and final (48h), deadline opens early", () => {
    expect(evaluateReminderDefaults(facts(), NOW))
      .toEqual([{ type: "reminder.awaiting_reply", bucket: "early" }]);
    expect(evaluateReminderDefaults(facts({ eventAt: at(24) }), NOW))
      .toEqual([{ type: "reminder.awaiting_reply", bucket: "final" }]);
    expect(evaluateReminderDefaults(
      facts({ eventAt: at(24 * 30), numbersDeadline: at(48) }), NOW))
      .toEqual([{ type: "reminder.awaiting_reply", bucket: "early" }]);
    expect(evaluateReminderDefaults(facts({ eventAt: at(24 * 30) }), NOW))
      .toEqual([]);
    expect(evaluateReminderDefaults(facts({ awaiting: 0 }), NOW)).toEqual([]);
  });

  it("no seating = no unseated nag; name-list = no door nag; past = nothing", () => {
    const near = { eventAt: at(24), awaiting: 0, unseatedConfirmed: 2 };
    expect(evaluateReminderDefaults(facts(near), NOW)).toEqual([]);
    expect(evaluateReminderDefaults(
      facts({ ...near, hasSeating: true }), NOW))
      .toEqual([{ type: "reminder.unseated_confirmed", bucket: "near" }]);
    expect(evaluateReminderDefaults(
      facts({ ...near, unseatedConfirmed: 0, doorMode: "qr" }), NOW))
      .toEqual([{ type: "reminder.door_not_ready", bucket: "near" }]);
    expect(evaluateReminderDefaults(
      facts({ ...near, unseatedConfirmed: 0, doorMode: "qr",
        doorCredentialSet: true }), NOW)).toEqual([]);
    expect(evaluateReminderDefaults(
      facts({ eventAt: at(-1), pendingApproval: 2 }), NOW)).toEqual([]);
    expect(evaluateReminderDefaults(
      facts({ eventAt: "not-a-date", pendingApproval: 2 }), NOW)).toEqual([]);
  });

  it("approvals waiting fires in the same windows", () => {
    expect(evaluateReminderDefaults(
      facts({ awaiting: 0, pendingApproval: 2 }), NOW))
      .toEqual([{ type: "reminder.approvals_waiting", bucket: "early" }]);
  });
});

describe("seeding — visible, idempotent, pausable, never reseeded", () => {
  it("seeds the five defaults once; a paused default stays paused", async () => {
    const account = await tenant("seed");
    const first = await ensureDefaultReminderRules(account, { now: () => NOW });
    expect(first.sort()).toEqual([...DEFAULT_REMINDER_RULE_IDS].sort());
    expect(await ensureDefaultReminderRules(account, { now: () => NOW }))
      .toEqual([]);
    await setAutomationRuleEnabled(account, "default-awaiting-reply", false);
    await ensureDefaultReminderRules(account, { now: () => NOW });
    const rules = await new DbAutomationStore().listRules(account);
    expect(rules).toHaveLength(5);
    expect(rules.find((r) => r.id === "default-awaiting-reply")?.enabled)
      .toBe(false);
    // The draft default is approval-gated and carries no recipient/body.
    const draft = rules.find((r) => r.id === "default-awaiting-reply")!;
    expect(draft.action).toEqual({
      kind: "draft_message", templateId: "awaiting-reply-reminder",
      channel: "whatsapp",
    });
    expect(draft.capabilities).toContain("approval");
  });

  it("flag off seeds nothing", async () => {
    const account = await tenant("seed-off");
    expect(await ensureDefaultReminderRules(account, {
      now: () => NOW, env: { AGENT_AUTOMATION: "off" },
    })).toEqual([]);
    expect(await new DbAutomationStore().listRules(account)).toEqual([]);
  });
});

describe("proactive sweep — state in, approval-gated draft out, no send", () => {
  it("awaiting guests near the event prepare a draft that waits for approval", async () => {
    const account = await tenant("sweep");
    const eventId = await ownedEvent(account);
    await guest(eventId, "INVITED");
    await guest(eventId, "CONFIRMED");
    const summary = await runAutomationWorkerOnce({
      tenantId: account, now: () => NOW, batchLimit: 25,
    });
    expect(summary.held).toBe(1);
    expect(await listAutomationInbox(account)).toEqual([]);
    const store = new DbAutomationStore();
    const runs = await store.listRuns(account);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      status: "pending_approval", eventType: "reminder.awaiting_reply",
      occasionId: eventId,
    });
    // Approval window is exactly the engine TTL from the fixture
    // clock — deciding at NOW is inside it, on any real date.
    expect(runs[0].approval).toMatchObject({
      requestedAt: NOW.toISOString(), expiresAt: at(24),
      decision: "pending",
    });
    // Payload carries no name, count or contact data — ids only.
    const outbox = await store.listOutbox(account);
    expect(outbox[0].payload).toEqual({});
    // Approving releases the inbox draft only; still nothing sent.
    await decideAutomationRun(account, runs[0].id, true, runs[0].bindingHash);
    const inbox = await listAutomationInbox(account);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      kind: "draft_message", detailSlug: "awaiting-reply-reminder",
      channel: "whatsapp", status: "open",
    });
    expect(Object.keys(inbox[0])).not.toContain("recipient");
    expect(Object.keys(inbox[0])).not.toContain("body");
  });

  it("repeated sweeps dedupe per occasion+kind+bucket, counts may change", async () => {
    const account = await tenant("dedupe");
    const eventId = await ownedEvent(account, { doorMode: "qr" });
    await guest(eventId, "INVITED");
    await guest(eventId, "CONFIRMED");
    for (let i = 0; i < 3; i++) {
      await sweepProactiveReminders({ tenantId: account, now: () => NOW });
      await guest(eventId, "INVITED"); // count changes between sweeps
    }
    const outbox = await new DbAutomationStore().listOutbox(account);
    expect(outbox.map((r) => r.idempotencyKey).sort()).toEqual([
      `reminder.awaiting_reply:${eventId}:early`,
    ]);
  });

  it("paused default emits nothing; other defaults still watch", async () => {
    const account = await tenant("paused");
    const eventId = await ownedEvent(account, { date: at(24) });
    await guest(eventId, "INVITED");
    await guest(eventId, "INVITED", 0); // waiting for approval
    await ensureDefaultReminderRules(account, { now: () => NOW });
    await setAutomationRuleEnabled(account, "default-awaiting-reply", false);
    await runAutomationWorkerOnce({
      tenantId: account, now: () => NOW, batchLimit: 25,
    });
    const inbox = await listAutomationInbox(account);
    expect(inbox.map((i) => i.eventType))
      .toEqual(["reminder.approvals_waiting"]);
    const outbox = await new DbAutomationStore().listOutbox(account);
    expect(outbox.map((r) => r.type))
      .toEqual(["reminder.approvals_waiting"]);
  });

  it("tenant isolation: one organizer's sweep never touches another's", async () => {
    const a = await tenant("iso-a");
    const b = await tenant("iso-b");
    for (const account of [a, b]) {
      const eventId = await ownedEvent(account, { date: at(24) });
      await guest(eventId, "INVITED", 0);
    }
    await runAutomationWorkerOnce({
      tenantId: a, now: () => NOW, batchLimit: 25,
    });
    expect(await listAutomationInbox(a)).toHaveLength(1);
    expect(await listAutomationInbox(b)).toEqual([]);
    expect(await new DbAutomationStore().listRules(b)).toEqual([]);
  });

  it("overview shows the defaults watching without being asked", async () => {
    const account = await tenant("overview");
    const overview = await automationOverview(account);
    const ids = overview.rules.map((r) => r.id).sort();
    expect(ids).toEqual([...DEFAULT_REMINDER_RULE_IDS].sort());
    expect(overview.counts.enabledRules).toBe(5);
  });
});

describe("unseated count — booking must belong to the guest's event", () => {
  async function seat(eventId: string): Promise<string> {
    const db = await getDb();
    const tableId = `t-${seq++}`;
    const seatId = `s-${seq++}`;
    await db.prepare(
      `INSERT INTO tables (id, event_id, label, kind, x, y)
       VALUES (?, ?, 'T', 'round', 0, 0)`,
    ).run(tableId, eventId);
    await db.prepare(
      `INSERT INTO seats (id, table_id, event_id, label, status)
       VALUES (?, ?, ?, '1', 'FREE')`,
    ).run(seatId, tableId, eventId);
    return seatId;
  }

  async function booking(
    guestId: string, seatId: string, eventId: string | null,
  ): Promise<void> {
    await (await getDb()).prepare(
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id)
       VALUES (?, ?, ?, NULL, ?, ?)`,
    ).run(`b-${seq++}`, guestId, seatId, NOW.toISOString(), eventId);
  }

  /** Near event (inside the 72h unseated window), seating present,
   *  one confirmed guest; returns the emitted reminder types. */
  async function sweepTypes(
    label: string,
    arrange: (eventId: string, guestId: string) => Promise<void>,
  ): Promise<string[]> {
    const account = await tenant(label);
    const eventId = await ownedEvent(account, { date: at(24) });
    await seat(eventId); // hasSeating, so the unseated branch is live
    const guestId = await guest(eventId, "CONFIRMED");
    await arrange(eventId, guestId);
    await sweepProactiveReminders({ tenantId: account, now: () => NOW });
    const outbox = await new DbAutomationStore().listOutbox(account);
    return outbox.map((r) => r.type);
  }

  it("corrupt NULL-event booking into a foreign seat still reads unseated", async () => {
    // bookings.event_id is nullable (010): with NULL, both composite
    // FKs are unchecked, so this row is storable today. It must not
    // silence the unseated reminder for the guest's own event.
    const types = await sweepTypes("unseated-corrupt", async (_e, guestId) => {
      const foreign = await makeEvent("Foreign Dinner");
      await booking(guestId, await seat(foreign.id), null);
    });
    expect(types).toEqual(["reminder.unseated_confirmed"]);
  });

  it("same-event booking (stamped or legacy NULL) reads seated", async () => {
    for (const [label, stamp] of [
      ["unseated-stamped", true], ["unseated-legacy-null", false],
    ] as const) {
      const types = await sweepTypes(label, async (eventId, guestId) => {
        await booking(guestId, await seat(eventId), stamp ? eventId : null);
      });
      expect(types).toEqual([]);
    }
  });
});
