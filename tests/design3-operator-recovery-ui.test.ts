/**
 * Design3 slice 2 — operator recovery UI for the existing
 * POST /api/operator/events/[id]/host-secret-recovery.
 *
 * The API (operator + CSRF + fresh step-up + typed reason, audited
 * in both trails, CAS one-winner) shipped in design2; this slice
 * is only its surface. Proof here:
 *  - deny-by-default render: the recovery component is reachable
 *    only inside OperatorClient, which the server page renders
 *    only after the is_operator check — anonymous and
 *    non-operator branches never contain it;
 *  - the client holds no authority and leaks nothing: CSRF header
 *    on the POST, event id encoded, no storage/console/history
 *    writes, the raw hostSecret is never rendered on its own, the
 *    one-time result starts masked and can be wiped;
 *  - deliberate action: event id + reason (>= 3, matching the
 *    core) + out-of-band verification checkbox + an explicit
 *    confirm step, with a double-submit guard;
 *  - EN/AR copy parity and purity for every new key;
 *  - the flow the UI drives: anonymous / non-operator /
 *    no-step-up / no-CSRF all 403 and provision nothing, then
 *    operator + step-up + reason succeeds once (201, audited,
 *    secrets absent from both audit trails, second call 409).
 */
import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { verifyHostSecret } from "@/lib/host-auth";
import { verifyRecoveryCode } from "@/lib/host-recovery";
import { getDict } from "@/lib/i18n";
import { POST as operatorRecover } from "@/app/api/operator/events/[id]/host-secret-recovery/route";
import { POST as stepUpRoute } from "@/app/api/operator/step-up/route";

await useTempDb();

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const RECOVERY_KEYS = [
  "operatorRecoveryTitle", "operatorRecoveryBody",
  "operatorRecoveryVerifiedLabel",
  "operatorRecoveryButton", "operatorRecoveryConfirmTitle",
  "operatorRecoveryConfirmBody", "operatorRecoveryConfirmButton",
  "operatorRecoveryStepUpHint",
  "operatorRecoveryDoneTitle", "operatorRecoveryDoneBody",
  "operatorRecoveryLinkLabel", "operatorRecoveryCodeLabel",
  "operatorRecoveryRevealButton", "operatorRecoveryHideButton",
  "operatorRecoveryClearButton", "operatorRecoveryConflictTitle",
  "operatorRecoveryConflictWhy", "operatorRecoveryConflictNext",
] as const;

describe("operator recovery UI — deny by default, no leakage", () => {
  it("renders only behind the server operator gate", () => {
    const page = read("src/app/operator/page.tsx");
    // Server resolves session + is_operator before any surface.
    expect(page).toContain("isOperatorAccount(session.account.id)");
    expect(page).toContain("operatorSignedOut");
    expect(page).toContain("operatorNotOperator");
    // The client (and therefore recovery) renders in one place:
    // the operator branch's surface component.
    expect(page.match(/<OperatorClient/g)).toHaveLength(1);
    expect(page).not.toContain("OperatorRecovery");
    const client = read("src/app/operator/OperatorClient.tsx");
    expect(client).toContain("<OperatorRecovery");
  });

  it("posts with CSRF to the encoded event id and stores/logs nothing", () => {
    const ui = read("src/app/operator/OperatorRecovery.tsx");
    expect(ui).toContain("csrfHeaders()");
    expect(ui).toContain(
      "`/api/operator/events/${encodeURIComponent(eventId.trim())}/host-secret-recovery`",
    );
    expect(ui).toContain('method: "POST"');
    for (const leak of [
      "localStorage", "sessionStorage", "console.", "history.",
      "document.cookie", "window.location",
    ]) {
      expect(ui, leak).not.toContain(leak);
    }
    // The raw secret is never a rendered value of its own; only
    // the host link (which embeds it) and the recovery code show.
    expect(ui).not.toContain("data.hostSecret");
    expect(ui).not.toContain("{result.hostSecret}");
  });

  it("requires event, reason, verification and an explicit confirm; guards double-submit", () => {
    const ui = read("src/app/operator/OperatorRecovery.tsx");
    expect(ui).toContain("reason.trim().length >= 3");
    expect(ui).toContain("verified");
    expect(ui).toContain("armed");
    expect(ui).toContain("if (busy) return");
    expect(ui).toContain("disabled={!ready || busy}");
  });

  it("shows the one-time result masked first, with reveal and wipe", () => {
    const ui = read("src/app/operator/OperatorRecovery.tsx");
    expect(ui).toContain("useState(false)"); // revealed starts false
    expect(ui).toContain("operatorRecoveryRevealButton");
    expect(ui).toContain("operatorRecoveryClearButton");
    expect(ui).toContain("setResult(null)");
    expect(ui).toContain("CopyButton");
  });

  it("EN and AR carry every recovery key, pure in each language", () => {
    const en = getDict("en") as unknown as Record<string, string>;
    const ar = getDict("ar") as unknown as Record<string, string>;
    for (const key of RECOVERY_KEYS) {
      expect(en[key], `en ${key}`).toBeTruthy();
      expect(ar[key], `ar ${key}`).toBeTruthy();
      expect(en[key], `en purity ${key}`).not.toMatch(/[؀-ۿ]/);
      expect(ar[key], `ar purity ${key}`).toMatch(/[؀-ۿ]/);
    }
  });
});

