/**
 * Design2 security slice — legacy no-proof operator recovery +
 * backup door-credential carry (guardrails §13 P1.2 follow-up).
 *
 * Root causes pinned here:
 * 1. Close-round security A locked host-secret provisioning behind
 *    proof of ownership (owner session or recovery code). A legacy
 *    event with NEITHER (no owner, no recovery hash, no host
 *    secret) therefore had NO path back in — "operator intervention"
 *    was named in comments but did not exist. Fix: an operator-only
 *    break-glass route (operator session + CSRF + fresh step-up +
 *    typed reason, audited in both trails) that provisions a host
 *    secret AND a fresh recovery code in one CAS conditional UPDATE
 *    that only fires while all three proofs are still absent. The
 *    event id is never proof; an event with any proof path is
 *    refused here (use that path); the demo is refused.
 * 2. The door credential (migration 036) lives as a hash on the
 *    events row, so the logical backup carries it — but nothing
 *    proved the round-trip, that only the hash travels, or that a
 *    pre-036 backup restores fail-closed instead of failing.
 */
import { describe, expect, it } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent, doorCredentials } from "./setup";
import { getDb, closeDb } from "@/lib/db";
import { createAccount, createSession, claimEvent } from "@/lib/host-accounts";
import { verifyHostSecret, DEMO_EVENT_ID } from "@/lib/host-auth";
import { verifyRecoveryCode, provisionRecoveryCode } from "@/lib/host-recovery";
import { verifyDoorCredential, rotateDoorCredential } from "@/lib/door-credential";
import { recoverLockedLegacyEvent } from "@/features/access";
import { POST as operatorRecover } from "@/app/api/operator/events/[id]/host-secret-recovery/route";
import { POST as stepUpRoute } from "@/app/api/operator/step-up/route";
import { POST as postHostSecret } from "@/app/api/events/[id]/host-secret/route";
import { dumpDatabase, restoreDatabase, type BackupFile } from "@/lib/backup";

await useTempDb();
const PASSWORD = "correct-horse-battery";
let ip = 1;
const nextIp = () => `198.51.104.${(ip++ % 250) + 1}`;

