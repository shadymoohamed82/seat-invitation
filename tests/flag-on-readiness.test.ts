/**
 * Close-round slice 3 — lock/auth/team flag-on readiness.
 * Scratch DB only. Flags stay OFF in shipped code; these tests
 * prove the readiness machinery that must pass BEFORE any flip:
 * operator ≥2 passkeys (DB-counted, never attested into truth),
 * grandfather backfill rollback (dry-run default, idempotent,
 * refuses while enforcing, never touches paid passes), and
 * flag-off = today's product for guest/door copy surfaces.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import {
  evaluateOperatorPasskeys,
  executeGrandfatherBackfill,
  operatorPasskeyReadiness,
  rollbackGrandfatherBackfill,
} from "@/features/access";
import { accessLockMode } from "@/lib/shared/access-mode";
import { authBetterEnabled } from "@/lib/shared/auth-better-mode";
import { teamWorkspacesEnabled } from "@/lib/shared/team-mode";
import { makeEvent, useTempDb } from "./setup";

const FLAG_KEYS = ["ACCESS_LOCK_MODE", "AUTH_BETTER_ENABLED", "TEAM_WORKSPACES"];
let saved: Record<string, string | undefined> = {};
beforeEach(async () => {
  saved = Object.fromEntries(FLAG_KEYS.map((k) => [k, process.env[k]]));
  for (const k of FLAG_KEYS) delete process.env[k];
  await useTempDb();
});
afterEach(() => {
  for (const k of FLAG_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

async function operatorWithPasskeys(labels: (string | null)[]) {
  const { account } = await createAccount(`op-${randomUUID()}@example.test`, "correct-horse-12");
  const db = await getDb();
  await db.prepare("UPDATE host_accounts SET is_operator = 1 WHERE id = ?").run(account.id);
  for (const label of labels) {
    await db.prepare(
      `INSERT INTO auth_passkeys (id, account_id, credential_id, public_key, counter, device_label, created_at)
       VALUES (?, ?, ?, 'scratch-public-key', 0, ?, ?)`,
    ).run(randomUUID(), account.id, `cred-${randomUUID()}`, label, new Date().toISOString());
  }
  return account;
}

describe("flag-off zero behaviour change (defaults + typos fail toward today)", () => {
  it("all three flags are off when unset or mis-set", () => {
    expect(accessLockMode({})).toBe("off");
    expect(accessLockMode({ ACCESS_LOCK_MODE: "ENFORCE" })).toBe("off");
    expect(authBetterEnabled({})).toBe(false);
    expect(authBetterEnabled({ AUTH_BETTER_ENABLED: "yes" })).toBe(false);
    expect(teamWorkspacesEnabled({})).toBe(false);
    expect(teamWorkspacesEnabled({ TEAM_WORKSPACES: "ON" })).toBe(false);
  });
});

describe("operator passkey readiness (≥2 before lock live)", () => {
  it("pure verdict: 0/1 not ready, 2 distinct devices ready, same label warns", () => {
    expect(evaluateOperatorPasskeys([]).ready).toBe(false);
    expect(evaluateOperatorPasskeys([{ deviceLabel: "phone" }]).ready).toBe(false);
    const two = evaluateOperatorPasskeys([{ deviceLabel: "phone" }, { deviceLabel: "laptop" }]);
    expect(two.ready).toBe(true);
    expect(two.warnings).toEqual([]);
    const same = evaluateOperatorPasskeys([{ deviceLabel: "phone" }, { deviceLabel: "phone" }]);
    expect(same.ready).toBe(true);
    expect(same.warnings.length).toBe(1);
  });

  it("DB count only counts passkeys on operator accounts", async () => {
    await operatorWithPasskeys(["phone"]);
    const { account: host } = await createAccount(`host-${randomUUID()}@example.test`, "correct-horse-12");
    const db = await getDb();
    await db.prepare(
      `INSERT INTO auth_passkeys (id, account_id, credential_id, public_key, counter, device_label, created_at)
       VALUES (?, ?, ?, 'scratch-public-key', 0, 'host-laptop', ?)`,
    ).run(randomUUID(), host.id, `cred-${randomUUID()}`, new Date().toISOString());
    const one = await operatorPasskeyReadiness();
    expect(one.operatorAccounts).toBe(1);
    expect(one.enrolledPasskeys).toBe(1);
    expect(one.ready).toBe(false);
    await operatorWithPasskeys(["laptop"]); // second operator acct, 2nd key total
    const two = await operatorPasskeyReadiness();
    expect(two.enrolledPasskeys).toBe(2);
    expect(two.ready).toBe(false); // no single operator holds ≥2
    expect(two.maxPasskeysPerOperator).toBe(1);
  });
});

describe("grandfather backfill rollback", () => {
  it("dry-run writes nothing; execute removes only grandfather passes, restores draft stamp, idempotent", async () => {
    const legacy = await makeEvent("Legacy Night");
    const paid = await makeEvent("Paid Night");
    const db = await getDb();
    // A paid pass on the second event must survive rollback untouched.
    await db.prepare(
      `INSERT INTO event_passes (id, account_id, attached_event_id, kind, status, guest_cap, source, source_ref, granted_at)
       VALUES (?, NULL, ?, 'event_pass', 'consumed', 120, 'manual', ?, ?)`,
    ).run(randomUUID(), paid.id, `manual:${paid.id}`, new Date().toISOString());
    await db.prepare("UPDATE events SET published_at = created_at WHERE id = ?").run(paid.id);

    const backfill = await executeGrandfatherBackfill({});
    expect(backfill.ok).toBe(true);
    if (backfill.ok) expect(backfill.inserted).toBe(1); // legacy only; paid already attached

    const dry = await rollbackGrandfatherBackfill({ dryRun: true });
    expect(dry.ok).toBe(true);
    if (dry.ok) { expect(dry.planned).toBe(1); expect(dry.removed).toBe(0); }
    const stillThere = await db.prepare(
      "SELECT COUNT(*) AS n FROM event_passes WHERE source IN ('grandfathered','demo')").get() as { n: number };
    expect(Number(stillThere.n)).toBe(1);

    const done = await rollbackGrandfatherBackfill({});
    expect(done.ok).toBe(true);
    if (done.ok) { expect(done.removed).toBe(1); expect(done.unstampedPublished).toBe(1); }
    const legacyRow = await db.prepare("SELECT published_at FROM events WHERE id = ?").get(legacy.id) as { published_at: string | null };
    expect(legacyRow.published_at).toBeNull();
    const paidRow = await db.prepare(
      "SELECT e.published_at, p.source FROM events e JOIN event_passes p ON p.attached_event_id = e.id WHERE e.id = ?",
    ).get(paid.id) as { published_at: string | null; source: string };
    expect(paidRow.source).toBe("manual");
    expect(paidRow.published_at).not.toBeNull();
    const audit = await db.prepare(
      "SELECT COUNT(*) AS n FROM access_audit_log WHERE action = 'grandfather_backfill_rollback'").get() as { n: number };
    expect(Number(audit.n)).toBe(1);

    const again = await rollbackGrandfatherBackfill({});
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.removed).toBe(0);
  });

  it("refuses to execute while an enforcing stage is on (rollback flag first)", async () => {
    await makeEvent("Legacy Night");
    await executeGrandfatherBackfill({});
    process.env.ACCESS_LOCK_MODE = "enforce-publish";
    const refused = await rollbackGrandfatherBackfill({});
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("LOCK_ALREADY_ENFORCING");
    const dry = await rollbackGrandfatherBackfill({ dryRun: true });
    expect(dry.ok).toBe(true); // reads allowed in any mode
  });
});

describe("provider setup checklist doc", () => {
  it("names env vars + Vercel-only secret handling, carries no secret values", () => {
    const doc = fs.readFileSync(path.join(process.cwd(), "docs/provider-setup-checklist.md"), "utf8");
    for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "MICROSOFT_CLIENT_ID",
      "MICROSOFT_CLIENT_SECRET", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "RESEND_API_KEY"]) {
      expect(doc).toContain(name);
    }
    expect(doc).toMatch(/never.*chat/i);
    expect(doc).not.toMatch(/sk-[A-Za-z0-9]{10,}|re_[A-Za-z0-9]{10,}|GOCSPX-/);
  });
});
