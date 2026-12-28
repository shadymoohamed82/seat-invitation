/**
 * Recovery Phase 5 lane D — MCP/flags/agent-API exposure review.
 * Fail-first pins for proven gaps found at base 64ae41ef7c06:
 *  - manifest argument validator let prototype keys (toString,
 *    constructor, __proto__) pass as "known" arguments;
 *  - credential-parameter gate missed guest_token / host_secret /
 *    entry_code / door_pin spellings and {guestToken} path segments;
 *  - proposal validator threw (instead of refusing) on "__proto__";
 *  - a blank env value silently disabled default-on deterministic
 *    flags while the registry audit called it "off", not ignored;
 *  - two agent route methods answered 405 while AGENT_TOOLS was off,
 *    leaking route existence against the 404-like-absent contract;
 *  - flag-on report wording implied a wired model call and a
 *    missing automation worker route; neither is true.
 * MCP exposure stays OFF and model execution stays OFF throughout:
 * nothing here flips a flag or wires a transport.
 */
import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildMcpManifest,
  validateMcpProposalArguments,
  validateToolArguments,
} from "@/lib/mcp/index";
import type { JsonObject, McpRegistryEntry } from "@/lib/mcp/index";
import { auditFlagEnv, flagState } from "@/lib/shared/flag-registry";
import { buildFlagOnReport, formatFlagOnReport } from "@/features/access";

const spec = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "docs/openapi.json"), "utf8"),
) as JsonObject;
const manifest = buildMcpManifest(spec);

function probeSpec(paramName: string, pathKey = "/api/probe"): JsonObject {
  return {
    openapi: "3.1.0",
    info: { title: "probe", version: "0" },
    paths: {
      [pathKey]: {
        get: {
          operationId: "probeOp",
          security: [{}],
          parameters: [
            { name: paramName, in: "query", schema: { type: "string" } },
          ],
        },
      },
    },
  } as JsonObject;
}
function probeEntry(parameters: string[]): McpRegistryEntry {
  return {
    operationId: "probeOp",
    toolName: "probe_tool",
    description: "Probe.",
    auth: "public",
    dataClass: "public",
    parameters,
    rationale: "Test probe.",
  };
}

describe("MCP argument validation refuses prototype keys", () => {
  const tool = manifest.tools.find((t) => t.name === "get_public_event")!;
  for (const key of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
    it(`unknown argument "${key}" is refused, not inherited-known`, () => {
      const args = JSON.parse(`{"id":"evt-1","${key}":"x"}`) as JsonObject;
      expect(validateToolArguments(tool, args).ok).toBe(false);
    });
  }
  it("the declared argument still validates", () => {
    expect(validateToolArguments(tool, { id: "evt-1" }).ok).toBe(true);
  });
});

describe("MCP credential-parameter gate covers this product's spellings", () => {
  for (const name of [
    "guest_token", "guestToken", "host_secret", "hostSecret",
    "entry_code", "entryCode", "door_pin", "doorPin", "door_credential",
  ]) {
    it(`operation parameter "${name}" rejects the manifest build`, () => {
      expect(() => buildMcpManifest(probeSpec(name), [probeEntry([])]))
        .toThrow(/credential parameter/);
    });
    it(`registry allowing "${name}" rejects the manifest build`, () => {
      expect(() => buildMcpManifest(probeSpec(name), [probeEntry([name])]))
        .toThrow(/credential parameter/);
    });
  }
  it("a {guestToken} path segment rejects the build", () => {
    expect(() =>
      buildMcpManifest(probeSpec("id", "/api/probe/{guestToken}"), [probeEntry([])]),
    ).toThrow(/credential segment/);
  });
});

describe("MCP proposal validator refuses prototype tool names", () => {
  for (const name of ["__proto__", "toString", "constructor"]) {
    it(`"${name}" is an unknown tool, never a throw`, () => {
      const check = validateMcpProposalArguments(name, {
        idempotencyKey: "abcdefghijklmnop",
      });
      expect(check.ok).toBe(false);
    });
  }
});

describe("blank env values on default-on flags are set-but-ignored", () => {
  it("exact-on default-on flags name a blank value ignored", () => {
    for (const env of [
      "AGENT_TOOLS", "AGENT_AUTOMATION", "AI_ORG_QUERY_PHRASING",
      "LINK_LIFETIME_MODE",
    ]) {
      expect(flagState(env, { [env]: "" })).toBe("ignored");
    }
    expect(auditFlagEnv({ AGENT_TOOLS: "" }).ignored).toContain("AGENT_TOOLS");
  });
  it("explicit rollback spellings still read off, unset still engaged", () => {
    expect(flagState("AGENT_TOOLS", { AGENT_TOOLS: "off" })).toBe("off");
    expect(flagState("AGENT_TOOLS", {})).toBe("engaged");
    expect(flagState("LINK_LIFETIME_MODE", { LINK_LIFETIME_MODE: "off" }))
      .toBe("off");
  });
  it("default-off flags keep blank = off; account/team blank = engaged", () => {
    expect(flagState("AGENT_MODEL", { AGENT_MODEL: "" })).toBe("off");
    expect(flagState("ACCESS_LOCK_MODE", { ACCESS_LOCK_MODE: "" })).toBe("off");
    expect(flagState("TEAM_WORKSPACES", { TEAM_WORKSPACES: "" }))
      .toBe("engaged");
  });
});

describe("agent routes answer 404-like-absent on every method while off", () => {
  const saved = process.env.AGENT_TOOLS;
  afterEach(() => {
    if (saved === undefined) delete process.env.AGENT_TOOLS;
    else process.env.AGENT_TOOLS = saved;
  });
  it("approvals POST and approval-decide GET hide behind the same 404", async () => {
    process.env.AGENT_TOOLS = "off";
    const approvals = await import("@/app/api/agent/approvals/route");
    const decide = await import("@/app/api/agent/approvals/[taskId]/route");
    expect((await approvals.POST()).status).toBe(404);
    expect((await decide.GET()).status).toBe(404);
  });
});

describe("flag-on report wording states the model/automation truth", () => {
  const report = buildFlagOnReport({
    lockMode: "off",
    authBetterEnabled: false,
    teamWorkspacesEnabled: true,
    providers: { ready: false, coreReady: false, providers: [], halfConfigured: [], blockers: [] },
    passkeys: { ready: false, operatorAccounts: 0, enrolledPasskeys: 0, maxPasskeysPerOperator: 0, minimum: 2, warnings: [] },
    passkeyCeremonyAttested: false,
    flip: null,
    reconciliation: { preCutoffUncovered: 0, backfillAuditRows: 0, recordedCutoff: null },
    accountAuthority: { enabled: true, legacyUnownedEvents: 0 },
    agent: {
      toolsEnabled: false, automationEnabled: true, modelEnabled: true,
      activationReady: false, modelKeyPresent: true,
    },
  });
  const text = formatFlagOnReport(report);
  it("AGENT_MODEL on never implies a wired model call", () => {
    expect(text).toMatch(/AGENT_MODEL: on[^\n]*no wired model call/);
  });
  it("AGENT_AUTOMATION wording does not claim a missing worker route", () => {
    expect(text).not.toMatch(/no worker route/);
  });
  it("AGENT_TOOLS off is the explicit rollback, not an ack gate", () => {
    expect(text).toMatch(/AGENT_TOOLS: off[^\n]*explicit/);
    expect(text).not.toMatch(/AGENT_TOOLS: off[^\n]*activation ack/);
  });
});
