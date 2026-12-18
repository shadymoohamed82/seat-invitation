/**
 * Activation round slice B (2026-12-17): core flags whose
 * operating requirements are complete in code default ON;
 * flags with named external/incomplete blockers stay OFF.
 * Explicit off is always the rollback. Decisions + evidence:
 * docs/flag-on-readiness.md.
 */
import { describe, expect, it } from "vitest";
import { accessLockMode } from "@/lib/shared/access-mode";
import { authBetterEnabled } from "@/lib/shared/auth-better-mode";
import { linkLifetimeMode } from "@/lib/shared/link-lifetime-mode";
import { aiOrgQueryPhrasingEnabled } from "@/lib/shared/ai-phrasing-mode";
import { flagState } from "@/lib/shared/flag-registry";
import { agentActivation, agentToolsEnabled } from "@/lib/agent-registry";
import { agentAutomationEnabled } from "@/lib/automation/agent-events-catalog";
import { objectStorageConfig } from "@/lib/object-storage";

const R2 = {
  R2_ENDPOINT: "https://acct.r2.cloudflarestorage.com",
  R2_BUCKET: "seat-photos",
  R2_ACCESS_KEY_ID: "key-id",
  R2_SECRET_ACCESS_KEY: "secret-value",
};

describe("activation defaults", () => {
  it("default ON: link lifetime enforce, AI phrasing, agent core", () => {
    expect(linkLifetimeMode({})).toBe("enforce");
    expect(linkLifetimeMode({ LINK_LIFETIME_MODE: "off" })).toBe("off");
    expect(aiOrgQueryPhrasingEnabled({})).toBe(true);
    expect(aiOrgQueryPhrasingEnabled({ AI_ORG_QUERY_PHRASING: "off" })).toBe(false);
    expect(agentToolsEnabled({})).toBe(true);
    expect(agentToolsEnabled({ AGENT_TOOLS: "off" })).toBe(false);
  });

  it("photo storage engages on complete config, explicit off holds", () => {
    expect(objectStorageConfig({})).toBeNull();
    expect(objectStorageConfig(R2)).not.toBeNull();
    expect(objectStorageConfig({ PHOTO_OBJECT_STORAGE: "off", ...R2 })).toBeNull();
    expect(flagState("PHOTO_OBJECT_STORAGE", R2)).toBe("engaged");
    expect(flagState("PHOTO_OBJECT_STORAGE", {})).toBe("off");
  });

  it("stay OFF: access lock (pricing), better auth (providers), model (ack+key, unwired); automation activated S5", () => {
    expect(accessLockMode({})).toBe("off");
    expect(authBetterEnabled({})).toBe(false);
    // S5: worker + port + organizer surface complete, emit is
    // rule-gated, so automation joins the default-on core.
    expect(agentAutomationEnabled({})).toBe(true);
    expect(agentAutomationEnabled({ AGENT_AUTOMATION: "off" })).toBe(false);
    expect(flagState("AGENT_MODEL", {})).toBe("off");
    // Model path still gated: ack + key required, budget sane.
    expect(agentActivation({ AGENT_MODEL: "on" }).ready).toBe(false);
    expect(agentActivation({
      AGENT_MODEL: "on",
      AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed",
      GEMINI_API_KEY: "k",
    }).ready).toBe(true);
    expect(agentActivation({ AGENT_DAILY_BUDGET_USD: "99" }).ready).toBe(false);
  });
});