const PASSWORD = "correct-horse-battery";
let ip = 1;
function req(url: string, opts: { body?: unknown; cookie?: string; csrf?: string } = {}) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": `198.51.105.${(ip++ % 250) + 1}`,
  };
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
    await (await getDb())
      .prepare(`UPDATE host_accounts SET is_operator = 1 WHERE id = ?`)
      .run(account.id);
  }
  const { token, csrfToken } = await createSession(account.id, "test device");
  return {
    accountId: account.id,
    cookie: `si_session=${token}; si_csrf=${csrfToken}`,
    csrf: csrfToken,
  };
}

describe("operator recovery UI — the flow it drives", () => {
  it("anon, non-operator, no-step-up and no-CSRF are 403; operator flow succeeds once, audited, no secret in audit", async () => {
    const event = await makeEvent(`D3 recovery ${Date.now()}-${Math.random()}`);
    const body = { reason: "host verified out of band, every proof lost" };
    const call = (opts: Parameters<typeof req>[1]) =>
      operatorRecover(req(recoverUrl(event.id), { body, ...opts }), params(event.id));

    const anon = await call({});
    expect(anon.status).toBe(403);
    expect(JSON.stringify(await anon.json())).not.toContain("hostSecret");

    const stranger = await actor();
    const nonOperator = await call({ cookie: stranger.cookie, csrf: stranger.csrf });
    expect(nonOperator.status).toBe(403);
    expect((await nonOperator.json()).code).toBe("OPERATOR_REQUIRED");

    const noStepUp = await actor(true);
    const stale = await call({ cookie: noStepUp.cookie, csrf: noStepUp.csrf });
    expect(stale.status).toBe(403);
    expect((await stale.json()).code).toBe("STEP_UP_REQUIRED");

    const op = await actor(true);
    const stepped = await stepUpRoute(req("http://localhost/api/operator/step-up", {
      body: { method: "password", password: PASSWORD },
      cookie: op.cookie, csrf: op.csrf,
    }));
    expect(stepped.status).toBe(200);

    const noCsrf = await call({ cookie: op.cookie });
    expect(noCsrf.status).toBe(403);
    expect((await noCsrf.json()).code).toBe("CSRF_FAILED");

    // Every refusal above provisioned nothing: the real call works.
    const ok = await call({ cookie: op.cookie, csrf: op.csrf });
    expect(ok.status).toBe(201);
    const data = await ok.json();
    expect(await verifyHostSecret(event.id, data.hostSecret)).toBe(true);
    expect(data.hostLink).toContain(`/events/${event.id}?host=${data.hostSecret}`);
    expect(await verifyRecoveryCode(event.id, data.recoveryCode)).toBe(true);

    const db = await getDb();
    for (const table of ["access_audit_log", "audit_log"]) {
      const rows = (await db
        .prepare(`SELECT * FROM ${table} WHERE event_id = ?`)
        .all(event.id)) as Record<string, unknown>[];
      const mine = rows.filter((r) => r.action === "host_secret_operator_recovered");
      expect(mine.length, table).toBe(1);
      const text = JSON.stringify(rows);
      expect(text).not.toContain(data.hostSecret);
      expect(text).not.toContain(data.recoveryCode);
    }

    const again = await call({ cookie: op.cookie, csrf: op.csrf });
    expect(again.status).toBe(409);
    expect(JSON.stringify(await again.json())).not.toContain(data.hostSecret);
  });
});