function req(url: string, opts: { body?: unknown; cookie?: string; csrf?: string } = {}) {
  const headers: Record<string, string> = { "x-vercel-forwarded-for": nextIp() };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.csrf) headers["x-csrf-token"] = opts.csrf;
  return new NextRequest(url, {
    method: "POST", headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const recoverUrl = (id: string) =>
  `http://localhost/api/operator/events/${id}/host-secret-recovery`;

interface Actor { accountId: string; cookie: string; csrf: string }
async function actor(operator = false): Promise<Actor> {
  const { account } = await createAccount(`${randomUUID()}@example.com`, PASSWORD);
  if (operator) {
    // The ONLY way is_operator is ever set: direct DB action.
    await (await getDb()).prepare(`UPDATE host_accounts SET is_operator = 1 WHERE id = ?`).run(account.id);
  }
  const { token, csrfToken } = await createSession(account.id, "test device");
  return { accountId: account.id, cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken };
}
async function steppedOperator(): Promise<Actor> {
  const op = await actor(true);
  const res = await stepUpRoute(req("http://localhost/api/operator/step-up", {
    body: { method: "password", password: PASSWORD }, cookie: op.cookie, csrf: op.csrf,
  }));
  expect(res.status).toBe(200);
  return op;
}
async function auditRows(table: string, eventId: string) {
  const db = await getDb();
  return (await db.prepare(`SELECT * FROM ${table} WHERE event_id = ?`).all(eventId)) as Record<string, unknown>[];
}

describe("operator recovery of a legacy no-proof event", () => {
  it("event id alone still proves nothing on the public provisioning route", async () => {
    const event = await makeEvent(`D2 locked ${Date.now()}-${Math.random()}`);
    const res = await postHostSecret(req(`http://localhost/api/events/${event.id}/host-secret`, { body: {} }), params(event.id));
    expect(res.status).toBe(403);
  });

  it("anonymous, non-operator, no-step-up and no-CSRF callers are refused; nothing provisions", async () => {
    const event = await makeEvent(`D2 gate ${Date.now()}-${Math.random()}`);
    const body = { reason: "host lost every proof, verified by phone" };
    expect((await operatorRecover(req(recoverUrl(event.id), { body }), params(event.id))).status).toBe(403);
    const stranger = await actor();
    expect((await operatorRecover(req(recoverUrl(event.id), { body, cookie: stranger.cookie, csrf: stranger.csrf }), params(event.id))).status).toBe(403);
    const noStepUp = await actor(true);
    const refused = await operatorRecover(req(recoverUrl(event.id), { body, cookie: noStepUp.cookie, csrf: noStepUp.csrf }), params(event.id));
    expect(refused.status).toBe(403);
    expect((await refused.json()).code).toBe("STEP_UP_REQUIRED");
    const op = await steppedOperator();
    const noCsrf = await operatorRecover(req(recoverUrl(event.id), { body, cookie: op.cookie }), params(event.id));
    expect(noCsrf.status).toBe(403);
    expect((await noCsrf.json()).code).toBe("CSRF_FAILED");
    // Still locked: a correct operator call afterwards succeeds,
    // proving the refusals above provisioned nothing.
    const ok = await operatorRecover(req(recoverUrl(event.id), { body, cookie: op.cookie, csrf: op.csrf }), params(event.id));
    expect(ok.status).toBe(201);
  });

  it("operator + step-up + reason provisions secret + recovery code once, audited, secrets never in audit", async () => {
    const event = await makeEvent(`D2 recover ${Date.now()}-${Math.random()}`);
    const op = await steppedOperator();
    const reason = "legacy event, host verified out of band";
    const res = await operatorRecover(req(recoverUrl(event.id), {
      body: { reason }, cookie: op.cookie, csrf: op.csrf,
    }), params(event.id));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(await verifyHostSecret(event.id, data.hostSecret)).toBe(true);
    expect(data.hostLink).toContain(`/events/${event.id}?host=${data.hostSecret}`);
    expect(await verifyRecoveryCode(event.id, data.recoveryCode)).toBe(true);

    const access = await auditRows("access_audit_log", event.id);
    const mine = access.filter((r) => r.action === "host_secret_operator_recovered");
    expect(mine.length).toBe(1);
    expect(mine[0].actor_account_id).toBe(op.accountId);
    expect(mine[0].reason).toBe(reason);
    const eventAudit = await auditRows("audit_log", event.id);
    expect(eventAudit.filter((r) => r.action === "host_secret_operator_recovered").length).toBe(1);
    for (const row of [...access, ...eventAudit]) {
      const text = JSON.stringify(row);
      expect(text).not.toContain(data.hostSecret);
      expect(text).not.toContain(data.recoveryCode);
    }

    // Second call: the event has proofs now — refused, no rotation.
    const again = await operatorRecover(req(recoverUrl(event.id), {
      body: { reason }, cookie: op.cookie, csrf: op.csrf,
    }), params(event.id));
    expect(again.status).toBe(409);
    expect(await verifyHostSecret(event.id, data.hostSecret)).toBe(true);
  });

  it("refuses events that still have a proof path, the demo, missing events, and reason-less calls", async () => {
    const op = await steppedOperator();
    const call = (id: string, body: unknown = { reason: "operator recovery attempt" }) =>
      operatorRecover(req(recoverUrl(id), { body, cookie: op.cookie, csrf: op.csrf }), params(id));

    const owned = await makeEvent(`D2 owned ${Date.now()}-${Math.random()}`);
    const { account } = await createAccount(`${randomUUID()}@example.com`, PASSWORD);
    expect((await claimEvent(owned.id, account.id)).outcome).toBe("claimed");
    expect((await call(owned.id)).status).toBe(409);

    const withRecovery = await makeEvent(`D2 rec ${Date.now()}-${Math.random()}`);
    await provisionRecoveryCode(withRecovery.id);
    expect((await call(withRecovery.id)).status).toBe(409);

    expect((await call(DEMO_EVENT_ID)).status).toBe(409);
    expect((await call("no-such-event")).status).toBe(404);

    const locked = await makeEvent(`D2 reason ${Date.now()}-${Math.random()}`);
    expect((await call(locked.id, {})).status).toBe(400);
    expect((await call(locked.id, { reason: "x" })).status).toBe(400);
  });

  it("core re-checks the operator flag: a non-operator account id mints nothing", async () => {
    const event = await makeEvent(`D2 core ${Date.now()}-${Math.random()}`);
    const stranger = await actor();
    const result = await recoverLockedLegacyEvent({
      operatorAccountId: stranger.accountId, eventId: event.id, reason: "direct core call",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("OPERATOR_REQUIRED");
  });

  it("concurrent operator recoveries: exactly one winner, its secret works, one audit row", async () => {
    const event = await makeEvent(`D2 race ${Date.now()}-${Math.random()}`);
    const op = await steppedOperator();
    const results = await Promise.all([0, 1, 2].map(() =>
      recoverLockedLegacyEvent({
        operatorAccountId: op.accountId, eventId: event.id, reason: "concurrent recovery",
      })));
    const winners = results.filter((r) => r.ok);
    expect(winners.length).toBe(1);
    if (winners[0].ok) {
      expect(await verifyHostSecret(event.id, winners[0].hostSecret)).toBe(true);
      expect(await verifyRecoveryCode(event.id, winners[0].recoveryCode)).toBe(true);
    }
    const access = await auditRows("access_audit_log", event.id);
    expect(access.filter((r) => r.action === "host_secret_operator_recovered").length).toBe(1);
  });
});

describe("backup carries the door credential hash (never the plaintext)", () => {
  it("export/import round-trip: hash in file, raw credential absent, restored door verifies", async () => {
    const event = await makeEvent(`D2 backup ${Date.now()}-${Math.random()}`);
    const cred = (await rotateDoorCredential(event.id))!;
    const expectedHash = createHash("sha256").update(cred, "utf8").digest("hex");

    const file = await dumpDatabase();
    const row = (file.tables.events as Record<string, unknown>[]).find((r) => r.id === event.id)!;
    expect(row.door_credential_hash).toBe(expectedHash);
    expect(JSON.stringify(file)).not.toContain(cred);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "seat-d2-backup-"));
    await closeDb();
    process.env.DATABASE_PATH = path.join(tmp, "scratch.db");
    const report = await restoreDatabase(file);
    expect(report.verified).toBe(true);
    expect(report.mismatches).toEqual([]);
    expect(await verifyDoorCredential(event.id, cred)).toBe(true);
    expect(await verifyDoorCredential(event.id, "wrong-credential")).toBe(false);
    // The fixture map still names this event; keep it honest.
    doorCredentials.set(event.id, cred);
  });

  it("pre-036 backup (no door_credential_hash column) restores fail-closed, not failed", async () => {
    const file = await dumpDatabase();
    const old: BackupFile = JSON.parse(JSON.stringify(file)) as BackupFile;
    for (const row of old.tables.events as Record<string, unknown>[]) {
      delete row.door_credential_hash;
    }
    old.checksum = createHash("sha256").update(JSON.stringify(old.tables), "utf8").digest("hex");
    const report = await restoreDatabase(old, { force: true });
    expect(report.verified).toBe(true);
    expect(report.mismatches).toEqual([]);
    const [eventRow] = old.tables.events as Record<string, unknown>[];
    // No credential was carried, so nothing verifies — the host
    // creates a fresh door link; the door never opens by default.
    expect(await verifyDoorCredential(eventRow.id as string, "anything")).toBe(false);
  });
});
