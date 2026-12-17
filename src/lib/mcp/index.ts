/**
 * MCP preparation surface — read manifest, draft-creation write
 * contract (create-invitation.ts, unadvertised), pure protocol
 * handler, and OAuth 2.1 resource-server contract (oauth.ts).
 * No transport, no
 * route, no execution, nothing published: see docs/mcp-server.md for
 * what must exist before any of that ships.
 */
export { MCP_CREATE_SCOPE, MCP_READ_SCOPE, MCP_REGISTRY } from "./registry";
export {
  MCP_PROTOCOL_VERSIONS,
  MCP_SERVER_INFO,
  buildMcpManifest,
  validateToolArguments,
} from "./manifest";
export { handleMcpMessage } from "./protocol";
export {
  MCP_CREATE_INVITATION_TOOL,
  MCP_CREATE_TOOL_NAME,
  assertMcpManifestsSeparated,
  buildMcpWriteManifest,
  createInMemoryDraftIdempotencyStore,
  createInvitationFingerprint,
  mapCreateInvitationToDraft,
  planCreateInvitationDraft,
  validateCreateInvitationArguments,
} from "./create-invitation";
export {
  MCP_PROPOSAL_TOOLS,
  mcpProposalFingerprint,
  validateMcpProposalArguments,
} from "./proposal-tools";
export type { McpProposalValidation } from "./proposal-tools";
export type {
  McpCreateDraftPlan,
  McpCreateInvitationInput,
  McpCreateModules,
  McpDraftIdempotencyRecord,
  McpDraftIdempotencyStore,
  McpInvitationDraftProposal,
  McpWriteManifest,
} from "./create-invitation";
export {
  MCP_OAUTH_ALL_SCOPES,
  MCP_OAUTH_EXPOSURE_ENABLED,
  MCP_OAUTH_SCOPES,
  MCP_OAUTH_WRITE_SCOPES,
  MCP_RESOURCE_PATH,
  buildMcpProtectedResourceMetadata,
  buildMcpWwwAuthenticateChallenge,
  hasMcpScope,
  inspectMcpCredentialCarriers,
  mcpProtectedResourceMetadataUrl,
  parseMcpBearerToken,
  requiredScopeForMcpTool,
  requiredScopeForMcpWriteTool,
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
  McpWriteTool,
  McpWriteToolAnnotations,
} from "./types";
