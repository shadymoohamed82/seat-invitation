/**
 * Pure MCP JSON-RPC handler — preparation only (agentic slice B).
 *
 * It answers discovery (server/discover, initialize, ping, tools/list)
 * from the read manifest and refuses every tools/call — including
 * the write tools, which are not advertised in tools/list:
 * execution stays
 * disabled until an OAuth resource-server layer can bind a call to a
 * signed-in organizer account (docs/mcp-server.md). There is no
 * transport and no route wired to this handler, so nothing here is
 * externally reachable; a future transport must authenticate first
 * and only then hand messages to this function.
 */
import {
  MCP_PROTOCOL_VERSIONS,
  MCP_SERVER_INFO,
  validateToolArguments,
} from "./manifest";
import {
  MCP_CREATE_INVITATION_TOOL,
  validateCreateInvitationArguments,
} from "./create-invitation";
import {
  MCP_PROPOSAL_TOOLS, validateMcpProposalArguments,
} from "./proposal-tools";
import type { JsonObject, McpManifest } from "./types";

export type JsonRpcId = string | number | null;

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result?: JsonObject;
  error?: { code: number; message: string; data?: JsonObject };
}

const LEGACY_FALLBACK = "2025-11-25";
const TOOLS_LIST_TTL_MS = 300_000;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function result(id: JsonRpcId, value: JsonObject): JsonRpcResponse {
  return { jsonrpc: "2.0", id, result: value };
}

function error(
  id: JsonRpcId,
  code: number,
  message: string,
  data?: JsonObject,
): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message, ...(data ? { data } : {}) } };
}

function serverInfo(): JsonObject {
  return { name: MCP_SERVER_INFO.name, version: MCP_SERVER_INFO.version };
}

function capabilities(): JsonObject {
  return { tools: { listChanged: false } };
}

const INSTRUCTIONS =
  "Read-only Seat Invitation tools for the signed-in organizer. " +
  "Tool execution is not enabled yet; discovery only.";

/**
 * Handle one JSON-RPC message. Returns null for notifications.
 * `manifest` is injected so the handler stays a pure function of the
 * OpenAPI-derived tool list.
 */
export function handleMcpMessage(
  manifest: McpManifest,
  message: unknown,
): JsonRpcResponse | null {
  if (!isObject(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return error(null, -32600, "Invalid Request");
  }
  const id: JsonRpcId =
    typeof message.id === "string" || typeof message.id === "number"
      ? message.id
      : null;
  const isNotification = !("id" in message);
  const params = isObject(message.params) ? message.params : {};

  switch (message.method) {
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;

    case "server/discover":
      return result(id, {
        supportedVersions: [...MCP_PROTOCOL_VERSIONS],
        capabilities: capabilities(),
        serverInfo: serverInfo(),
        instructions: INSTRUCTIONS,
        ttlMs: TOOLS_LIST_TTL_MS,
        cacheScope: "private",
      });

    case "initialize": {
      const requested = params.protocolVersion;
      const negotiated =
        typeof requested === "string" && MCP_PROTOCOL_VERSIONS.includes(requested)
          ? requested
          : LEGACY_FALLBACK;
      return result(id, {
        protocolVersion: negotiated,
        capabilities: capabilities(),
        serverInfo: serverInfo(),
        instructions: INSTRUCTIONS,
      });
    }

    case "ping":
      return result(id, {});

    case "tools/list":
      return result(id, {
        tools: manifest.tools as unknown as JsonObject[],
        ttlMs: TOOLS_LIST_TTL_MS,
        cacheScope: "private",
      });

    case "tools/call": {
      const name = params.name;
      // The draft-creation write tool is deliberately NOT in
      // tools/list (separate write manifest, unadvertised until
      // the exposure gate flips), but a call naming it gets the
      // same honest refusal as every read tool — after the same
      // strict argument validation — never execution.
      const writeTool = [MCP_CREATE_INVITATION_TOOL, ...MCP_PROPOSAL_TOOLS]
        .find((t) => t.name === name);
      if (writeTool) {
        const check = writeTool.name === MCP_CREATE_INVITATION_TOOL.name
          ? validateCreateInvitationArguments(params.arguments ?? {})
          : validateMcpProposalArguments(
              writeTool.name, params.arguments ?? {});
        if (!check.ok) return error(id, -32602, check.error);
        return error(id, -32000, "Tool execution is not enabled", {
          code: "MCP_EXECUTION_NOT_ENABLED",
          tool: writeTool.name,
          auth: writeTool._meta["seat-invitation/auth"],
          scope: writeTool._meta["seat-invitation/scope"],
          draftOnly: true,
        });
      }
      const tool = manifest.tools.find((t) => t.name === name);
      if (!tool) {
        return error(id, -32602, `Unknown tool: ${String(name)}`);
      }
      const check = validateToolArguments(tool, params.arguments ?? {});
      if (!check.ok) return error(id, -32602, check.error);
      // The refusal is the feature: no transport may turn discovery
      // into data access before account-bound authorization exists.
      return error(id, -32000, "Tool execution is not enabled", {
        code: "MCP_EXECUTION_NOT_ENABLED",
        tool: tool.name,
        auth: tool._meta["seat-invitation/auth"],
        scope: tool._meta["seat-invitation/scope"],
      });
    }

    default:
      if (isNotification) return null;
      return error(id, -32601, `Method not found: ${message.method}`);
  }
}
