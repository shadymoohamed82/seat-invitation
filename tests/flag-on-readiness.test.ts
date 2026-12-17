/**
 * Close-round slice 3 — lock/auth/team flag-on readiness.
 * Scratch DB only. Flags stay OFF in shipped code; these tests
 * prove the readiness machinery that must pass BEFORE any flip:
 * operator ≥2 passkeys (DB-counted, never attested into truth),
 * grandfather backfill rollback (dry-run default, idempotent,
 * refuses while enforcing, never touches paid passes), and
 * flag-off = today's product for guest/door copy surfaces.
 */
import { NextRequest } from "next/server";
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

describe("flag defaults (lock/auth default-off; team activated default-on)", () => {
  it("lock + auth are off when unset or mis-set; team is on unless explicit rollback", () => {
    expect(accessLockMode({})).toBe("off");
    expect(accessLockMode({ ACCESS_LOCK_MODE: "ENFORCE" })).toBe("off");
    expect(authBetterEnabled({})).toBe(false);
    expect(authBetterEnabled({ AUTH_BETTER_ENABLED: "yes" })).toBe(false);
    // Activate slice A: team workspaces are shipped core.
    expect(teamWorkspacesEnabled({})).toBe(true);
    expect(teamWorkspacesEnabled({ TEAM_WORKSPACES: "ON" })).toBe(true);
    expect(teamWorkspacesEnabled({ TEAM_WORKSPACES: "off" })).toBe(false);
    expect(teamWorkspacesEnabled({ TEAM_WORKSPACES: "0" })).toBe(false);
    expect(teamWorkspacesEnabled({ TEAM_WORKSPACES: "false" })).toBe(false);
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

describe("provider readiness gate (checklist refinement)", () => {
  it("pair alone is not ready: core secret/URL gate the buttons", async () => {
    const { providerReadiness } = await import("@/features/auth");
    const pair = { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" };
    const noCore = providerReadiness(pair);
    expect(noCore.ready).toBe(false);
    expect(noCore.providers).toEqual([]); // button hidden, never broken
    expect(noCore.blockers).toEqual(expect.arrayContaining([
      "BETTER_AUTH_SECRET_MISSING_OR_SHORT",
      "BETTER_AUTH_URL_MISSING_OR_INVALID",
    ]));
    const core = {
      BETTER_AUTH_SECRET: "x".repeat(32),
      BETTER_AUTH_URL: "https://seat-invitation.vercel.app",
    };
    expect(providerReadiness({ ...core, ...pair })).toMatchObject({
      ready: true, coreReady: true, providers: ["google"], blockers: [],
    });
    // Short secret, http non-localhost URL, blank pair values refuse.
    expect(providerReadiness({ ...core, BETTER_AUTH_SECRET: "short", ...pair }).ready).toBe(false);
    expect(providerReadiness({ ...core, BETTER_AUTH_URL: "http://example.com", ...pair }).ready).toBe(false);
    expect(providerReadiness({ ...core, GOOGLE_CLIENT_ID: " ", GOOGLE_CLIENT_SECRET: "s" }).providers).toEqual([]);
    // Scratch localhost http is allowed; half-configured is named.
    const half = providerReadiness({
      ...core, BETTER_AUTH_URL: "http://localhost:3000", MICROSOFT_CLIENT_ID: "id",
    });
    expect(half.coreReady).toBe(true);
    expect(half.halfConfigured).toEqual(["microsoft"]);
    expect(half.blockers).toContain("PROVIDER_HALF_CONFIGURED");
    expect(half.ready).toBe(false);
    // No secret value ever leaves the verdict.
    expect(JSON.stringify(providerReadiness({ ...core, ...pair }))).not.toContain("secret");
  });

  it("status route flag-on with pair but no core offers nothing", async () => {
    process.env.AUTH_BETTER_ENABLED = "on";
    process.env.GOOGLE_CLIENT_ID = "scratch-id";
    process.env.GOOGLE_CLIENT_SECRET = "scratch-secret";
    delete process.env.BETTER_AUTH_SECRET;
    delete process.env.BETTER_AUTH_URL;
    try {
      const status = await import("@/app/api/auth/better/status/route");
      const res = await status.GET(new NextRequest("http://localhost/api/auth/better/status"));
      expect(res.status).toBe(200);
      expect((await res.json()).providers).toEqual([]);
    } finally {
      delete process.env.AUTH_BETTER_ENABLED;
      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;
    }
  });
});

describe("flip gate: no operator blocks enforce", () => {
  it("attestation cannot outrun a missing operator account", async () => {
    const { evaluateFlipReadiness, reconcileAccessState } =
      await import("@/features/access");
    const rec = await reconcileAccessState({});
    const verdict = evaluateFlipReadiness({
      currentMode: "shadow", target: "enforce-publish",
      passkeyVerified: true,
      reconciliation: { ...rec, preCutoffUncovered: 0, backfillAuditRows: 1, operatorAccounts: 0 },
    });
    expect(verdict.ready).toBe(false);
    expect(verdict.blockers.map((b) => b.code)).toContain("NO_OPERATOR_ACCOUNT");
    // Rollback stays always-ready even with no operator.
    expect(evaluateFlipReadiness({
      currentMode: "enforce", target: "off", passkeyVerified: false,
      reconciliation: { ...rec, operatorAccounts: 0 },
    }).ready).toBe(true);
  });

  it("passkey readiness warns by name: no operator, then under-enrolled", async () => {
    const none = await operatorPasskeyReadiness();
    expect(none.ready).toBe(false);
    expect(none.warnings.join(" ")).toMatch(/No operator account/);
    await operatorWithPasskeys(["phone"]);
    const one = await operatorPasskeyReadiness();
    expect(one.ready).toBe(false);
    expect(one.warnings.join(" ")).toMatch(/1\/2 passkeys/);
  });
});

describe("backfill dry-run verification (would-refuse honesty)", () => {
  it("dry-run predicts execution and writes nothing; re-run inserts 0", async () => {
    await makeEvent("Legacy One");
    await makeEvent("Legacy Two");
    const { executeGrandfatherBackfill: backfill, reconcileAccessState } =
      await import("@/features/access");
    // Pin one cutoff for all three calls: an implicit "now" cutoff
    // moves between calls, and a later cutoff than the recorded
    // first backfill is refused by design (CUTOFF_AFTER_FIRST_BACKFILL)
    // — the unpinned version of this test was a millisecond race.
    const cutoff = new Date().toISOString();
    const dry = await backfill({ dryRun: true, cutoff });
    expect(dry).toMatchObject({ ok: true, dryRun: true, planned: 2, inserted: 0, wouldRefuse: null });
    const db = await getDb();
    const passes = await db.prepare("SELECT COUNT(*) AS n FROM event_passes").get() as { n: number };
    expect(Number(passes.n)).toBe(0); // dry-run wrote nothing
    const done = await backfill({ cutoff });
    expect(done).toMatchObject({ ok: true, inserted: 2, wouldRefuse: null });
    const again = await backfill({ cutoff });
    expect(again).toMatchObject({ ok: true, inserted: 0 });
    const rec = await reconcileAccessState({});
    expect(rec.preCutoffUncovered).toBe(0);
    expect(rec.backfillAuditRows).toBeGreaterThanOrEqual(1);
  });

  it("dry-run names the refusal execution would hit (enforcing + later cutoff)", async () => {
    await makeEvent("Legacy Night");
    const { executeGrandfatherBackfill: backfill } = await import("@/features/access");
    const cutoff = new Date().toISOString();
    expect((await backfill({ cutoff })).ok).toBe(true);
    const later = new Date(Date.now() + 60_000).toISOString();
    const dryLater = await backfill({ dryRun: true, cutoff: later });
    expect(dryLater.ok).toBe(true);
    if (dryLater.ok) expect(dryLater.wouldRefuse?.code).toBe("CUTOFF_AFTER_FIRST_BACKFILL");
    const dryOverride = await backfill({ dryRun: true, cutoff: later, allowLaterCutoff: true });
    if (dryOverride.ok) expect(dryOverride.wouldRefuse).toBeNull();
    process.env.ACCESS_LOCK_MODE = "enforce";
    const dryEnforcing = await backfill({ dryRun: true, cutoff });
    if (dryEnforcing.ok) expect(dryEnforcing.wouldRefuse?.code).toBe("LOCK_ALREADY_ENFORCING");
    const refused = await backfill({ cutoff });
    expect(refused).toMatchObject({ ok: false, code: "LOCK_ALREADY_ENFORCING" });
  });
});

describe("flag-on final report (design3: one verdict, codes only)", () => {
  async function reportFor(input: {
    lockMode: "off" | "shadow";
    authBetterEnabled: boolean;
    teamWorkspacesEnabled: boolean;
    providers: Record<string, string>;
    attested: boolean;
    recPatch?: Record<string, unknown>;
  }) {
    const {
      buildFlagOnReport, evaluateFlipReadiness, passkeyGateSatisfied,
      reconcileAccessState,
    } = await import("@/features/access");
    const { providerReadiness } = await import("@/features/auth");
    const passkeys = await operatorPasskeyReadiness();
    const reconciliation = {
      ...(await reconcileAccessState({})),
      ...(input.recPatch ?? {}),
    };
    const nextStage = input.lockMode === "off" ? "shadow" : "enforce-publish";
    return buildFlagOnReport({
      lockMode: input.lockMode,
      authBetterEnabled: input.authBetterEnabled,
      teamWorkspacesEnabled: input.teamWorkspacesEnabled,
      providers: providerReadiness(input.providers),
      passkeys,
      passkeyCeremonyAttested: input.attested,
      flip: evaluateFlipReadiness({
        currentMode: input.lockMode,
        target: nextStage,
        passkeyVerified: passkeyGateSatisfied(passkeys, input.attested),
        reconciliation,
      }),
      reconciliation,
    });
  }

  it("today's shape: auth NOT READY named, passkeys 0/2, team manual, shadow ready", async () => {
    const { formatFlagOnReport } = await import("@/features/access");
    const report = await reportFor({
      lockMode: "off", authBetterEnabled: false,
      teamWorkspacesEnabled: false, providers: {}, attested: false,
    });
    expect(report.lock.nextStage).toBe("shadow");
    // Shadow blocks nothing, so it is the one stage that is
    // always flip-ready; enforcing stages are the gated ones.
    expect(report.lock.ready).toBe(true);
    expect(report.auth.ready).toBe(false);
    expect(report.auth.blockers).toContain("NO_PROVIDER_CONFIGURED");
    expect(report.passkeys.ready).toBe(false);
    expect(report.team.automatedGate).toBe(false);
    expect(report.anyFlipReady).toBe(true); // shadow only
    const text = formatFlagOnReport(report);
    expect(text).toMatch(/AUTH_BETTER_ENABLED: off — NOT READY/);
    expect(text).toMatch(/operator passkeys: 0\/2/);
    expect(text).toMatch(/TEAM_WORKSPACES: off — ROLLED BACK/);
  });

  it("ready shape: providers + >=2 passkeys + clean backfill flip green, no secret values", async () => {
    const { formatFlagOnReport } = await import("@/features/access");
    await operatorWithPasskeys(["phone", "laptop"]);
    const secretValue = "scratch-secret-value-that-must-never-print-0123456789";
    const report = await reportFor({
      lockMode: "shadow", authBetterEnabled: false,
      teamWorkspacesEnabled: false, attested: true,
      providers: {
        BETTER_AUTH_SECRET: secretValue,
        BETTER_AUTH_URL: "https://seat-invitation.vercel.app",
        GOOGLE_CLIENT_ID: "scratch-id",
        GOOGLE_CLIENT_SECRET: secretValue,
      },
      recPatch: { preCutoffUncovered: 0, backfillAuditRows: 1, operatorAccounts: 1 },
    });
    expect(report.auth.ready).toBe(true);
    expect(report.lock.nextStage).toBe("enforce-publish");
    expect(report.lock.ready).toBe(true);
    expect(report.anyFlipReady).toBe(true);
    const text = formatFlagOnReport(report);
    expect(text).toMatch(/ACCESS_LOCK_MODE: shadow -> enforce-publish — READY/);
    expect(text).not.toContain(secretValue);
    expect(text).not.toContain("scratch-id");
  });

  it("enforcing target without ceremony attestation stays NOT READY by name", async () => {
    await operatorWithPasskeys(["phone", "laptop"]);
    const report = await reportFor({
      lockMode: "shadow", authBetterEnabled: true,
      teamWorkspacesEnabled: true, providers: {}, attested: false,
      recPatch: { preCutoffUncovered: 0, backfillAuditRows: 1, operatorAccounts: 1 },
    });
    expect(report.lock.ready).toBe(false);
    expect(report.lock.blockers).toContain("OPERATOR_PASSKEY_NOT_VERIFIED");
  });
});
