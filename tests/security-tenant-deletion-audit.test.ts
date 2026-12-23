/**
 * SEC2/SEC7 independent audit (reviewer != author): tenant
 * isolation, mass assignment, guest-token scope, AI prompt
 * boundary — and the one real defect this audit found:
 *
 * deleteEvent cleaned only check-ins/guests/seats. Every event
 * child added since (client label, wedding film, catering
 * freeze, print runs, activation codes/requests — all FKs to
 * events WITHOUT cascade; an attached pass likewise) made the
 * host's delete throw an FK violation, so a published/labelled
 * event could not be deleted at all. And the no-FK rows the
 * account-erasure path explicitly cleans (removed-guest
 * tombstone snapshot with name+phone+note, agent task
 * input/result quoting guests, automation payloads, ai_requests,
 * audit detail, support/access free text) would have survived
 * the delete as retained guest data with no product purpose —
 * restore is impossible once the event is gone.
 *
 * The fix mirrors erasure-execution's per-event cleanup inside
 * deleteEvent's one transaction, keeping the deliberate
 * tombstones (deleted_events name + invite-token hashes answer
 * 410) and the money trail (pass row unlinked, not deleted).
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getDb, nowIso, row } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { deleteEvent, getEvent } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { holdSeat } from "@/features/seating";
import { buildWritePrompt } from "@/features/ai";
import { DELETE as deleteEventRoute } from "@/app/api/events/[id]/route";
import { PUT as putClientLabel } from "@/app/api/events/[id]/client-label/route";
import { PATCH as patchGuest } from "@/app/api/events/[id]/guests/[guestId]/route";
import { POST as postRegister } from "@/app/api/auth/register/route";
import { GET as getOperatorOverview } from "@/app/api/operator/overview/route";

await useTempDb();

const SECRET = "SECRET-GUEST-PII-7f3a";

async function count(sql: string, ...args: unknown[]): Promise<number> {
  const db = await getDb();
  return row<{ n: number }>(await db.prepare(sql).get(...args))?.n ?? -1;
}

function sessionReq(
  method: string,
  url: string,
  session: { token: string; csrfToken: string },
  body?: unknown,
): NextRequest {
  return new NextRequest(new URL(url), {
    method,
    headers: {
      Cookie: `si_session=${session.token}; si_csrf=${session.csrfToken}`,
      "x-csrf-token": session.csrfToken,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("SEC7 defect: deleteEvent leaves/fails on event children", () => {
  it("deletes a published, labelled event and leaves no guest data behind", async () => {
    const db = await getDb();
    const host = (await createAccount(
      `del-host-${randomUUID()}@example.com`, "pw-long-enough")).account;
    const other = (await createAccount(
      `del-other-${randomUUID()}@example.com`, "pw-long-enough")).account;
    const ev = await makeEvent(`Delete completeness ${randomUUID()}`);
    await db.prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
      .run(host.id, ev.id);
    const foreign = await makeEvent(`Foreign survivor ${randomUUID()}`);
    await db.prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
      .run(other.id, foreign.id);
    await saveGuests(ev.id, [{ name: SECRET, partySize: 1, phone: SECRET }]);

    // Removed-guest tombstone: full snapshot (name/phone/note).
    await db.prepare(
      `INSERT INTO deleted_guests (token, event_id, event_name, guest_name, snapshot, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(`gone-${randomUUID()}`, ev.id, ev.name, SECRET,
      JSON.stringify({ name: SECRET, phone: SECRET, note: SECRET }), nowIso());
    await db.prepare(
      `INSERT INTO deleted_guests (token, event_id, event_name, guest_name, snapshot, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(`gone-${randomUUID()}`, foreign.id, foreign.name, "Foreign Guest",
      JSON.stringify({ name: "Foreign Guest" }), nowIso());
    // FK children without cascade (delete used to throw on these).
    await db.prepare(
      `INSERT INTO event_client_labels (event_id, owner_account_id, label, updated_at)
       VALUES (?, ?, ?, ?)`,
    ).run(ev.id, host.id, SECRET, nowIso());
    await db.prepare(
      `INSERT INTO event_wedding_film (event_id, film_json, updated_at) VALUES (?, ?, ?)`,
    ).run(ev.id, JSON.stringify({ story: SECRET }), nowIso());
    await db.prepare(
      `INSERT INTO event_catering_freeze (event_id, frozen_at, snapshot_json) VALUES (?, ?, ?)`,
    ).run(ev.id, nowIso(), JSON.stringify({ note: SECRET }));
    await db.prepare(
      `INSERT INTO event_print_runs (id, event_id, version, hash, snapshot_json, created_at)
       VALUES (?, ?, 1, 'h', ?, ?)`,
    ).run(randomUUID(), ev.id, JSON.stringify({ guest: SECRET }), nowIso());
    const reqId = randomUUID();
    await db.prepare(
      `INSERT INTO activation_requests (id, account_id, event_id, channel, note, status, created_at, updated_at)
       VALUES (?, ?, ?, 'whatsapp', ?, 'pending', ?, ?)`,
    ).run(reqId, host.id, ev.id, SECRET, nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO activation_codes (id, code_hash, account_id, event_id, request_id,
         guest_cap, channel, status, issued_by, issued_at, expires_at)
       VALUES (?, ?, ?, ?, ?, 10, 'whatsapp', 'issued', ?, ?, ?)`,
    ).run(randomUUID(), randomUUID(), host.id, ev.id, reqId, host.id, nowIso(), nowIso());
    // Attached pass: money trail — unlinked, never deleted.
    const passId = randomUUID();
    await db.prepare(
      `INSERT INTO event_passes (id, account_id, attached_event_id, status, guest_cap, source, granted_at)
       VALUES (?, ?, ?, 'active', 10, 'manual', ?)`,
    ).run(passId, host.id, ev.id, nowIso());
    // No-FK rows quoting guest data (erasure cleans these; delete must too).
    const taskId = randomUUID();
    await db.prepare(
      `INSERT INTO agent_tasks (id, tenant_id, event_id, tool_name, risk, status,
         input_json, input_hash, idempotency_key, requested_by, result_json, created_at, updated_at)
       VALUES (?, ?, ?, 'events.rename', 'write', 'succeeded', ?, 'h', ?, ?, ?, ?, ?)`,
    ).run(taskId, host.id, ev.id, JSON.stringify({ name: SECRET }),
      randomUUID(), host.id, JSON.stringify({ echo: SECRET }), nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO agent_approvals (id, task_id, tenant_id, binding_hash,
         requested_at, expires_at, decided_by, decision, decided_at)
       VALUES (?, ?, ?, 'b', ?, ?, ?, 'approved', ?)`,
    ).run(randomUUID(), taskId, host.id, nowIso(), nowIso(), host.id, nowIso());
    await db.prepare(
      `INSERT INTO automation_outbox (id, tenant_id, occasion_id, event_type, version,
         idempotency_key, occurred_at, payload_json, payload_hash, status,
         next_attempt_at, created_at, updated_at)
       VALUES (?, ?, ?, 'guest.rsvp_confirmed', 1, ?, ?, ?, 'h', 'pending', ?, ?, ?)`,
    ).run(randomUUID(), host.id, ev.id, randomUUID(), nowIso(),
      JSON.stringify({ guest: SECRET }), nowIso(), nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO ai_requests (id, stage, scope_kind, scope_hash, event_id, action,
         model, prompt_version, input_chars, output_chars, sources_count, latency_ms, created_at)
       VALUES (?, 'write', 'event', 'h', ?, 'draft', 'm', 'v1', 1, 1, 0, 1, ?)`,
    ).run(randomUUID(), ev.id, nowIso());
    await db.prepare(
      `INSERT INTO audit_log (id, event_id, action, actor, detail, created_at)
       VALUES (?, ?, 'guest_removed', 'host', ?, ?)`,
    ).run(randomUUID(), ev.id, `Guest link revoked: ${SECRET}`, nowIso());
    await db.prepare(
      `INSERT INTO support_access_grants (id, operator_account_id, target_account_id,
         event_id, reason, granted_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(randomUUID(), other.id, host.id, ev.id, SECRET, nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO access_audit_log (id, actor_account_id, actor_kind, action,
         event_id, target_account_id, before_json, after_json, reason, created_at)
       VALUES (?, ?, 'operator', 'pass_granted', ?, ?, ?, ?, ?, ?)`,
    ).run(randomUUID(), other.id, ev.id, host.id,
      JSON.stringify({ name: SECRET }), JSON.stringify({ name: SECRET }),
      SECRET, nowIso());

    expect(await deleteEvent(ev.id)).toBe(true);
    expect(await getEvent(ev.id)).toBeUndefined();

    for (const [table, col] of [
      ["guests", "event_id"], ["deleted_guests", "event_id"],
      ["event_client_labels", "event_id"], ["event_wedding_film", "event_id"],
      ["event_catering_freeze", "event_id"], ["event_print_runs", "event_id"],
      ["activation_requests", "event_id"], ["activation_codes", "event_id"],
      ["agent_tasks", "event_id"], ["automation_outbox", "occasion_id"],
      ["ai_requests", "event_id"],
    ] as const) {
      expect(await count(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} = ?`, ev.id),
        `${table} rows for deleted event`).toBe(0);
    }
    expect(await count(
      `SELECT COUNT(*) AS n FROM agent_approvals WHERE task_id = ?`, taskId)).toBe(0);
    // Money trail survives unlinked; audit/support trails survive scrubbed.
    const pass = row<{ attached_event_id: string | null }>(
      await db.prepare(`SELECT attached_event_id FROM event_passes WHERE id = ?`).get(passId));
    expect(pass?.attached_event_id).toBeNull();
    expect(await count(
      `SELECT COUNT(*) AS n FROM audit_log WHERE event_id = ? AND detail LIKE ?`,
      ev.id, `%${SECRET}%`)).toBe(0);
    expect(await count(
      `SELECT COUNT(*) AS n FROM support_access_grants
        WHERE event_id = ? AND (reason LIKE ? OR revoked_at IS NULL)`,
      ev.id, `%${SECRET}%`)).toBe(0);
    expect(await count(
      `SELECT COUNT(*) AS n FROM access_audit_log
        WHERE event_id = ? AND (reason LIKE ? OR before_json LIKE ? OR after_json LIKE ?)`,
      ev.id, `%${SECRET}%`, `%${SECRET}%`, `%${SECRET}%`)).toBe(0);
    // Deliberate tombstone stays: old links answer 410, not 404.
    expect(await count(
      `SELECT COUNT(*) AS n FROM deleted_events WHERE event_id = ?`, ev.id)).toBe(1);
    // Foreign tenant untouched.
    expect(await getEvent(foreign.id)).toBeTruthy();
    expect(await count(
      `SELECT COUNT(*) AS n FROM deleted_guests WHERE event_id = ?`, foreign.id)).toBe(1);
  });
});

describe("SEC2 characterisation: cross-account IDOR", () => {
  it("account B cannot delete or label account A's event", async () => {
    const db = await getDb();
    const a = (await createAccount(
      `idor-a-${randomUUID()}@example.com`, "pw-long-enough")).account;
    const b = (await createAccount(
      `idor-b-${randomUUID()}@example.com`, "pw-long-enough")).account;
    const ev = await makeEvent(`IDOR target ${randomUUID()}`);
    await db.prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
      .run(a.id, ev.id);
    const bSession = await createSession(b.id, "audit");
    const del = await deleteEventRoute(
      sessionReq("DELETE", `http://localhost/api/events/${ev.id}`, bSession),
      { params: Promise.resolve({ id: ev.id }) });
    expect(del.status).toBe(403);
    expect(await getEvent(ev.id)).toBeTruthy();
    const label = await putClientLabel(
      sessionReq("PUT", `http://localhost/api/events/${ev.id}/client-label`,
        bSession, { label: "stolen" }),
      { params: Promise.resolve({ id: ev.id }) });
    expect(label.status).toBe(404);
    expect(await count(
      `SELECT COUNT(*) AS n FROM event_client_labels WHERE event_id = ?`, ev.id)).toBe(0);
  });
});

describe("SEC2 characterisation: mass assignment / operator", () => {
  it("register ignores isOperator/role fields; operator surface stays shut", async () => {
    const email = `mass-${randomUUID()}@example.com`;
    const res = await postRegister(new NextRequest(
      new URL("http://localhost/api/auth/register"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email, password: "pw-long-enough",
          isOperator: true, is_operator: 1, role: "operator",
          ownerAccountId: "someone-else",
        }),
      }));
    expect(res.status).toBe(201);
    const db = await getDb();
    const acct = row<{ id: string; is_operator: number }>(
      await db.prepare(`SELECT id, is_operator FROM host_accounts WHERE email = ?`).get(email));
    expect(acct?.is_operator).toBe(0);
    const session = await createSession(acct!.id, "audit");
    const overview = await getOperatorOverview(sessionReq(
      "GET", "http://localhost/api/operator/overview", session));
    expect(overview.status).toBeGreaterThanOrEqual(401);
    expect(overview.status).toBeLessThan(500);
  });
});

describe("SEC2 characterisation: guest-token scope", () => {
  it("a guest token is not host authority and cannot hold another event's seat", async () => {
    const evA = await makeEvent(`Guest scope A ${randomUUID()}`);
    const evB = await makeEvent(`Guest scope B ${randomUUID()}`);
    const [guestA] = await saveGuests(evA.id, [{ name: "Guest A", partySize: 1 }]);
    const db = await getDb();
    const seatB = row<{ id: string }>(
      await db.prepare(`SELECT id FROM seats WHERE event_id = ? LIMIT 1`).get(evB.id))!;
    await expect(holdSeat(guestA.id, seatB.id)).rejects.toThrow();
    const seatAfter = row<{ status: string; held_by_guest_id: string | null }>(
      await db.prepare(`SELECT status, held_by_guest_id FROM seats WHERE id = ?`).get(seatB.id));
    expect(seatAfter?.held_by_guest_id).toBeNull();
    // Guest token presented as the host secret: no guest management.
    const res = await patchGuest(new NextRequest(new URL(
      `http://localhost/api/events/${evA.id}/guests/${guestA.id}?host=${guestA.token}`), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remove" }),
    }), { params: Promise.resolve({ id: evA.id, guestId: guestA.id }) });
    expect(res.status).toBe(403);
    expect(await count(
      `SELECT COUNT(*) AS n FROM guests WHERE id = ?`, guestA.id)).toBe(1);
  });
});

describe("SEC7 characterisation: AI prompt boundary", () => {
  it("write prompt strips phone/email/code typed into host facts", () => {
    const prompt = buildWritePrompt("invitation", "warm", "en", {
      eventName: `Wedding call 01001234567 ${SECRET}`,
      dateText: "March 20", timeText: "7pm",
      venueName: "Hall mail host@example.com", venueCity: "Cairo",
      mealOptions: ["Meat"], inviteText: "Welcome, ring +20 100 123 4567",
      organizerName: "Organizer", extraLine: "code QW-XR95-PP",
    });
    expect(prompt).not.toContain("01001234567");
    expect(prompt).not.toContain("host@example.com");
    expect(prompt).not.toContain("+20 100 123 4567");
  });
});
