/**
 * Access-control slice 5 — grandfather backfill execution,
 * reconciliation counts, and the staged flag flip
 * (off → shadow → enforce-publish → enforce, rollback = flag off).
 *
 * Locked rules under test: grandfather ALL existing events;
 * enforce is forbidden before the backfill AND before the
 * operator passkey gate verifies (slice 4: password step-up is
 * refused in any enforcing stage); the flip is staged — the
 * publish boundary enforces first while create still only
 * shadow-logs, then create enforces. Scratch DB only; the demo /
 * Shady / foreign events on live are never touched by this suite.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { provisionHostSecret, DEMO_EVENT_ID } from "@/lib/host-auth";
import { saveGuests } from "@/features/guests";
import { listSeats } from "@/features/seating";
import { ensureVenues } from "@/features/seating";
import {
  accessLockMode,
  createGateEnforced,
  evaluateFlipReadiness,
  executeGrandfatherBackfill,
  formatReconciliationReport,
  operatorStepUpGate,
  publishGateEnforced,
  reconcileAccessState,
  type AccessReconciliation,
} from "@/features/access";
import { POST as createRoute } from "@/app/api/events/route";
import { GET as inviteRoute } from "@/app/api/invite/[token]/route";
import { POST as confirmRoute } from "@/app/api/invite/[token]/confirm/route";
import { POST as holdRoute } from "@/app/api/invite/[token]/hold/route";
import { GET as exportRoute } from "@/app/api/events/[id]/export/route";
import { GET as doorGuestsRoute } from "@/app/api/checkin/guests/route";
import { POST as checkinRoute } from "@/app/api/checkin/route";
import { makeEvent, useTempDb, doorCredHeaders, withDoorCreds } from "./setup";

const DAY = 24 * 3600 * 1000;
const FUTURE = new Date(Date.now() + 365 * DAY).toISOString();
let ip = 1;
const nextIp = () => `198.51.102.${(ip++ % 250) + 1}`;

function req(
  method: string,
  url: string,
  opts: { body?: unknown; cookie?: string; csrf?: string } = {},
): NextRequest {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  // Security A: door calls carry the setup-issued credential.
  const body = opts.body as { eventId?: string; events?: Record<string, unknown>[] } | undefined;
  if (body?.events) withDoorCreds(body as { events: Record<string, unknown>[] });
  Object.assign(headers, doorCredHeaders(
    new URL(url).searchParams.get("event") ?? body?.eventId,
  ));
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.csrf) headers["x-csrf-token"] = opts.csrf;
  return new NextRequest(url, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

async function setEvent(eventId: string, patch: Record<string, unknown>): Promise<void> {
  const cols = Object.keys(patch);
  await (await getDb())
    .prepare(`UPDATE events SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`)
    .run(...Object.values(patch), eventId);
}

async function eventRow(eventId: string) {
  return (await getDb())
    .prepare(
      `SELECT id, owner_account_id, created_at, published_at, cancelled_at
       FROM events WHERE id = ?`,
    )
    .get(eventId);
}

async function passes(): Promise<Record<string, unknown>[]> {
  return (await (await getDb())
    .prepare(
      `SELECT id, account_id, attached_event_id, status, guest_cap, source,
              source_ref, expires_at, activated_at, consumed_at
       FROM event_passes ORDER BY attached_event_id`,
    )
    .all()) as Record<string, unknown>[];
}

async function auditActions(): Promise<string[]> {
  const rows = (await (await getDb())
    .prepare(`SELECT action FROM access_audit_log ORDER BY created_at, action`)
    .all()) as { action: string }[];
  return rows.map((r) => r.action);
}

interface Host { accountId: string; cookie: string; csrf: string }
async function host(): Promise<Host> {
  const { account } = await createAccount(
    `${randomUUID()}@example.com`, "correct-horse-battery",
  );
  const { token, csrfToken } = await createSession(account.id, "test device");
  return {
    accountId: account.id,
    cookie: `si_session=${token}; si_csrf=${csrfToken}`,
    csrf: csrfToken,
  };
}

/** An "existing night" as it looks before the lock: created in the
 *  past, published_at NULL, no pass — exactly what live holds. */
