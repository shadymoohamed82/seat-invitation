/**
 * MCP preparation types (agentic slice B).
 *
 * This module is a contract, not a server: nothing here opens a
 * transport, registers a route, or executes a tool. It describes the
 * read-only tool manifest a future MCP server may advertise once an
 * OAuth resource-server layer exists (see docs/mcp-server.md).
 */

export type JsonObject = Record<string, unknown>;

/** Who a future executor must prove the caller is before running a tool. */
export type McpAuth = "public" | "account";

/** Sensitivity of what a tool can return, for review at registry time. */
export type McpDataClass = "public" | "organizer-own";

/**
 * One allowlisted OpenAPI operation. The registry is deny-by-default:
 * an operation that is not listed here can never become a tool, however
 * harmless its HTTP method looks (a GET can still export guest PII).
 */
export interface McpRegistryEntry {
  /** OpenAPI operationId in docs/openapi.json — the source of truth. */
  operationId: string;
  /** MCP tool name advertised to clients (snake_case, stable forever). */
  toolName: string;
  /** Curated, model-facing description. Never copied from the spec:
   *  spec prose mentions credential mechanics that must not be
   *  advertised as tool inputs. */
  description: string;
  auth: McpAuth;
  dataClass: McpDataClass;
  /**
   * The only operation parameters that may become tool arguments.
   * Every other parameter is omitted from the input schema, and a
   * credential-shaped name here is a hard build error.
   */
  parameters: readonly string[];
  /** Why this operation is safe to expose read-only. Reviewer-facing. */
  rationale: string;
}

export interface McpToolAnnotations {
  readOnlyHint: true;
  destructiveHint: false;
  idempotentHint: true;
  openWorldHint: false;
}

export interface McpTool {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonObject;
  annotations: McpToolAnnotations;
  _meta: {
    "seat-invitation/operationId": string;
    "seat-invitation/method": "GET";
    "seat-invitation/path": string;
    "seat-invitation/auth": McpAuth;
    "seat-invitation/dataClass": McpDataClass;
    /** OAuth scope a future resource server must require, if any. */
    "seat-invitation/scope": string | null;
  };
}

/** Write-tool annotations: honest hints, never guarantees. A write
 *  tool is a separate type from McpTool so it can never ride in the
 *  read manifest whose builder proves GET-only/readOnlyHint. */
export interface McpWriteToolAnnotations {
  readOnlyHint: false;
  destructiveHint: false;
  idempotentHint: true;
  openWorldHint: false;
}

export interface McpWriteTool {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonObject;
  outputSchema: JsonObject;
  annotations: McpWriteToolAnnotations;
  _meta: {
    "seat-invitation/auth": "account";
    "seat-invitation/scope": string;
    "seat-invitation/draftOnly": true;
  };
}

export interface McpManifest {
  server: { name: string; version: string };
  /** Protocol revisions the pure handler in protocol.ts can speak. */
  protocolVersions: readonly string[];
  generatedFrom: { openapi: string; title: string; version: string };
  tools: McpTool[];
}
