/**
 * MCP protocol handler gate (agentic slice B).
 *
 * Discovery answers from the manifest; execution never does. These
 * tests pin the refusal so wiring a transport later cannot quietly
 * turn tools/list into data access before account-bound
 * authorization exists.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildMcpManifest, handleMcpMessage } from "@/lib/mcp/index";
import type { JsonObject } from "@/lib/mcp/index";

const spec = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "docs/openapi.json"), "utf8"),
) as JsonObject;
const manifest = buildMcpManifest(spec);

function call(method: string, params?: JsonObject, id: number | string = 1) {
  return handleMcpMessage(manifest, { jsonrpc: "2.0", id, method, params });
}

describe("MCP discovery", () => {
  it("server/discover advertises versions, capabilities, and identity", () => {
    const response = call("server/discover")!;
    expect(response.error).toBeUndefined();
    expect(response.result?.supportedVersions).toContain("2026-07-28");
    expect(response.result?.supportedVersions).toContain("2025-11-25");
    expect(response.result?.cacheScope).toBe("private");
    expect((response.result?.serverInfo as JsonObject).name).toBe(
      "seat-invitation",
    );
  });

  it("initialize negotiates a supported version and falls back otherwise", () => {
    const known = call("initialize", { protocolVersion: "2025-06-18" })!;
    expect(known.result?.protocolVersion).toBe("2025-06-18");
    const unknown = call("initialize", { protocolVersion: "1999-01-01" })!;
    expect(unknown.result?.protocolVersion).toBe("2025-11-25");
  });

  it("tools/list returns the manifest tools with private cache hints", () => {
    const response = call("tools/list")!;
    const tools = response.result?.tools as JsonObject[];
    expect(tools.map((t) => t.name)).toEqual(manifest.tools.map((t) => t.name));
    expect(response.result?.cacheScope).toBe("private");
    expect(typeof response.result?.ttlMs).toBe("number");
  });

  it("ping answers and notifications stay silent", () => {
    expect(call("ping")?.result).toEqual({});
    expect(
      handleMcpMessage(manifest, {
        jsonrpc: "2.0",
        method: "notifications/initialized",
      }),
    ).toBeNull();
  });
});

describe("MCP execution refusal", () => {
  it("refuses a well-formed call to an account tool", () => {
    const response = call("tools/call", {
      name: "list_events",
      arguments: {},
    })!;
    expect(response.result).toBeUndefined();
    expect(response.error?.data?.code).toBe("MCP_EXECUTION_NOT_ENABLED");
    expect(response.error?.data?.scope).toBe("seat:read");
  });

  it("refuses even a public tool — discovery is not data access", () => {
    const response = call("tools/call", {
      name: "get_health",
      arguments: {},
    })!;
    expect(response.error?.data?.code).toBe("MCP_EXECUTION_NOT_ENABLED");
  });

  it("rejects unknown tools and credential arguments as invalid params", () => {
    expect(call("tools/call", { name: "delete_event", arguments: {} })?.error?.code).toBe(-32602);
    const smuggled = call("tools/call", {
      name: "get_public_event",
      arguments: { id: "evt-1", host: "secret" },
    })!;
    expect(smuggled.error?.code).toBe(-32602);
    expect(smuggled.error?.message).toMatch(/unknown argument "host"/);
  });
});

describe("MCP protocol hygiene", () => {
  it("rejects malformed requests and unknown methods", () => {
    expect(handleMcpMessage(manifest, { nope: true })?.error?.code).toBe(-32600);
    expect(handleMcpMessage(manifest, "tools/list")?.error?.code).toBe(-32600);
    expect(call("resources/list")?.error?.code).toBe(-32601);
  });

  it("preserves string and numeric ids", () => {
    expect(call("ping", undefined, "abc")?.id).toBe("abc");
    expect(call("ping", undefined, 42)?.id).toBe(42);
  });

  it("no MCP route or transport exists in the app tree", () => {
    const apiDir = path.join(process.cwd(), "src/app/api");
    const routes: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(path.join(dir, entry.name));
        else if (entry.name === "route.ts") routes.push(path.join(dir, entry.name));
      }
    };
    walk(apiDir);
    expect(routes.some((r) => /mcp/i.test(r))).toBe(false);
    for (const route of routes) {
      expect(fs.readFileSync(route, "utf8")).not.toContain("@/lib/mcp");
    }
  });
});