async function existingNight(opts: {
  name?: string;
  ownerAccountId?: string | null;
  createdDaysAgo?: number;
  dateDaysFromNow?: number;
} = {}): Promise<string> {
  const event = await makeEvent(opts.name ?? "Existing Night");
  await setEvent(event.id, {
    owner_account_id: opts.ownerAccountId ?? null,
    created_at: new Date(Date.now() - (opts.createdDaysAgo ?? 30) * DAY).toISOString(),
    date: new Date(Date.now() + (opts.dateDaysFromNow ?? 60) * DAY).toISOString(),
    published_at: null,
  });
  return event.id;
}

async function insertDemoEvent(): Promise<void> {
  await ensureVenues();
  const created = new Date(Date.now() - 90 * DAY).toISOString();
  await (await getDb())
    .prepare(
      `INSERT INTO events (id, name, date, venue_id, created_at)
       VALUES (?, 'Demo', ?, 'grand-hall', ?)`,
    )
    .run(DEMO_EVENT_ID, FUTURE, created);
}

beforeEach(async () => {
  await useTempDb();
  delete process.env.ACCESS_LOCK_MODE;
});
afterEach(() => {
  delete process.env.ACCESS_LOCK_MODE;
  vi.restoreAllMocks();
});

describe("staged flag vocabulary", () => {
  it("off → shadow → enforce-publish → enforce; typos stay off", () => {
    expect(accessLockMode({})).toBe("off");
    expect(accessLockMode({ ACCESS_LOCK_MODE: "shadow" })).toBe("shadow");
    expect(accessLockMode({ ACCESS_LOCK_MODE: "enforce-publish" })).toBe("enforce-publish");
    expect(accessLockMode({ ACCESS_LOCK_MODE: "enforce" })).toBe("enforce");
    expect(accessLockMode({ ACCESS_LOCK_MODE: "ENFORCE-PUBLISH" })).toBe("off");
    expect(accessLockMode({ ACCESS_LOCK_MODE: "enforce_publish" })).toBe("off");
  });

  it("publish gate enforces from enforce-publish; create only at enforce", () => {
    expect(publishGateEnforced("off")).toBe(false);
    expect(publishGateEnforced("shadow")).toBe(false);
    expect(publishGateEnforced("enforce-publish")).toBe(true);
    expect(publishGateEnforced("enforce")).toBe(true);
    expect(createGateEnforced("shadow")).toBe(false);
    expect(createGateEnforced("enforce-publish")).toBe(false);
    expect(createGateEnforced("enforce")).toBe(true);
  });

  it("GO-LIVE GATE: password step-up refused in ANY enforcing stage", () => {
    expect(operatorStepUpGate({ mode: "shadow", method: "password" }).allowed).toBe(true);
    expect(operatorStepUpGate({ mode: "enforce-publish", method: "password" }))
      .toMatchObject({ allowed: false, code: "OPERATOR_PASSKEY_REQUIRED" });
    expect(operatorStepUpGate({ mode: "enforce", method: "password" }).allowed).toBe(false);
    expect(operatorStepUpGate({ mode: "enforce-publish", method: "passkey" }).allowed).toBe(true);
  });
});

