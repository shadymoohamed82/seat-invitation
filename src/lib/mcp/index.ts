/**
 * MCP preparation surface (agentic slice B) — manifest + pure protocol
 * handler only. No transport, no route, no execution: see
 * docs/mcp-server.md for what must exist before any of that ships.
 */
export { MCP_READ_SCOPE, MCP_REGISTRY } from "./registry";
export {
  MCP_PROTOCOL_VERSIONS,
  MCP_SERVER_INFO,
  buildMcpManifest,
  validateToolArguments,
} from "./manifest";
export { handleMcpMessage } from "./protocol";
export type { JsonRpcId, JsonRpcResponse } from "./protocol";
export type {
  JsonObject,
  McpAuth,
  McpDataClass,
  McpManifest,
  McpRegistryEntry,
  McpTool,
  McpToolAnnotations,
} from "./types";
