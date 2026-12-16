/**
 * MCP manifest gate (agentic slice B).
 *
 * The manifest is the contract a future MCP server may advertise, so
 * these tests pin both directions: the shipped registry builds the
 * exact read-only tool list from the committed OpenAPI document, and
 * every unsafe drift (mutation, credential scheme, credential
 * parameter, vanished operation) throws instead of producing a tool.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  MCP_REGISTRY,
  buildMcpManifest,
  validateToolArguments,
} from "@/lib/mcp/index";
import type { JsonObject, McpRegistryEntry } from "@/lib/mcp/index";

const ROOT = process.cwd();
const spec = JSON.parse(
  fs.readFileSync(path.join(ROOT, "docs/openapi.json"), "utf8"),
) as JsonObject;

function entry(overrides: Partial<McpRegistryEntry>): McpRegistryEntry {
  return {
    operationId: "getHealth",
    toolName: "probe_tool",
    description: "Probe.",
    auth: "public",
    dataClass: "public",
    parameters: [],
    rationale: "Test probe.",
    ...overrides,
  };
}

describe("MCP manifest from the committed OpenAPI document", () => {
  const manifest = buildMcpManifest(spec);

  it("advertises exactly the allowlisted read-only tools, in registry order", () => {
    expect(manifest.tools.map((t) => t.name)).toEqual([
      "get_health",
      "get_public_event",
      "list_events",
      "list_halls",
      "get_hall",
      "check_hall_conflicts",
      "list_templates",
      "get_template",
      "get_organizer_profile",
    ]);
    expect(manifest.generatedFrom.version).toBe(
      (spec.info as JsonObject).version,
    );
  });

  it("every tool is a GET with read-only annotations and no credential argument", () => {
    for (const tool of manifest.tools) {
      expect(tool._meta["seat-invitation/method"]).toBe("GET");
      expect(tool.annotations).toEqual({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      });
      const properties = (tool.inputSchema.properties ?? {}) as JsonObject;
      for (const name of Object.keys(properties)) {
        expect(name).not.toMatch(
          /host|pin|token|secret|password|authorization|cookie|csrf/i,
        );
      }
      expect(tool.inputSchema.additionalProperties).toBe(false);
      expect(tool.description).not.toMatch(/\?host=|si_session|DOOR_|HOST_SECRET/);
    }
  });

  it("account tools carry the seat:read scope; public tools carry none", () => {
    for (const tool of manifest.tools) {
      const auth = tool._meta["seat-invitation/auth"];
      expect(tool._meta["seat-invitation/scope"]).toBe(
        auth === "account" ? "seat:read" : null,
      );
    }
  });

  it("omits the eventId host-access parameter from template tools", () => {
    const list = manifest.tools.find((t) => t.name === "list_templates")!;
    expect(Object.keys(list.inputSchema.properties as JsonObject)).toEqual([
      "builtins",
    ]);
    const get = manifest.tools.find((t) => t.name === "get_template")!;
    expect(Object.keys(get.inputSchema.properties as JsonObject)).toEqual(["id"]);
    expect(get.inputSchema.required).toEqual(["id"]);
  });

  it("is deterministic: rebuilding yields identical JSON", () => {
    expect(JSON.stringify(buildMcpManifest(spec))).toBe(JSON.stringify(manifest));
  });
});

describe("MCP manifest rejection gates (fail-closed)", () => {
  it("rejects a mutation operation", () => {
    expect(() =>
      buildMcpManifest(spec, [
        entry({ operationId: "createEvent", auth: "account" }),
      ]),
    ).toThrow(/not read-only/);
  });

  it("rejects an operation with a host-secret security alternative", () => {
    expect(() =>
      buildMcpManifest(spec, [
        entry({ operationId: "listApprovals", auth: "account", parameters: ["id"] }),
      ]),
    ).toThrow(/HostSecretQuery/);
  });

  it("rejects a door-credential operation", () => {
    expect(() =>
      buildMcpManifest(spec, [
        entry({ operationId: "doorGuestLookup", auth: "account" }),
      ]),
    ).toThrow(/DoorCredentialHeader/);
  });

  it("rejects a guest-token path even when declared public", () => {
    expect(() =>
      buildMcpManifest(spec, [entry({ operationId: "getInvite" })]),
    ).toThrow(/credential segment/);
  });

  it("rejects a registry entry that allows a credential parameter", () => {
    expect(() =>
      buildMcpManifest(spec, [
        entry({ operationId: "getPublicEvent", parameters: ["id", "host"] }),
      ]),
    ).toThrow(/credential parameter "host"/);
  });

  it("rejects an account tool over a public operation and vice versa", () => {
    expect(() =>
      buildMcpManifest(spec, [entry({ auth: "account" })]),
    ).toThrow(/never names AccountSession/);
    expect(() =>
      buildMcpManifest(spec, [
        entry({ operationId: "listHalls", auth: "public" }),
      ]),
    ).toThrow(/not allowed for public/);
  });

  it("rejects vanished operations and vanished parameters", () => {
    expect(() =>
      buildMcpManifest(spec, [entry({ operationId: "noSuchOperation" })]),
    ).toThrow(/not found/);
    expect(() =>
      buildMcpManifest(spec, [
        entry({ operationId: "getPublicEvent", parameters: ["id", "nope"] }),
      ]),
    ).toThrow(/"nope" no longer exists/);
  });

  it("registry itself names no mutation, export, audit, or credential surface", () => {
    const ids = MCP_REGISTRY.map((e) => e.operationId);
    for (const banned of [
      "exportGuestsCsv",
      "listApprovals",
      "listEventAudit",
      "getEvent",
      "doorGuestLookup",
      "getInvite",
      "listSessions",
    ]) {
      expect(ids).not.toContain(banned);
    }
  });
});

describe("validateToolArguments", () => {
  const manifest = buildMcpManifest(spec);
  const conflicts = manifest.tools.find((t) => t.name === "check_hall_conflicts")!;

  it("accepts well-formed arguments", () => {
    expect(
      validateToolArguments(conflicts, { id: "hall-1", date: "2026-12-20" }).ok,
    ).toBe(true);
  });

  it("rejects unknown keys — credentials included", () => {
    const check = validateToolArguments(conflicts, {
      id: "hall-1",
      date: "2026-12-20",
      host: "whatever",
    });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.error).toMatch(/unknown argument "host"/);
  });

  it("rejects missing required keys and wrong types", () => {
    expect(validateToolArguments(conflicts, { id: "hall-1" }).ok).toBe(false);
    expect(
      validateToolArguments(conflicts, { id: 7, date: "2026-12-20" }).ok,
    ).toBe(false);
    expect(validateToolArguments(conflicts, "nope").ok).toBe(false);
  });
});