describe("grandfather backfill — dry-run and execution", () => {
  it("dry-run plans every existing event and writes nothing", async () => {
    const h = await host();
    const owned = await existingNight({ ownerAccountId: h.accountId });
    const secretOnly = await existingNight({ name: "Secret Only" });
    const past = await existingNight({ name: "Past Night", dateDaysFromNow: -10 });
    await insertDemoEvent();
    const cutoff = new Date().toISOString();

    const result = await executeGrandfatherBackfill({ dryRun: true, cutoff });
    expect(result).toMatchObject({
      ok: true, dryRun: true, planned: 4, inserted: 0,
      skippedAttached: 0, excludedAfterCutoff: 0,
      demoPlanned: 1, activePlanned: 3, consumedPlanned: 1,
    });
    expect(await passes()).toHaveLength(0);
    expect(await auditActions()).toHaveLength(0);
    for (const id of [owned, secretOnly, past]) {
      expect((await eventRow(id))?.published_at).toBeNull();
    }
  });

  it("execute grandfathers all: pass + published_at=created_at + audit, idempotent re-run", async () => {
    const h = await host();
    const owned = await existingNight({ ownerAccountId: h.accountId });
    await saveGuests(owned, [{ name: "Guest One", partySize: 2 }]);
    const secretOnly = await existingNight({ name: "Secret Only" });
    const past = await existingNight({ name: "Past Night", dateDaysFromNow: -10 });
    await insertDemoEvent();
    const cutoff = new Date().toISOString();

    const result = await executeGrandfatherBackfill({ cutoff });
    expect(result).toMatchObject({ ok: true, dryRun: false, planned: 4, inserted: 4 });

    const rows = await passes();
    expect(rows).toHaveLength(4);
    const byEvent = new Map(rows.map((r) => [r.attached_event_id, r]));
    expect(byEvent.get(owned)).toMatchObject({
      account_id: h.accountId, source: "grandfathered", status: "active",
      guest_cap: 1000, source_ref: `grandfather:${owned}`, expires_at: null,
    });
    // Secret-link-only host: entitlement lives on the event.
    expect(byEvent.get(secretOnly)).toMatchObject({
      account_id: null, source: "grandfathered", status: "active",
    });
    expect(byEvent.get(past)).toMatchObject({ status: "consumed" });
    expect(byEvent.get(past)?.consumed_at).toBeTruthy();
    expect(byEvent.get(DEMO_EVENT_ID)).toMatchObject({
      account_id: null, source: "demo", status: "active",
    });
    for (const id of [owned, secretOnly, past, DEMO_EVENT_ID]) {
      const ev = await eventRow(id);
      expect(ev?.published_at).toBe(ev?.created_at);
    }
    const actions = await auditActions();
    expect(actions.filter((a) => a === "grandfather_pass_granted")).toHaveLength(4);
    expect(actions.filter((a) => a === "grandfather_backfill")).toHaveLength(1);

    // Idempotent: same cutoff again inserts nothing, stamps nothing new.
    const publishedBefore = (await eventRow(owned))?.published_at;
    const again = await executeGrandfatherBackfill({ cutoff });
    expect(again).toMatchObject({ ok: true, planned: 0, inserted: 0, skippedAttached: 4 });
    expect(await passes()).toHaveLength(4);
    expect((await eventRow(owned))?.published_at).toBe(publishedBefore);
  });

  it("skips events that already carry a pass; excludes post-cutoff drafts", async () => {
    const h = await host();
    const published = await existingNight({ ownerAccountId: h.accountId });
    const now = new Date().toISOString();
    await setEvent(published, { published_at: now });
    await (await getDb())
      .prepare(
        `INSERT INTO event_passes
           (id, account_id, attached_event_id, status, guest_cap, source, granted_at, activated_at)
         VALUES (?, ?, ?, 'active', 120, 'manual', ?, ?)`,
      )
      .run(randomUUID(), h.accountId, published, now, now);
    const cutoff = new Date(Date.now() - DAY).toISOString();
    const newDraft = await existingNight({ name: "New Draft", createdDaysAgo: 0 });

    const result = await executeGrandfatherBackfill({ cutoff });
    expect(result).toMatchObject({
      ok: true, planned: 0, inserted: 0, skippedAttached: 1, excludedAfterCutoff: 1,
    });
    expect(await passes()).toHaveLength(1);
    expect((await eventRow(newDraft))?.published_at).toBeNull();
  });

  it("published-but-unentitled existing event gains a pass, keeps its published_at", async () => {
    const id = await existingNight();
    const stamped = new Date(Date.now() - 5 * DAY).toISOString();
    await setEvent(id, { published_at: stamped });
    const result = await executeGrandfatherBackfill({ cutoff: new Date().toISOString() });
    expect(result).toMatchObject({ ok: true, inserted: 1, stampedPublished: 0 });
    expect((await eventRow(id))?.published_at).toBe(stamped);
    expect((await passes())[0]).toMatchObject({ attached_event_id: id, source: "grandfathered" });
  });

  it("cancelled existing event is grandfathered and stays calm-closed", async () => {
    const id = await existingNight();
    await setEvent(id, { cancelled_at: new Date().toISOString() });
    const [guest] = await saveGuests(id, [{ name: "Guest One", partySize: 1 }]);
    const result = await executeGrandfatherBackfill({ cutoff: new Date().toISOString() });
    expect(result).toMatchObject({ ok: true, inserted: 1 });
    process.env.ACCESS_LOCK_MODE = "enforce-publish";
    const res = await inviteRoute(
      req("GET", `http://localhost/api/invite/${guest.token}`),
      { params: Promise.resolve({ token: guest.token as string }) },
    );
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("EVENT_CANCELLED");
  });

  it("execute is refused while any enforcing stage is on; dry-run still reads", async () => {
    await existingNight();
    for (const mode of ["enforce-publish", "enforce"]) {
      process.env.ACCESS_LOCK_MODE = mode;
      const refused = await executeGrandfatherBackfill({});
      expect(refused).toMatchObject({ ok: false, code: "LOCK_ALREADY_ENFORCING" });
      const dry = await executeGrandfatherBackfill({ dryRun: true });
      expect(dry).toMatchObject({ ok: true, dryRun: true, planned: 1 });
    }
    expect(await passes()).toHaveLength(0);
    // Rollback to shadow unblocks the backfill (the rescue path).
    process.env.ACCESS_LOCK_MODE = "shadow";
    expect(await executeGrandfatherBackfill({})).toMatchObject({ ok: true, inserted: 1 });
  });

  it("a later cutoff after the first backfill is refused by name", async () => {
    await existingNight();
    const firstCutoff = new Date(Date.now() - DAY).toISOString();
    expect(await executeGrandfatherBackfill({ cutoff: firstCutoff }))
      .toMatchObject({ ok: true, inserted: 1 });
    // A draft created after the cutoff must not be grandfathered by
    // quietly moving the cutoff on a re-run.
    await existingNight({ name: "Later Draft", createdDaysAgo: 0 });
    const refused = await executeGrandfatherBackfill({
      cutoff: new Date().toISOString(),
    });
    expect(refused).toMatchObject({ ok: false, code: "CUTOFF_AFTER_FIRST_BACKFILL" });
    expect(await passes()).toHaveLength(1);
    // The explicit override exists for a coordinator decision, named.
    const allowed = await executeGrandfatherBackfill({
      cutoff: new Date().toISOString(), allowLaterCutoff: true,
    });
    expect(allowed).toMatchObject({ ok: true, inserted: 1 });
  });

  it("concurrent executes insert each grandfather pass exactly once", async () => {
    await existingNight({ name: "A" });
    await existingNight({ name: "B" });
    await existingNight({ name: "C" });
    const cutoff = new Date().toISOString();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => executeGrandfatherBackfill({ cutoff })),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const inserted = results.reduce((n, r) => n + (r.ok ? r.inserted : 0), 0);
    expect(inserted).toBe(3);
    expect(await passes()).toHaveLength(3);
  });
});

