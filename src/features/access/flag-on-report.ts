/**
 * Access feature — flag-on final report (design3 slice 3).
 *
 * One read-only verdict over EVERY staged flag, so the
 * coordinator never assembles readiness from three tools and a
 * memory: lock next-stage (backfill reconciliation + operator
 * passkeys + ceremony attestation), Better Auth providers
 * (codes only, never values), and team workspaces (honestly a
 * manual gate — no automated check pretends otherwise).
 *
 * Pure assembly over verdicts other modules already own
 * (evaluateFlipReadiness, providerReadiness shape,
 * operatorPasskeyReadiness). Hardening round 2 slice B closed the
 * coverage gaps: ORGANIZER_ACCOUNT_AUTHORITY was the named manual
 * gap in docs/flag-on-readiness.md, and LINK_LIFETIME_MODE /
 * PHOTO_OBJECT_STORAGE / AI_ORG_QUERY_PHRASING were staged flags
 * the report never verdicted at all — a checker that omits flags
 * reads as "all covered" while covering half the surface.
 * Market flags round closed the next coverage hole the same way:
 * AGENT_TOOLS / AGENT_AUTOMATION / AGENT_MODEL / MCP exposure and
 * set-but-ignored flag values (canonical list:
 * src/lib/shared/flag-registry.ts), plus half-on contradictions
 * that reported clean (auth on without providers, account
 * authority on without auth, agent tools on without activation).
 * Nothing here flips a flag, writes
 * a row, or sees a secret value: provider input is the
 * structural readiness verdict, so no env value can reach the
 * formatted report. See docs/flag-on-final-checklist.md.
 */
