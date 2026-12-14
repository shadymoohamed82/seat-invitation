/**
 * Market gaps 9.10 — account data export + safe erasure path.
 *
 * Checks first. The contract pinned here:
 * - Export is the signed-in owner's OWN data only. There is no
 *   account-id parameter to tamper with (IDOR by construction), a
 *   body naming another account is ignored, and another account's
 *   events/guests never appear.
 * - No credential material ever leaves: password/reset/session/
 *   CSRF hashes, host/deputy/door secrets, guest tokens and entry
 *   codes, provider tokens, passkey material — allowlisted columns
 *   plus a recursive scrub of JSON blobs, proven against planted
 *   secret values, not by reading the builder.
 * - Export and erasure-request need a fresh password confirmation
 *   (the operator step-up pattern); an OAuth-only account (sentinel
 *   hash) gets a named refusal, never a silent pass.
 * - Erasure ships as preview (dry-run counts + blockers + what is
 *   retained anonymised) + a recorded, cancellable request. It
 *   deletes NOTHING by itself: full execution is unsafe to automate
 *   flag-off (live nights, entitlement/audit retention, workspace
 *   ownership, backups) — see docs/account-data-erasure.md.
 * - Every export / request / cancel is audit-logged with the
 *   account id on the row and counts only in the detail.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb, rows } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { POST as exportRoute } from "@/app/api/account/data-export/route";
import {
  GET as erasurePreviewRoute,
  POST as erasureRequestRoute,
  DELETE as erasureCancelRoute,
} from "@/app/api/account/erasure/route";
import { useTempDb } from "./setup";

const PASSWORD = "correct-horse-battery";
let ip = 1;
const nextIp = () => `198.51.100.${(ip++ % 250) + 1}`;

function req(
  url: string,
  opts: { method?: string; body?: unknown; cookie?: string; csrf?: string } = {},
) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.csrf) headers["x-csrf-token"] = opts.csrf;
  return new NextRequest(url, {
    method: opts.method ?? "POST",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

interface Host { accountId: string; email: string; cookie: string; csrf: string }
async function host(email = `${randomUUID()}@example.com`): Promise<Host> {
  const { account } = await createAccount(email, PASSWORD);
  const { token, csrfToken } = await createSession(account.id, "test device");
  return {
    accountId: account.id, email,
    cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken,
  };
}

/** Plant one owned event + guest with recognisable secret values. */
async function plantEvent(h: Host, marker: string): Promise<string> {
  const db = await getDb();
  const eventId = `evt-${marker}-${randomUUID()}`;
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO events (id, name, date, venue_id, link_mode, meal_options,
       invite_text, theme_override, host_secret_hash, custom_questions, status,
       created_at, door_pin, recovery_hash, deputy_name, deputy_secret_hash,
       owner_account_id, door_mode, door_credential_hash)
     VALUES (?, ?, '2027-06-01T19:00:00', NULL, 'general', '[]', ?, ?, ?, '[]',
       'active', ?, '97531', ?, 'Dana Deputy', ?, ?, 'name-list', ?)`,
  ).run(
    eventId, `Night ${marker}`, `invite ${marker}`,
    JSON.stringify({ gold: "#C9A227", hostSecret: `THEME-SECRET-${marker}` }),
    `HOST-HASH-${marker}`, now, `RECOVERY-HASH-${marker}`,
    `DEPUTY-HASH-${marker}`, h.accountId, `DOOR-HASH-${marker}`,
  );
  await db.prepare(
    `INSERT INTO guests (id, event_id, name, party_size, token, entry_code,
       status, phone, answers, created_at)
     VALUES (?, ?, ?, 2, ?, ?, 'CONFIRMED', ?, ?, ?)`,
  ).run(
    `gst-${marker}`, eventId, `Guest ${marker}`,
    `GUEST-TOKEN-${marker}`, `ENTRY-${marker}`, `+2010-${marker}`,
    JSON.stringify({ note: "window seat", token: `ANSWER-TOKEN-${marker}` }), now,
  );
  return eventId;
}

const postExport = (h?: Host, body: unknown = { password: PASSWORD }) =>
  exportRoute(req("http://localhost/api/account/data-export", {
    body, cookie: h?.cookie, csrf: h?.csrf,
  }));

beforeEach(async () => {
  await useTempDb();
});

describe("account data export (9.10)", () => {
  it("anonymous is refused; wrong password is refused by name", async () => {
    expect((await postExport()).status).toBe(401);
    const h = await host();
    const wrong = await postExport(h, { password: "not-the-password-1" });
    expect(wrong.status).toBe(403);
    expect((await wrong.json()).code).toBe("PASSWORD_CONFIRM_FAILED");
  });

  it("cookie-auth export without CSRF is refused", async () => {
    const h = await host();
    const res = await exportRoute(req("http://localhost/api/account/data-export", {
      body: { password: PASSWORD }, cookie: h.cookie,
    }));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("CSRF_FAILED");
  });

  it("exports own account, event and guest — and nothing secret", async () => {
    const h = await host();
    await plantEvent(h, "mine");
    const res = await postExport(h);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/attachment/);
    const text = await res.text();
    const data = JSON.parse(text);
    expect(data.account.email).toBe(h.email);
    expect(data.events).toHaveLength(1);
    expect(data.events[0].name).toBe("Night mine");
    expect(data.events[0].guests[0].name).toBe("Guest mine");
    expect(data.events[0].guests[0].phone).toBe("+2010-mine");
    // Planted credentials must not appear anywhere in the file.
    for (const secret of [
      "HOST-HASH-mine", "RECOVERY-HASH-mine", "DEPUTY-HASH-mine",
      "DOOR-HASH-mine", "GUEST-TOKEN-mine", "ENTRY-mine",
      "THEME-SECRET-mine", "ANSWER-TOKEN-mine", "97531",
      "scrypt$", PASSWORD,
    ]) {
      expect(text, secret).not.toContain(secret);
    }
    // The exclusions are named in the file itself, not silent.
    expect(data.excluded.join(" ")).toMatch(/password/i);
    expect(data.excluded.join(" ")).toMatch(/token/i);
  });

  it("IDOR: another account's data never appears, body accountId ignored", async () => {
    const mine = await host();
    const theirs = await host();
    await plantEvent(mine, "mine");
    await plantEvent(theirs, "theirs");
    const res = await postExport(mine, {
      password: PASSWORD, accountId: theirs.accountId,
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("Night mine");
    expect(text).not.toContain("theirs");
    expect(text).not.toContain(theirs.email);
    expect(text).not.toContain(theirs.accountId);
  });

  it("OAuth-only account gets the named password-confirm refusal", async () => {
    const h = await host();
    await (await getDb()).prepare(
      `UPDATE host_accounts SET password_hash = 'oauth-only$no-password' WHERE id = ?`,
    ).run(h.accountId);
    const res = await postExport(h);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("PASSWORD_CONFIRM_UNAVAILABLE");
  });

  it("export is audit-logged with the account id, counts only", async () => {
    const h = await host();
    await plantEvent(h, "mine");
    expect((await postExport(h)).status).toBe(200);
    const audit = rows<Record<string, unknown>>(
      await (await getDb()).prepare(
        `SELECT * FROM audit_log WHERE action = 'account_data_exported'`,
      ).all(),
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].account_id).toBe(h.accountId);
    expect(audit[0].event_id).toBeNull();
    expect(String(audit[0].detail)).not.toContain(h.email);
    expect(String(audit[0].detail)).toMatch(/events=1/);
  });
});

describe("erasure preview + request (9.10, safe path)", () => {
  const getPreview = (h?: Host) =>
    erasurePreviewRoute(req("http://localhost/api/account/erasure", {
      method: "GET", cookie: h?.cookie,
    }));
  const postRequest = (h: Host, body: unknown = { password: PASSWORD, confirm: true }) =>
    erasureRequestRoute(req("http://localhost/api/account/erasure", {
      body, cookie: h.cookie, csrf: h.csrf,
    }));

  it("preview is owner-only, counts only, names blockers and retention", async () => {
    expect((await getPreview()).status).toBe(401);
    const h = await host();
    const other = await host();
    await plantEvent(h, "mine");
    await plantEvent(other, "theirs");
    const res = await getPreview(h);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.counts.events).toBe(1);
    expect(body.counts.guests).toBe(1);
    expect(body.counts.upcomingEvents).toBe(1);
    expect(body.blockers.map((b: { code: string }) => b.code))
      .toContain("UPCOMING_EVENT");
    expect(body.retained.join(" ")).toMatch(/audit/i);
    expect(body.retained.join(" ")).toMatch(/pass|entitlement/i);
    expect(body.pendingRequest).toBeNull();
    expect(JSON.stringify(body)).not.toContain("theirs");
    expect(JSON.stringify(body)).not.toContain("Guest mine");
  });

  it("request needs password + explicit confirm; records, deletes nothing", async () => {
    const h = await host();
    const eventId = await plantEvent(h, "mine");
    expect((await postRequest(h, { password: PASSWORD })).status).toBe(400);
    const wrong = await postRequest(h, { password: "nope-nope-nope-1", confirm: true });
    expect(wrong.status).toBe(403);
    expect((await wrong.json()).code).toBe("PASSWORD_CONFIRM_FAILED");

    const res = await postRequest(h);
    expect(res.status).toBe(201);
    const { request } = await res.json();
    expect(request.status).toBe("pending");
    // Nothing was deleted by asking: account, event, guest all stand.
    const db = await getDb();
    for (const [table, id] of [
      ["host_accounts", h.accountId], ["events", eventId], ["guests", "gst-mine"],
    ] as const) {
      const found = await db.prepare(`SELECT id FROM ${table} WHERE id = ?`).get(id);
      expect(found, table).toBeTruthy();
    }
    // A second pending request is refused by name.
    const again = await postRequest(h);
    expect(again.status).toBe(409);
    expect((await again.json()).code).toBe("ERASURE_ALREADY_REQUESTED");
    // Preview now shows the pending request.
    expect((await (await getPreview(h)).json()).pendingRequest?.id).toBe(request.id);
  });

  it("cancel withdraws the pending request; a fresh one may follow", async () => {
    const h = await host();
    await postRequest(h);
    const cancel = await erasureCancelRoute(req("http://localhost/api/account/erasure", {
      method: "DELETE", cookie: h.cookie, csrf: h.csrf,
    }));
    expect(cancel.status).toBe(200);
    expect((await (await getPreview(h)).json()).pendingRequest).toBeNull();
    const none = await erasureCancelRoute(req("http://localhost/api/account/erasure", {
      method: "DELETE", cookie: h.cookie, csrf: h.csrf,
    }));
    expect(none.status).toBe(404);
    expect((await postRequest(h)).status).toBe(201);
  });

  it("the operator account cannot self-erase (platform lockout guard)", async () => {
    const h = await host();
    await (await getDb()).prepare(
      `UPDATE host_accounts SET is_operator = 1 WHERE id = ?`,
    ).run(h.accountId);
    const preview = await (await getPreview(h)).json();
    expect(preview.blockers.map((b: { code: string }) => b.code))
      .toContain("OPERATOR_ACCOUNT");
    const res = await postRequest(h);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("ERASURE_BLOCKED");
  });

  it("request and cancel are audit-logged, counts only", async () => {
    const h = await host();
    await plantEvent(h, "mine");
    await postRequest(h);
    await erasureCancelRoute(req("http://localhost/api/account/erasure", {
      method: "DELETE", cookie: h.cookie, csrf: h.csrf,
    }));
    const audit = rows<Record<string, unknown>>(
      await (await getDb()).prepare(
        `SELECT * FROM audit_log WHERE action LIKE 'account_erasure_%' ORDER BY created_at`,
      ).all(),
    );
    expect(audit.map((a) => a.action)).toEqual([
      "account_erasure_requested", "account_erasure_cancelled",
    ]);
    for (const row of audit) {
      expect(row.account_id).toBe(h.accountId);
      expect(String(row.detail ?? "")).not.toContain(h.email);
    }
  });
});