describe("reconciliation counts", () => {
  it("counts the mixed estate exactly, before and after backfill", async () => {
    const h = await host();
    const owned = await existingNight({ ownerAccountId: h.accountId });
    await saveGuests(owned, [{ name: "Guest One", partySize: 2 }]);
    await existingNight({ name: "Secret Only" });
    await insertDemoEvent();
    const cutoff = new Date().toISOString();

    const before = await reconcileAccessState({ cutoff });
    expect(before).toMatchObject({
      cutoff, cutoffSource: "input",
      eventsTotal: 3, demoPresent: true,
      eventsPublished: 0, eventsUnpublished: 3, eventsCancelled: 0,
      preCutoffEvents: 3, preCutoffUncovered: 3, postCutoffUnpublished: 0,
      passesTotal: 0, grandfatheredPasses: 0, demoPasses: 0,
      backfillAuditRows: 0, lastBackfillAt: null, recordedCutoff: null,
      publishedUnentitled: 0, eventsOverCap: 0,
      accountsTotal: 1, operatorAccounts: 0,
    });

    await executeGrandfatherBackfill({ cutoff });
    const after = await reconcileAccessState({});
    expect(after).toMatchObject({
      cutoff, cutoffSource: "recorded",
      eventsPublished: 3, eventsUnpublished: 0,
      preCutoffUncovered: 0,
      passesTotal: 3, passesAttached: 3, passesAvailable: 0,
      grandfatheredPasses: 2, demoPasses: 1,
      backfillAuditRows: 1, recordedCutoff: cutoff,
    });
    expect(after.lastBackfillAt).toBeTruthy();
    expect(after.passesByStatus).toMatchObject({ active: 3 });
    expect(after.passesBySource).toMatchObject({ grandfathered: 2, demo: 1 });

    const report = formatReconciliationReport(after);
    expect(report).toContain("pre-cutoff uncovered: 0");
    expect(report).not.toContain("Guest One");
  });

  it("names published-unentitled, over-cap debt and over-draft accounts", async () => {
    const h = await host();
    const now = new Date().toISOString();
    // Published, pass revoked: guests protected, export blocked.
    const revoked = await existingNight({ ownerAccountId: h.accountId });
    await setEvent(revoked, { published_at: now });
    await (await getDb())
      .prepare(
        `INSERT INTO event_passes
           (id, account_id, attached_event_id, status, guest_cap, source, granted_at)
         VALUES (?, ?, ?, 'revoked', 120, 'manual', ?)`,
      )
      .run(randomUUID(), h.accountId, revoked, now);
    // Published over its cap: admit-and-reconcile debt.
    const over = await existingNight({ ownerAccountId: h.accountId, name: "Over Cap" });
    await setEvent(over, { published_at: now });
    await (await getDb())
      .prepare(
        `INSERT INTO event_passes
           (id, account_id, attached_event_id, status, guest_cap, source, granted_at)
         VALUES (?, ?, ?, 'active', 2, 'manual', ?)`,
      )
      .run(randomUUID(), h.accountId, over, now);
    await saveGuests(over, [{ name: "Party", partySize: 5 }]);
    // Two unpublished drafts on one account.
    await existingNight({ ownerAccountId: h.accountId, name: "Draft 1", createdDaysAgo: 0 });
    await existingNight({ ownerAccountId: h.accountId, name: "Draft 2", createdDaysAgo: 0 });

    const rec = await reconcileAccessState({ cutoff: now });
    expect(rec.publishedUnentitled).toBe(1);
    expect(rec.eventsOverCap).toBe(1);
    expect(rec.accountsWithDrafts).toBe(1);
    expect(rec.accountsOverDraftLimit).toBe(1);
  });
});