import { ACCESS_LOCK_STAGES, type AccessLockMode } from "@/lib/shared/access-mode";
import type { LinkLifetimeMode } from "@/lib/shared/link-lifetime-mode";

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
  /** Domain-mismatch warning codes (auth-decision slice).
   *  Optional so older structural callers stay valid. */
  warnings?: string[];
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
  /** Account-authority flip state. legacyUnownedEvents is a DB
   *  count (events with no owner account, demo excluded) or null
   *  when the caller could not count — unknown is named, never
   *  read as zero. Optional: omitted = off + unknown. */
  accountAuthority?: { enabled: boolean; legacyUnownedEvents: number | null };
  linkLifetimeMode?: LinkLifetimeMode;
  /** Coordinator attestation that shadow would-block logs were
   *  read and healthy nights did not would-block. Required
   *  before link-lifetime enforce, mirroring --passkey-verified. */
  linkLifetimeShadowReviewed?: boolean;
  /** Presence/validity booleans only — never env values.
   *  configPresent = all four R2 names non-empty;
   *  configValid = endpoint/bucket pass the adapter's guards. */
  photoStorage?: { flagOn: boolean; configPresent: boolean; configValid: boolean };
  aiPhrasing?: { enabled: boolean; providerKeyPresent: boolean };
  /** Agent flags (booleans only). activationReady is
   *  agentActivation().ready — AGENT_TOOLS alone never suffices.
   *  Omitted = all off, activation not ready, no key. */
  agent?: {
    toolsEnabled: boolean; automationEnabled: boolean;
    modelEnabled: boolean; activationReady: boolean;
    modelKeyPresent: boolean;
  };
  /** Env names set to a value that engages nothing (typo class),
   *  from auditFlagEnv — names only, never values. */
  ignoredFlagValues?: string[];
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
    warnings: string[];
  };
  team: { enabled: boolean; automatedGate: false };
  accountAuthority: {
    enabled: boolean; ready: boolean;
    legacyUnownedEvents: number | null;
    blockers: string[]; warnings: string[];
  };
  linkLifetime: {
    current: LinkLifetimeMode; nextStage: LinkLifetimeMode | null;
    ready: boolean; blockers: string[];
  };
  photoStorage: { flagOn: boolean; ready: boolean; blockers: string[] };
  aiPhrasing: { enabled: boolean; ready: boolean; blockers: string[] };
  agent: {
    toolsEnabled: boolean; automationEnabled: boolean;
    modelEnabled: boolean; blockers: string[];
  };
  /** MCP exposure is a code constant, never an env flip. */
  mcp: { exposed: false };
  ignoredFlagValues: string[];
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
  // On-but-unwired is a contradiction, not "already on": the same
  // half-on shape aiPhrasing/photoStorage already named.
  const authReady = input.providers.ready;
  const authBlockers = input.authBetterEnabled && !input.providers.ready
    ? ["AUTH_BETTER_ON_PROVIDERS_NOT_READY", ...input.providers.blockers]
    : input.authBetterEnabled ? [] : [...input.providers.blockers];
  const aa = input.accountAuthority ?? { enabled: false, legacyUnownedEvents: null };
  // Activate slice A (2026-12-17): account authority + team are
  // default-on core, not a pending flip. Legacy email/password
  // sessions ARE account authority — Better Auth providers are an
  // optional sign-in upgrade, never a prerequisite, so authority
  // on without them is the normal shipped shape, not a blocker.
  // The named abnormal state is an explicit rollback (off/0/false
  // in env): report it loudly so nobody mistakes it for default.
  const aaBlockers = aa.enabled
    ? []
    : ["ORGANIZER_ACCOUNT_AUTHORITY_ROLLED_BACK"];
  const aaWarnings: string[] = [];
  if (!input.teamWorkspacesEnabled) {
    aaWarnings.push("TEAM_WORKSPACES_OFF_CONFIRM_NOT_IN_USE");
  }
  if (aa.legacyUnownedEvents === null) aaWarnings.push("LEGACY_UNOWNED_COUNT_UNKNOWN");
  else if (aa.legacyUnownedEvents > 0) aaWarnings.push("LEGACY_UNOWNED_EVENTS_PRESENT");
  const llMode = input.linkLifetimeMode ?? "off";
  const llNext: LinkLifetimeMode | null =
    llMode === "off" ? "shadow" : llMode === "shadow" ? "enforce" : null;
  // off->shadow blocks nothing (always ready, like the lock);
  // shadow->enforce closes live links, so it needs the reviewed-
  // logs attestation — stage-skipping is not offered at all.
  const llBlockers =
    llMode === "shadow" && !input.linkLifetimeShadowReviewed
      ? ["SHADOW_LOGS_NOT_REVIEWED"] : [];
  const llReady = llNext !== null && llBlockers.length === 0;
  const photo = input.photoStorage ?? { flagOn: false, configPresent: false, configValid: false };
  // Half-configured is the dangerous shape: flag on + incomplete
  // config silently falls back to data URLs while the operator
  // believes photos moved. Even fully configured, the flip keeps
  // quota/backup/erasure object semantics are implemented
  // (photo-object-lifecycle), but no live bucket round-trip is
  // proven, so readiness
  // stays a manual review, never an automated green.
  const photoBlockers = photo.flagOn && photo.configValid
    ? [] // already engaged (config-present default): no flip owed
    : (photo.flagOn || photo.configPresent) && !photo.configValid
      ? ["PHOTO_STORAGE_HALF_CONFIGURED"]
      : ["PHOTO_STORAGE_MANUAL_PREFLIP_REVIEW"];
  const agent = input.agent ?? {
    toolsEnabled: false, automationEnabled: false, modelEnabled: false,
    activationReady: false, modelKeyPresent: false,
  };
  const agentBlockers: string[] = [];
  if (agent.toolsEnabled && !agent.activationReady) {
    agentBlockers.push("AGENT_TOOLS_ON_ACTIVATION_INCOMPLETE");
  }
  if (agent.automationEnabled && !agent.toolsEnabled) {
    agentBlockers.push("AGENT_AUTOMATION_ON_WITHOUT_AGENT_TOOLS");
  }
  if (agent.modelEnabled && !agent.toolsEnabled) {
    agentBlockers.push("AGENT_MODEL_ON_WITHOUT_AGENT_TOOLS");
  }
  if (agent.modelEnabled && !agent.modelKeyPresent) {
    agentBlockers.push("AGENT_MODEL_ON_WITHOUT_PROVIDER_KEY");
  }
  const ai = input.aiPhrasing ?? { enabled: false, providerKeyPresent: false };
  const aiBlockers = ai.providerKeyPresent ? [] : ["GEMINI_API_KEY_MISSING"];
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
      blockers: authBlockers,
      warnings: [...(input.providers.warnings ?? [])],
    },
    team: { enabled: input.teamWorkspacesEnabled, automatedGate: false },
    accountAuthority: {
      enabled: aa.enabled,
      // Activated = ready; rolled back = not the shipped product.
      ready: aa.enabled,
      legacyUnownedEvents: aa.legacyUnownedEvents,
      blockers: aaBlockers,
      warnings: aaWarnings,
    },
    linkLifetime: { current: llMode, nextStage: llNext, ready: llReady, blockers: llBlockers },
    photoStorage: { flagOn: photo.flagOn, ready: false, blockers: photoBlockers },
    aiPhrasing: {
      enabled: ai.enabled,
      ready: !ai.enabled && aiBlockers.length === 0,
      blockers: ai.enabled && aiBlockers.length === 0 ? [] : aiBlockers,
    },
    agent: {
      toolsEnabled: agent.toolsEnabled,
      automationEnabled: agent.automationEnabled,
      modelEnabled: agent.modelEnabled,
      blockers: agentBlockers,
    },
    mcp: { exposed: false },
    ignoredFlagValues: [...(input.ignoredFlagValues ?? [])],
    passkeys: { ...input.passkeys, ceremonyAttested: input.passkeyCeremonyAttested },
    backfill: {
      preCutoffUncovered: input.reconciliation.preCutoffUncovered,
      backfillAuditRows: input.reconciliation.backfillAuditRows,
      recordedCutoff: input.reconciliation.recordedCutoff,
    },
    anyFlipReady:
      lockReady ||
      (!input.authBetterEnabled && input.providers.ready) ||
      llReady ||
      (!ai.enabled && aiBlockers.length === 0),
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
        ? report.auth.blockers.length ? "ON BUT NOT WIRED" : "already on"
        : report.auth.ready
          ? `READY (providers: ${report.auth.providers.join(", ")})`
          : "NOT READY"),
    ...report.auth.blockers.map((code) => `  blocker ${code}`),
    ...report.auth.warnings.map((code) => `  warning ${code}`),
    `TEAM_WORKSPACES: ${report.team.enabled ? "on" : "off"} — ` +
      (report.team.enabled
        ? "default-on activated core (explicit off/0/false rolls back)"
        : "ROLLED BACK by explicit env (team routes 404; confirm not in use)"),
    `ORGANIZER_ACCOUNT_AUTHORITY: ${report.accountAuthority.enabled ? "on" : "off"} — ` +
      (report.accountAuthority.enabled
        ? "default-on activated core (explicit off/0/false rolls back)"
        : "ROLLED BACK by explicit env (legacy secret product)") +
      ` (legacyUnowned=${report.accountAuthority.legacyUnownedEvents ?? "unknown"})`,
    ...report.accountAuthority.blockers.map((code) => `  blocker ${code}`),
    ...report.accountAuthority.warnings.map((code) => `  warning ${code}`),
    report.linkLifetime.nextStage
      ? `LINK_LIFETIME_MODE: ${report.linkLifetime.current} -> ${report.linkLifetime.nextStage} — ` +
        (report.linkLifetime.ready ? "READY" : "NOT READY")
      : `LINK_LIFETIME_MODE: ${report.linkLifetime.current} — final stage, no next flip`,
    ...report.linkLifetime.blockers.map((code) => `  blocker ${code}`),
    `PHOTO_OBJECT_STORAGE: ${report.photoStorage.flagOn ? "on" : "off"} — manual pre-flip review ` +
      "(live bucket round-trip unproven; no automated verdict)",
    ...report.photoStorage.blockers.map((code) => `  blocker ${code}`),
    `AI_ORG_QUERY_PHRASING: ${report.aiPhrasing.enabled ? "on" : "off"} — ` +
      (report.aiPhrasing.enabled
        ? report.aiPhrasing.blockers.length ? "ON BUT NOT WIRED" : "already on"
        : report.aiPhrasing.ready ? "READY" : "NOT READY"),
    ...report.aiPhrasing.blockers.map((code) => `  blocker ${code}`),
    `AGENT_TOOLS: ${report.agent.toolsEnabled ? "on" : "off"} — ` +
      (report.agent.toolsEnabled
        ? report.agent.blockers.includes("AGENT_TOOLS_ON_ACTIVATION_INCOMPLETE")
          ? "ON BUT NOT ACTIVATED (ack/budget/model gate incomplete)"
          : "on and activated"
        : "explicit rollback or ignored value (deterministic core is on by default; docs/flag-on-readiness.md)"),
    `AGENT_AUTOMATION: ${report.agent.automationEnabled ? "on" : "off"} — manual gate ` +
      "(needs AGENT_TOOLS for propose_tool runs; sweep runs on the organizer surface)",
    `AGENT_MODEL: ${report.agent.modelEnabled ? "on" : "off"} — ` +
      "(manual gate: no wired model call — deterministic planner only, on alone executes nothing)",
    ...report.agent.blockers.map((code) => `  blocker ${code}`),
    "MCP: not exposed — code constant, no env flip exists (tools/call refused)",
    ...report.ignoredFlagValues.map(
      (name) => `  warning SET_BUT_IGNORED ${name} (set to a value that engages nothing)`,
    ),
    report.anyFlipReady
      ? "Verdict: at least one automated flip gate is READY."
      : "Verdict: no automated flip gate is ready yet — blockers above are the work list.",
  ];
  return lines.join("\n");
}
