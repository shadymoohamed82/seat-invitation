/**
 * Hardening round 2 slice B — backup RPO/RTO + flag readiness gaps.
 * Fail-before evidence: assessBackupFreshness, counts validation in
 * readBackup, and the four flags the readiness report never
 * verdicted (account authority = named gap in
 * docs/flag-on-readiness.md; link-lifetime / photo storage / AI
 * phrasing were not in the report at all).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { useTempDb, makeEvent } from "./setup";
import { assessBackupFreshness, dumpDatabase, readBackup, writeBackup } from "@/lib/backup";
import { buildFlagOnReport, formatFlagOnReport } from "@/features/access";

await useTempDb();

const NOW = Date.parse("2026-12-16T12:00:00.000Z");

describe("backup freshness = honest RPO", () => {
  it("fresh within cadence, stale past it, future/invalid refused by code", () => {
    expect(assessBackupFreshness("2026-12-16T06:00:00.000Z", NOW, 168))
      .toMatchObject({ code: "FRESH", stale: false, ageHours: 6 });
    const stale = assessBackupFreshness("2026-12-01T12:00:00.000Z", NOW, 168);
    expect(stale).toMatchObject({ code: "STALE", stale: true, ageHours: 360 });
    expect(assessBackupFreshness("not-a-date", NOW, 168).code).toBe("CREATED_AT_INVALID");
    expect(assessBackupFreshness("2026-12-17T12:00:00.000Z", NOW, 168).code)
      .toBe("CREATED_AT_IN_FUTURE");
    // Small clock skew is not a future backup.
    expect(assessBackupFreshness("2026-12-16T12:02:00.000Z", NOW, 168).code).toBe("FRESH");
  });

  it("readBackup refuses counts that disagree with the tables (checksum alone cannot catch it)", async () => {
    await makeEvent(`Counts ${Date.now()}`);
    const file = await dumpDatabase();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "seat-backup-counts-"));
    const p = path.join(tmp, "backup.json");
    // counts sit OUTSIDE the checksum (checksum covers tables only),
    // so a lying counts block passed readBackup before this slice.
    writeBackup({ ...file, counts: { ...file.counts, guests: 9999 } }, p);
    expect(() => readBackup(p)).toThrow(/counts mismatch/);
    writeBackup({ ...file, createdAt: "garbage" }, p);
    expect(() => readBackup(p)).toThrow(/createdAt/);
    writeBackup(file, p);
    expect(readBackup(p).checksum).toBe(file.checksum);
  });
});

function baseInput(patch: Record<string, unknown> = {}) {
  return {
    lockMode: "off" as const,
    authBetterEnabled: false,
    teamWorkspacesEnabled: false,
    providers: { ready: false, coreReady: false, providers: [], halfConfigured: [], blockers: ["NO_PROVIDER_CONFIGURED"] },
    passkeys: { ready: false, operatorAccounts: 0, enrolledPasskeys: 0, maxPasskeysPerOperator: 0, minimum: 2, warnings: [] },
    passkeyCeremonyAttested: false,
    flip: { ready: true, blockers: [], warnings: [] },
    reconciliation: { preCutoffUncovered: 0, backfillAuditRows: 0, recordedCutoff: null },
    ...patch,
  };
}

describe("flag readiness covers every staged flag", () => {
  it("account authority: default-on activated; explicit rollback + legacy-unowned + team-off named", () => {
    const blocked = buildFlagOnReport(baseInput({
      accountAuthority: { enabled: false, legacyUnownedEvents: 3 },
    }));
    expect(blocked.accountAuthority.ready).toBe(false);
    expect(blocked.accountAuthority.blockers).toContain("ORGANIZER_ACCOUNT_AUTHORITY_ROLLED_BACK");
    expect(blocked.accountAuthority.warnings).toEqual(expect.arrayContaining([
      "TEAM_WORKSPACES_OFF_CONFIRM_NOT_IN_USE", "LEGACY_UNOWNED_EVENTS_PRESENT",
    ]));
    expect(blocked.accountAuthority.legacyUnownedEvents).toBe(3);

    const ready = buildFlagOnReport(baseInput({
      teamWorkspacesEnabled: true,
      accountAuthority: { enabled: true, legacyUnownedEvents: 0 },
    }));
    expect(ready.accountAuthority.ready).toBe(true);
    expect(ready.accountAuthority.warnings).toEqual([]);

    const unknown = buildFlagOnReport(baseInput({
      authBetterEnabled: true,
      accountAuthority: { enabled: false, legacyUnownedEvents: null },
    }));
    expect(unknown.accountAuthority.warnings).toContain("LEGACY_UNOWNED_COUNT_UNKNOWN");
  });

  it("link lifetime: off->shadow ready, shadow->enforce needs reviewed shadow logs", () => {
    expect(buildFlagOnReport(baseInput({ linkLifetimeMode: "off" })).linkLifetime)
      .toMatchObject({ current: "off", nextStage: "shadow", ready: true });
    const unreviewed = buildFlagOnReport(baseInput({ linkLifetimeMode: "shadow" }));
    expect(unreviewed.linkLifetime.ready).toBe(false);
    expect(unreviewed.linkLifetime.blockers).toContain("SHADOW_LOGS_NOT_REVIEWED");
    expect(buildFlagOnReport(baseInput({
      linkLifetimeMode: "shadow", linkLifetimeShadowReviewed: true,
    })).linkLifetime.ready).toBe(true);
    expect(buildFlagOnReport(baseInput({ linkLifetimeMode: "enforce" })).linkLifetime)
      .toMatchObject({ nextStage: null, ready: false });
  });

  it("photo storage + AI phrasing: half-configured is named, never silently ready", () => {
    const half = buildFlagOnReport(baseInput({
      photoStorage: { flagOn: true, configPresent: false, configValid: false },
      aiPhrasing: { enabled: true, providerKeyPresent: false },
    }));
    expect(half.photoStorage.blockers).toContain("PHOTO_STORAGE_HALF_CONFIGURED");
    expect(half.photoStorage.ready).toBe(false);
    expect(half.aiPhrasing.blockers).toContain("GEMINI_API_KEY_MISSING");
    expect(half.aiPhrasing.ready).toBe(false);

    const ok = buildFlagOnReport(baseInput({
      photoStorage: { flagOn: false, configPresent: true, configValid: true },
      aiPhrasing: { enabled: false, providerKeyPresent: true },
    }));
    // Photo flip still carries named pre-flip gaps (quota/backup/
    // erasure semantics in src/lib/object-storage.ts) — manual gate.
    expect(ok.photoStorage.ready).toBe(false);
    expect(ok.photoStorage.blockers).toContain("PHOTO_STORAGE_MANUAL_PREFLIP_REVIEW");
    expect(ok.aiPhrasing.ready).toBe(true);
  });

  it("formatted report names all seven flags, codes/counts only", () => {
    const text = formatFlagOnReport(buildFlagOnReport(baseInput({
      accountAuthority: { enabled: false, legacyUnownedEvents: 2 },
      linkLifetimeMode: "off",
      photoStorage: { flagOn: false, configPresent: false, configValid: false },
      aiPhrasing: { enabled: false, providerKeyPresent: false },
    })));
    for (const name of ["ACCESS_LOCK_MODE", "AUTH_BETTER_ENABLED", "TEAM_WORKSPACES",
      "ORGANIZER_ACCOUNT_AUTHORITY", "LINK_LIFETIME_MODE", "PHOTO_OBJECT_STORAGE",
      "AI_ORG_QUERY_PHRASING"]) {
      expect(text).toContain(name);
    }
    expect(text).toMatch(/legacyUnowned=2/);
  });

  it("omitted new inputs default to off/unknown, existing callers unchanged", () => {
    const report = buildFlagOnReport(baseInput());
    expect(report.accountAuthority.enabled).toBe(false);
    expect(report.linkLifetime.current).toBe("off");
    expect(report.photoStorage.flagOn).toBe(false);
    expect(report.aiPhrasing.enabled).toBe(false);
  });
});