describe("flip readiness — staged sequence + locked gates", () => {
  const clean: AccessReconciliation = {
    generatedAt: new Date().toISOString(),
    cutoff: new Date().toISOString(),
    cutoffSource: "recorded",
    eventsTotal: 3, demoPresent: true,
    eventsPublished: 3, eventsUnpublished: 0, eventsCancelled: 0,
    preCutoffEvents: 3, preCutoffUncovered: 0, postCutoffUnpublished: 0,
    passesTotal: 3, passesAttached: 3, passesAvailable: 0,
    passesByStatus: { active: 3 }, passesBySource: { grandfathered: 2, demo: 1 },
    grandfatheredPasses: 2, demoPasses: 1,
    backfillAuditRows: 1, lastBackfillAt: new Date().toISOString(),
    recordedCutoff: new Date().toISOString(),
    publishedUnentitled: 0, eventsOverCap: 0,
    accountsTotal: 2, operatorAccounts: 1,
    accountsWithDrafts: 0, accountsOverDraftLimit: 0,
  };

  it("the sequence shadow → enforce-publish → enforce is the only way up", () => {
    const base = { passkeyVerified: true, reconciliation: clean };
    expect(evaluateFlipReadiness({ ...base, currentMode: "off", target: "shadow" }).ready).toBe(true);
    expect(evaluateFlipReadiness({ ...base, currentMode: "shadow", target: "enforce-publish" }).ready).toBe(true);
    expect(evaluateFlipReadiness({ ...base, currentMode: "enforce-publish", target: "enforce" }).ready).toBe(true);
    const skip = evaluateFlipReadiness({ ...base, currentMode: "shadow", target: "enforce" });
    expect(skip.ready).toBe(false);
    expect(skip.blockers.map((b) => b.code)).toContain("STAGE_SKIPPED");
    const skipShadow = evaluateFlipReadiness({ ...base, currentMode: "off", target: "enforce-publish" });
    expect(skipShadow.blockers.map((b) => b.code)).toContain("STAGE_SKIPPED");
  });

  it("rollback to off/shadow is always ready, from any stage", () => {
    const dirty = { ...clean, preCutoffUncovered: 5, backfillAuditRows: 0 };
    for (const currentMode of ["shadow", "enforce-publish", "enforce"] as const) {
      expect(evaluateFlipReadiness({
        currentMode, target: "off", passkeyVerified: false, reconciliation: dirty,
      }).ready).toBe(true);
    }
    expect(evaluateFlipReadiness({
      currentMode: "enforce", target: "shadow", passkeyVerified: false, reconciliation: dirty,
    }).ready).toBe(true);
  });

  it("enforce is forbidden before backfill and before passkey verification", () => {
    const unbackfilled = { ...clean, preCutoffUncovered: 2, backfillAuditRows: 0 };
    const noBackfill = evaluateFlipReadiness({
      currentMode: "shadow", target: "enforce-publish",
      passkeyVerified: true, reconciliation: unbackfilled,
    });
    expect(noBackfill.ready).toBe(false);
    expect(noBackfill.blockers.map((b) => b.code)).toEqual(
      expect.arrayContaining(["BACKFILL_INCOMPLETE", "BACKFILL_NOT_RECORDED"]),
    );
    const noPasskey = evaluateFlipReadiness({
      currentMode: "shadow", target: "enforce-publish",
      passkeyVerified: false, reconciliation: clean,
    });
    expect(noPasskey.ready).toBe(false);
    expect(noPasskey.blockers.map((b) => b.code)).toEqual(["OPERATOR_PASSKEY_NOT_VERIFIED"]);
  });

  it("shadow before backfill warns about noise but does not block", () => {
    const dirty = { ...clean, preCutoffUncovered: 4 };
    const verdict = evaluateFlipReadiness({
      currentMode: "off", target: "shadow", passkeyVerified: false, reconciliation: dirty,
    });
    expect(verdict.ready).toBe(true);
    expect(verdict.warnings.map((w) => w.code)).toContain("SHADOW_NOISE_BEFORE_BACKFILL");
  });
});

