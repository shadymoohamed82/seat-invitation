/**
 * Access feature — flag-on final report (design3 slice 3).
 *
 * One read-only verdict over the three staged flags, so the
 * coordinator never assembles readiness from three tools and a
 * memory: lock next-stage (backfill reconciliation + operator
 * passkeys + ceremony attestation), Better Auth providers
 * (codes only, never values), and team workspaces (honestly a
 * manual gate — no automated check pretends otherwise).
 *
 * Pure assembly over verdicts other modules already own
 * (evaluateFlipReadiness, providerReadiness shape,
 * operatorPasskeyReadiness). Nothing here flips a flag, writes
 * a row, or sees a secret value: provider input is the
 * structural readiness verdict, so no env value can reach the
 * formatted report. See docs/flag-on-final-checklist.md.
 */
import { ACCESS_LOCK_STAGES, type AccessLockMode } from "@/lib/shared/access-mode";

/** Structural copies of sibling verdicts (feature-boundary rule:
 *  leaves import shared only, composition happens in the caller —
 *  scripts/flag-on-readiness.ts). Counts/codes only. */
export interface PasskeyReadinessShape {
  ready: boolean;
  operatorAccounts: number;
  enrolledPasskeys: number;
  maxPasskeysPerOperator: number;
  minimum: number;
  warnings: string[];
}

export interface FlipVerdictShape {
  ready: boolean;
  blockers: { code: string }[];
  warnings: { code: string }[];
}

export interface BackfillShape {
  preCutoffUncovered: number;
  backfillAuditRows: number;
  recordedCutoff: string | null;
}

/** Both halves, always: DB-counted enrolment AND the ceremony
 *  attestation. Either alone refuses an enforcing stage. */
export function passkeyGateSatisfied(
  passkeys: PasskeyReadinessShape,
  ceremonyAttested: boolean,
): boolean {
  return passkeys.ready && ceremonyAttested;
}

/** Structural copy of the auth feature's ProviderReadiness —
 *  codes and provider names only, by construction. */
export interface ProviderReadinessShape {
  ready: boolean;
  coreReady: boolean;
  providers: string[];
  halfConfigured: string[];
  blockers: string[];
}

export interface FlagOnReportInput {
  lockMode: AccessLockMode;
  authBetterEnabled: boolean;
  teamWorkspacesEnabled: boolean;
  providers: ProviderReadinessShape;
  passkeys: PasskeyReadinessShape;
  /** Coordinator attestation that a real passkey step-up
   *  ceremony verified end-to-end. Enrolment count alone is
   *  never enough for an enforcing stage. */
  passkeyCeremonyAttested: boolean;
  /** evaluateFlipReadiness verdict for the next stage, or null
   *  when already at the final stage. Caller computes it with
   *  passkeyVerified = passkeyGateSatisfied(...). */
  flip: FlipVerdictShape | null;
  reconciliation: BackfillShape;
}

export interface FlagOnReport {
  lock: {
    current: AccessLockMode;
    nextStage: AccessLockMode | null;
    ready: boolean;
    blockers: string[];
    warnings: string[];
  };
  auth: {
    enabled: boolean;
    ready: boolean;
    providers: string[];
    blockers: string[];
  };
  team: { enabled: boolean; automatedGate: false };
  passkeys: PasskeyReadinessShape & { ceremonyAttested: boolean };
  backfill: {
    preCutoffUncovered: number;
    backfillAuditRows: number;
    recordedCutoff: string | null;
  };
  /** True when at least one automated gate (lock next stage
   *  or auth flip) is green. Team never counts: manual. */
  anyFlipReady: boolean;
}

export function buildFlagOnReport(input: FlagOnReportInput): FlagOnReport {
  const stageIndex = ACCESS_LOCK_STAGES.indexOf(input.lockMode);
  const nextStage = ACCESS_LOCK_STAGES[stageIndex + 1] ?? null;
  const flip = nextStage ? input.flip : null;
  const lockReady = flip?.ready ?? false;
  const authReady = input.authBetterEnabled || input.providers.ready;
  return {
    lock: {
      current: input.lockMode,
      nextStage,
      ready: lockReady,
      blockers: flip?.blockers.map((b) => b.code) ?? [],
      warnings: flip?.warnings.map((w) => w.code) ?? [],
    },
    auth: {
      enabled: input.authBetterEnabled,
      ready: authReady,
      providers: input.providers.providers,
      blockers: input.authBetterEnabled ? [] : [...input.providers.blockers],
    },
    team: { enabled: input.teamWorkspacesEnabled, automatedGate: false },
    passkeys: { ...input.passkeys, ceremonyAttested: input.passkeyCeremonyAttested },
    backfill: {
      preCutoffUncovered: input.reconciliation.preCutoffUncovered,
      backfillAuditRows: input.reconciliation.backfillAuditRows,
      recordedCutoff: input.reconciliation.recordedCutoff,
    },
    anyFlipReady: lockReady || (!input.authBetterEnabled && input.providers.ready),
  };
}

/** Counts/codes only — safe to paste into a round report. */
export function formatFlagOnReport(report: FlagOnReport): string {
  const lockLine = report.lock.nextStage
    ? `ACCESS_LOCK_MODE: ${report.lock.current} -> ${report.lock.nextStage} — ` +
      (report.lock.ready ? "READY" : "NOT READY")
    : `ACCESS_LOCK_MODE: ${report.lock.current} — final stage, no next flip`;
  const lines = [
    "Flag-on readiness report (read-only; flips nothing)",
    lockLine,
    ...report.lock.blockers.map((code) => `  blocker ${code}`),
    ...report.lock.warnings.map((code) => `  warning ${code}`),
    `  backfill: preCutoffUncovered=${report.backfill.preCutoffUncovered} ` +
      `auditRows=${report.backfill.backfillAuditRows} ` +
      `recordedCutoff=${report.backfill.recordedCutoff ?? "none"}`,
    `  operator passkeys: ${report.passkeys.maxPasskeysPerOperator}/` +
      `${report.passkeys.minimum} on the best operator account ` +
      `(${report.passkeys.operatorAccounts} operator account(s), ` +
      `${report.passkeys.enrolledPasskeys} enrolled, ceremony ` +
      `${report.passkeys.ceremonyAttested ? "attested" : "NOT attested"})`,
    ...report.passkeys.warnings.map((w) => `  warning ${w}`),
    `AUTH_BETTER_ENABLED: ${report.auth.enabled ? "on" : "off"} — ` +
      (report.auth.enabled
        ? "already on"
        : report.auth.ready
          ? `READY (providers: ${report.auth.providers.join(", ")})`
          : "NOT READY"),
    ...report.auth.blockers.map((code) => `  blocker ${code}`),
    `TEAM_WORKSPACES: ${report.team.enabled ? "on" : "off"} — manual gate ` +
      "(docs/flag-on-readiness.md team flip; no automated verdict)",
    report.anyFlipReady
      ? "Verdict: at least one automated flip gate is READY."
      : "Verdict: no automated flip gate is ready yet — blockers above are the work list.",
  ];
  return lines.join("\n");
}
