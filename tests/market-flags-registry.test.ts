/**
 * Market flags round — canonical staged-flag registry + the
 * half-on / set-but-ignored verdicts the readiness report missed.
 * Fail-before: AGENT_TOOLS / AGENT_AUTOMATION / AGENT_MODEL / MCP
 * were absent from the "every staged flag" report, a typo'd flag
 * value read silently as off, and contradictory half-on states
 * (auth on without providers, account authority on without auth,
 * agent tools on without activation) reported clean.
 */
import { describe, expect, it } from "vitest";
import {
  STAGED_FLAGS, auditFlagEnv, flagState,
} from "@/lib/shared/flag-registry";
import { buildFlagOnReport, formatFlagOnReport } from "@/features/access";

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

describe("canonical flag registry", () => {
  it("names every staged flag exactly once, each with a rollback", () => {
    const names = STAGED_FLAGS.map((f) => f.env);
    expect(new Set(names).size).toBe(names.length);
    for (const env of [
      "ACCESS_LOCK_MODE", "AUTH_BETTER_ENABLED", "TEAM_WORKSPACES",
      "ORGANIZER_ACCOUNT_AUTHORITY", "LINK_LIFETIME_MODE",
      "PHOTO_OBJECT_STORAGE", "AI_ORG_QUERY_PHRASING",
      "AGENT_TOOLS", "AGENT_AUTOMATION", "AGENT_MODEL",
    ]) expect(names).toContain(env);
    for (const f of STAGED_FLAGS) {
      expect(f.rollback.length).toBeGreaterThan(0);
      expect(f.engaging.length).toBeGreaterThan(0);
    }
  });

  it("set-but-ignored values are named, never silently off", () => {
    // The classic trap: every other flag engages on "on", photo
    // storage engages on "1" — "on" there must not read as off.
    expect(flagState("PHOTO_OBJECT_STORAGE", { PHOTO_OBJECT_STORAGE: "on" }))
      .toBe("ignored");
    expect(flagState("PHOTO_OBJECT_STORAGE", { PHOTO_OBJECT_STORAGE: "1" }))
      .toBe("engaged");
    expect(flagState("ACCESS_LOCK_MODE", { ACCESS_LOCK_MODE: "enforce_publish" }))
      .toBe("ignored");
    expect(flagState("AGENT_TOOLS", { AGENT_TOOLS: "ON" })).toBe("ignored");
    // Activation round: default-on flags read engaged when unset.
    expect(flagState("AGENT_TOOLS", {})).toBe("engaged");
    expect(flagState("LINK_LIFETIME_MODE", {})).toBe("engaged");
    expect(flagState("AI_ORG_QUERY_PHRASING", {})).toBe("engaged");
    expect(flagState("ACCESS_LOCK_MODE", {})).toBe("off");
    expect(flagState("PHOTO_OBJECT_STORAGE", {})).toBe("off");
    expect(flagState("AGENT_TOOLS", { AGENT_TOOLS: "off" })).toBe("off");
    // Default-on account/team engage on any non-rollback value
    // (typo fails toward the activated core); other default-on
    // typos are still named ignored, never silently off.
    const audit = auditFlagEnv({ TEAM_WORKSPACES: "yes", AGENT_MODEL: "on" });
    expect(audit.engaged).toContain("TEAM_WORKSPACES");
    expect(audit.engaged).toContain("AGENT_MODEL");
    expect(audit.engaged).toContain("AGENT_TOOLS"); // default-on
    expect(audit.ignored).toEqual([]);
    expect(auditFlagEnv({ AGENT_TOOLS: "yes" }).ignored).toEqual(["AGENT_TOOLS"]);
    expect(flagState("TEAM_WORKSPACES", {})).toBe("engaged");
    expect(flagState("ORGANIZER_ACCOUNT_AUTHORITY", {})).toBe("engaged");
    expect(flagState("TEAM_WORKSPACES", { TEAM_WORKSPACES: "off" })).toBe("off");
  });
});

describe("report verdicts agent + MCP flags and half-on states", () => {
  it("agent tools on without activation is a named blocker", () => {
    const r = buildFlagOnReport(baseInput({
      agent: { toolsEnabled: true, automationEnabled: false, modelEnabled: false, activationReady: false, modelKeyPresent: false },
    }));
    expect(r.agent.blockers).toContain("AGENT_TOOLS_ON_ACTIVATION_INCOMPLETE");
    expect(formatFlagOnReport(r)).toMatch(/AGENT_TOOLS: on — ON BUT NOT ACTIVATED/);
  });

  it("automation/model on without agent tools are contradictions", () => {
    const r = buildFlagOnReport(baseInput({
      agent: { toolsEnabled: false, automationEnabled: true, modelEnabled: true, activationReady: false, modelKeyPresent: false },
    }));
    expect(r.agent.blockers).toContain("AGENT_AUTOMATION_ON_WITHOUT_AGENT_TOOLS");
    expect(r.agent.blockers).toContain("AGENT_MODEL_ON_WITHOUT_AGENT_TOOLS");
    expect(r.agent.blockers).toContain("AGENT_MODEL_ON_WITHOUT_PROVIDER_KEY");
  });

  it("all agent flags off + MCP unexposed is the clean market default", () => {
    const r = buildFlagOnReport(baseInput());
    expect(r.agent).toMatchObject({ toolsEnabled: false, automationEnabled: false, modelEnabled: false, blockers: [] });
    expect(r.mcp.exposed).toBe(false);
    const text = formatFlagOnReport(r);
    expect(text).toMatch(/AGENT_TOOLS: off/);
    expect(text).toMatch(/AGENT_AUTOMATION: off/);
    expect(text).toMatch(/MCP: not exposed/);
  });

  it("auth on without providers is named; authority on without Better Auth is the shipped shape", () => {
    const r = buildFlagOnReport(baseInput({
      authBetterEnabled: true,
      accountAuthority: { enabled: true, legacyUnownedEvents: 0 },
    }));
    expect(r.auth.blockers).toContain("AUTH_BETTER_ON_PROVIDERS_NOT_READY");
    expect(r.auth.ready).toBe(false);
    // Authority on (default) + legacy sessions: no blocker, ready.
    expect(r.accountAuthority.blockers).toEqual([]);
    expect(r.accountAuthority.ready).toBe(true);
    const shipped = buildFlagOnReport(baseInput({
      accountAuthority: { enabled: true, legacyUnownedEvents: 0 },
      teamWorkspacesEnabled: true,
    }));
    expect(shipped.accountAuthority.blockers).toEqual([]);
    expect(shipped.accountAuthority.warnings).toEqual([]);
    // Explicit rollback is the named abnormal state.
    const rolled = buildFlagOnReport(baseInput({
      accountAuthority: { enabled: false, legacyUnownedEvents: 0 },
    }));
    expect(rolled.accountAuthority.blockers)
      .toContain("ORGANIZER_ACCOUNT_AUTHORITY_ROLLED_BACK");
    expect(rolled.accountAuthority.ready).toBe(false);
  });

  it("ignored flag values surface as warnings in the report", () => {
    const r = buildFlagOnReport(baseInput({
      ignoredFlagValues: ["PHOTO_OBJECT_STORAGE"],
    }));
    expect(r.ignoredFlagValues).toEqual(["PHOTO_OBJECT_STORAGE"]);
    expect(formatFlagOnReport(r))
      .toMatch(/warning SET_BUT_IGNORED PHOTO_OBJECT_STORAGE/);
  });
});