describe("staged gates in the product paths", () => {
  it("enforce-publish: draft guest/export refuse, create still shadow-logs and works", async () => {
    const h = await host();
    const draft = await existingNight({ ownerAccountId: h.accountId, createdDaysAgo: 0 });
    const [guest] = await saveGuests(draft, [{ name: "Guest One", partySize: 1 }]);
    const secret = (await provisionHostSecret(draft)) as string;
    process.env.ACCESS_LOCK_MODE = "enforce-publish";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const invite = await inviteRoute(
      req("GET", `http://localhost/api/invite/${guest.token}`),
      { params: Promise.resolve({ token: guest.token as string }) },
    );
    expect(invite.status).toBe(403);
    expect((await invite.json()).code).toBe("EVENT_NOT_PUBLISHED");
    const exp = await exportRoute(
      req("GET", `http://localhost/api/events/${draft}/export?host=${secret}`),
      { params: Promise.resolve({ id: draft }) },
    );
    expect(exp.status).toBe(403);

    // Create gate NOT yet enforcing: anonymous create works, logged.
    const created = await createRoute(req("POST", "http://localhost/api/events", {
      body: { name: "Stage Two Night", date: FUTURE },
    }));
    expect(created.status).toBe(201);
    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(lines.some((l) => l.includes("access.shadow_would_block"))).toBe(true);
  });

  it("enforce: create gate joins — anonymous refused, draft slot applies", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const anon = await createRoute(req("POST", "http://localhost/api/events", {
      body: { name: "Anon Night", date: FUTURE },
    }));
    expect(anon.status).toBe(403);
    expect((await anon.json()).code).toBe("ACCOUNT_REQUIRED");
  });
});

