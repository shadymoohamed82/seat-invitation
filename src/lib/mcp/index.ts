/**
 * MCP preparation surface — manifest, pure protocol handler, and
 * OAuth 2.1 resource-server contract (oauth.ts). No transport, no
 * route, no execution, nothing published: see docs/mcp-server.md for
 * what must exist before any of that ships.
 */
export { MCP_READ_SCOPE, MCP_REGISTRY } from "./registry";
export {
  MCP_PROTOCOL_VERSIONS,
  MCP_SERVER_INFO,
  buildMcpManifest,
  validateToolArguments,
} from "./manifest";
export { handleMcpMessage } from "./protocol";
export {
  MCP_OAUTH_EXPOSURE_ENABLED,
  MCP_OAUTH_SCOPES,
  MCP_RESOURCE_PATH,
  buildMcpProtectedResourceMetadata,
  buildMcpWwwAuthenticateChallenge,
  hasMcpScope,
  inspectMcpCredentialCarriers,
  mcpProtectedResourceMetadataUrl,
  parseMcpBearerToken,
  requiredScopeForMcpTool,
  validateMcpAccessTokenClaims,
  validateMcpOAuthConfig,
} from "./oauth";
export type {
  McpBearerParse,
  McpCarrierCheck,
  McpChallengeError,
  McpOAuthConfig,
  McpOAuthScope,
  McpProtectedResourceMetadata,
  McpTokenClaimsResult,
} from "./oauth";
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