describe("grandfathered night walk — scratch end to end", () => {
  it("shadow → backfill → enforce-publish → enforce → rollback off", async () => {
    const h = await host();
    const night = await existingNight({ ownerAccountId: h.accountId });
    const [guest] = await saveGuests(night, [{ name: "Guest One", partySize: 1 }]);
    const secret = (await provisionHostSecret(night)) as string;
    const invite = () => inviteRoute(
      req("GET", `http://localhost/api/invite/${guest.token}`),
      { params: Promise.resolve({ token: guest.token as string }) },
    );

    // Stage 0/1: off, then shadow — the existing night works, and
    // shadow noise names it as a would-block before backfill.
    expect((await invite()).status).toBe(200);
    process.env.ACCESS_LOCK_MODE = "shadow";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await invite()).status).toBe(200);
    expect(warn.mock.calls.map((c) => String(c[0]))
      .some((l) => l.includes("access.shadow_would_block"))).toBe(true);
    warn.mockRestore();

    // Backfill alongside shadow (locked order), reconcile clean.
    const cutoff = new Date().toISOString();
    expect(await executeGrandfatherBackfill({ cutoff }))
      .toMatchObject({ ok: true, inserted: 1 });
    // An operator must exist before enforce (NO_OPERATOR_ACCOUNT
    // blocker): the passkey attestation below is about this account.
    await (await getDb())
      .prepare("UPDATE host_accounts SET is_operator = 1 WHERE id = ?")
      .run(h.accountId);
    const rec = await reconcileAccessState({});
    expect(rec.preCutoffUncovered).toBe(0);
    expect(rec.operatorAccounts).toBe(1);
    expect(evaluateFlipReadiness({
      currentMode: "shadow", target: "enforce-publish",
      passkeyVerified: true, reconciliation: rec,
    }).ready).toBe(true);
    // Without the passkey attestation the same flip is refused.
    expect(evaluateFlipReadiness({
      currentMode: "shadow", target: "enforce-publish",
      passkeyVerified: false, reconciliation: rec,
    }).ready).toBe(false);

    // Stage 2: publish boundary enforces — the grandfathered
    // night's guest, confirm, door and export all keep working.
    process.env.ACCESS_LOCK_MODE = "enforce-publish";
    expect((await invite()).status).toBe(200);
    const seat = (await listSeats(night))[0];
    const hold = await holdRoute(
      req("POST", `http://localhost/api/invite/${guest.token}/hold`, {
        body: { seatId: seat.id },
      }),
      { params: Promise.resolve({ token: guest.token as string }) },
    );
    expect(hold.status).toBe(200);
    const confirm = await confirmRoute(
      req("POST", `http://localhost/api/invite/${guest.token}/confirm`, {
        body: { meal: null },
      }),
      { params: Promise.resolve({ token: guest.token as string }) },
    );
    expect(confirm.status).toBe(200);
    const door = await doorGuestsRoute(
      req("GET", `http://localhost/api/checkin/guests?event=${night}`),
    );
    expect(door.status).toBe(200);
    const scan = await checkinRoute(req("POST", "http://localhost/api/checkin", {
      body: {
        operationId: randomUUID(), code: guest.entryCode,
        scannedAt: new Date().toISOString(), eventId: night,
      },
    }));
    expect(scan.status).toBe(200);
    const exp = await exportRoute(
      req("GET", `http://localhost/api/events/${night}/export?host=${secret}`),
      { params: Promise.resolve({ id: night }) },
    );
    expect(exp.status).toBe(200);
    // Create still open in stage 2 (shadow only).
    const stageTwoCreate = await createRoute(req("POST", "http://localhost/api/events", {
      body: { name: "Stage Two Create", date: FUTURE },
    }));
    expect(stageTwoCreate.status).toBe(201);

    // Stage 3: create enforces. The grandfathered night does not
    // occupy the host's draft slot; one new draft, then DRAFT_LIMIT.
    process.env.ACCESS_LOCK_MODE = "enforce";
    const anon = await createRoute(req("POST", "http://localhost/api/events", {
      body: { name: "Anon", date: FUTURE },
    }));
    expect(anon.status).toBe(403);
    const draftOne = await createRoute(req("POST", "http://localhost/api/events", {
      body: { name: "Next Night", date: FUTURE }, cookie: h.cookie, csrf: h.csrf,
    }));
    expect(draftOne.status).toBe(201);
    const draftTwo = await createRoute(req("POST", "http://localhost/api/events", {
      body: { name: "Second Draft", date: FUTURE }, cookie: h.cookie, csrf: h.csrf,
    }));
    expect(draftTwo.status).toBe(403);
    expect((await draftTwo.json()).code).toBe("DRAFT_LIMIT");
    // The grandfathered night is untouched by all of it.
    expect((await invite()).status).toBe(200);

    // Rollback: flag off restores today's product exactly — even
    // the unpublished draft's guest link answers again.
    delete process.env.ACCESS_LOCK_MODE;
    const draftId = (await draftOne.json()).event.id as string;
    const [draftGuest] = await saveGuests(draftId, [{ name: "Draft Guest", partySize: 1 }]);
    const draftInvite = await inviteRoute(
      req("GET", `http://localhost/api/invite/${draftGuest.token}`),
      { params: Promise.resolve({ token: draftGuest.token as string }) },
    );
    expect(draftInvite.status).toBe(200);
    expect((await invite()).status).toBe(200);
  });
});
