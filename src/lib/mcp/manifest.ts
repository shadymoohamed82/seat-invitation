/**
 * Build the MCP tool manifest from the committed OpenAPI document.
 *
 * Fail-closed by construction: any registry entry whose operation has
 * drifted into a mutation, a credential-bearing security scheme, or a
 * credential-shaped parameter throws instead of producing a tool.
 * Nothing here performs I/O or executes an operation — the manifest is
 * data a future, authenticated transport may advertise.
 */
import { MCP_READ_SCOPE, MCP_REGISTRY } from "./registry";
import type {
  JsonObject,
  McpManifest,
  McpRegistryEntry,
  McpTool,
} from "./types";

/** Protocol revisions protocol.ts answers. Newest first. */
export const MCP_PROTOCOL_VERSIONS: readonly string[] = [
  "2026-07-28",
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
];

export const MCP_SERVER_INFO = {
  name: "seat-invitation",
  version: "0.1.0-prep",
} as const;

/**
 * Parameter names that must never become tool arguments. An MCP client
 * is an external agent: handing it a host secret, door credential, PIN,
 * guest token, or session material would turn the manifest into a
 * credential laundering surface.
 */
const CREDENTIAL_PARAMETER = new RegExp(
  "^(" +
    [
      "host",
      "pin",
      "token",
      "secret",
      "password",
      "passwd",
      "authorization",
      "cookie",
      "csrf",
      "api[-_]?key",
      "access[-_]?token",
      "refresh[-_]?token",
      "door[-_]?credential",
      "door[-_]?pin",
      "guest[-_]?token",
      "guest[-_]?code",
      "host[-_]?secret",
      "entry[-_]?code",
      "session",
    ].join("|") +
    ")$",
  "i",
);

/** Security schemes an MCP tool may rely on. Everything else rejects. */
const ALLOWED_SCHEMES: Record<McpRegistryEntry["auth"], ReadonlySet<string>> = {
  public: new Set<string>(),
  account: new Set(["AccountSession", "CsrfToken"]),
};

interface OperationRef {
  method: string;
  path: string;
  operation: JsonObject;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(entry: McpRegistryEntry, reason: string): never {
  throw new Error(`MCP registry: ${entry.operationId}: ${reason}`);
}

/** Index every operation by operationId; duplicates are a hard error. */
function indexOperations(spec: JsonObject): Map<string, OperationRef> {
  const paths = spec.paths;
  if (!isObject(paths)) throw new Error("MCP manifest: spec has no paths");
  const index = new Map<string, OperationRef>();
  for (const [path, item] of Object.entries(paths)) {
    if (!isObject(item)) continue;
    for (const [method, operation] of Object.entries(item)) {
      if (!isObject(operation) || typeof operation.operationId !== "string") {
        continue;
      }
      if (index.has(operation.operationId)) {
        throw new Error(
          `MCP manifest: duplicate operationId ${operation.operationId}`,
        );
      }
      index.set(operation.operationId, { method, path, operation });
    }
  }
  return index;
}

/**
 * The operation's security must be compatible with the registry auth:
 * public means no scheme at all; account means every alternative uses
 * only the account session (plus its CSRF companion, which a future
 * executor satisfies by calling the service layer as the account —
 * never by forging a cookie), and at least one alternative names it.
 * An empty alternative ({}) is the spec's anonymous/demo view.
 */
function checkSecurity(entry: McpRegistryEntry, ref: OperationRef): void {
  const security = ref.operation.security;
  if (!Array.isArray(security)) {
    fail(entry, "operation has no explicit security array");
  }
  const allowed = ALLOWED_SCHEMES[entry.auth];
  let namesAccount = false;
  for (const alternative of security) {
    if (!isObject(alternative)) fail(entry, "malformed security alternative");
    for (const scheme of Object.keys(alternative)) {
      if (!allowed.has(scheme)) {
        fail(
          entry,
          `security scheme ${scheme} is not allowed for ${entry.auth} tools`,
        );
      }
      if (scheme === "AccountSession") namesAccount = true;
    }
  }
  if (entry.auth === "account" && !namesAccount) {
    fail(entry, "account tool whose operation never names AccountSession");
  }
  if (entry.auth === "public" && security.some(
    (a) => isObject(a) && Object.keys(a).length > 0,
  )) {
    fail(entry, "public tool whose operation requires a credential");
  }
}

/** Resolve a local $ref (#/components/...) or throw — no remote refs. */
function resolveRef(spec: JsonObject, ref: string): JsonObject {
  if (!ref.startsWith("#/")) {
    throw new Error(`MCP manifest: non-local $ref ${ref} is not allowed`);
  }
  let node: unknown = spec;
  for (const part of ref.slice(2).split("/")) {
    if (!isObject(node)) break;
    node = node[part.replace(/~1/g, "/").replace(/~0/g, "~")];
  }
  if (!isObject(node)) throw new Error(`MCP manifest: unresolvable $ref ${ref}`);
  return node;
}

/**
 * Deep-copy a parameter schema for the manifest, resolving local $refs
 * and stripping examples/defaults: example values are prompt content
 * for the model and must never carry credential-shaped placeholders.
 */
function sanitizeSchema(
  spec: JsonObject,
  schema: unknown,
  seen: ReadonlySet<string>,
): JsonObject {
  if (!isObject(schema)) return { type: "string" };
  if (typeof schema.$ref === "string") {
    if (seen.has(schema.$ref)) return { type: "object" };
    return sanitizeSchema(
      spec,
      resolveRef(spec, schema.$ref),
      new Set([...seen, schema.$ref]),
    );
  }
  const out: JsonObject = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === "example" || key === "examples" || key === "default") continue;
    if (Array.isArray(value)) {
      out[key] = value.map((v) =>
        isObject(v) ? sanitizeSchema(spec, v, seen) : v,
      );
    } else if (isObject(value)) {
      out[key] = sanitizeSchema(spec, value, seen);
    } else {
      out[key] = value;
    }
  }
  return out;
}

interface ParameterRef {
  name: string;
  where: string;
  required: boolean;
  schema: unknown;
  description?: string;
}

function operationParameters(
  spec: JsonObject,
  entry: McpRegistryEntry,
  ref: OperationRef,
): ParameterRef[] {
  const raw = ref.operation.parameters;
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail(entry, "parameters is not an array");
  return raw.map((parameter) => {
    const resolved =
      isObject(parameter) && typeof parameter.$ref === "string"
        ? resolveRef(spec, parameter.$ref)
        : parameter;
    if (!isObject(resolved) || typeof resolved.name !== "string") {
      fail(entry, "malformed parameter");
    }
    return {
      name: resolved.name as string,
      where: String(resolved.in ?? ""),
      required: resolved.required === true,
      schema: resolved.schema,
      description:
        typeof resolved.description === "string"
          ? resolved.description
          : undefined,
    };
  });
}

/**
 * Input schema from the allowlisted parameters only. A parameter the
 * registry did not name is omitted (safe drift); a named parameter
 * that vanished from the spec, or a credential-shaped name anywhere
 * in the operation, is a hard error (unsafe drift).
 */
function buildInputSchema(
  spec: JsonObject,
  entry: McpRegistryEntry,
  ref: OperationRef,
): JsonObject {
  for (const segment of ref.path.matchAll(/\{([^}]+)\}/g)) {
    if (CREDENTIAL_PARAMETER.test(segment[1])) {
      fail(entry, `path ${ref.path} carries a credential segment`);
    }
  }
  for (const name of entry.parameters) {
    if (CREDENTIAL_PARAMETER.test(name)) {
      fail(entry, `registry allows credential parameter "${name}"`);
    }
  }
  const parameters = operationParameters(spec, entry, ref);
  for (const parameter of parameters) {
    if (CREDENTIAL_PARAMETER.test(parameter.name)) {
      fail(entry, `operation takes credential parameter "${parameter.name}"`);
    }
  }
  const properties: JsonObject = {};
  const required: string[] = [];
  for (const name of entry.parameters) {
    const parameter = parameters.find((p) => p.name === name);
    if (!parameter) fail(entry, `parameter "${name}" no longer exists`);
    if (parameter.where !== "path" && parameter.where !== "query") {
      fail(entry, `parameter "${name}" is in ${parameter.where}, not path/query`);
    }
    const schema = sanitizeSchema(spec, parameter.schema, new Set());
    if (parameter.description && schema.description === undefined) {
      schema.description = parameter.description;
    }
    properties[name] = schema;
    if (parameter.required || parameter.where === "path") required.push(name);
  }
  const inputSchema: JsonObject = {
    type: "object",
    properties,
    additionalProperties: false,
  };
  if (required.length > 0) inputSchema.required = required;
  return inputSchema;
}

function buildTool(
  spec: JsonObject,
  entry: McpRegistryEntry,
  ref: OperationRef,
): McpTool {
  if (ref.method !== "get") {
    fail(entry, `method ${ref.method.toUpperCase()} is not read-only`);
  }
  if (ref.operation.requestBody !== undefined) {
    fail(entry, "operation takes a request body");
  }
  checkSecurity(entry, ref);
  const summary =
    typeof ref.operation.summary === "string"
      ? ref.operation.summary
      : entry.toolName;
  return {
    name: entry.toolName,
    title: summary,
    description: entry.description,
    inputSchema: buildInputSchema(spec, entry, ref),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    _meta: {
      "seat-invitation/operationId": entry.operationId,
      "seat-invitation/method": "GET",
      "seat-invitation/path": ref.path,
      "seat-invitation/auth": entry.auth,
      "seat-invitation/dataClass": entry.dataClass,
      "seat-invitation/scope": entry.auth === "account" ? MCP_READ_SCOPE : null,
    },
  };
}

/**
 * Build the manifest. `registry` is injectable so tests (and a future
 * agent-core registry adapter) can prove the gates reject unsafe
 * entries without editing the shipped allowlist.
 */
export function buildMcpManifest(
  spec: JsonObject,
  registry: readonly McpRegistryEntry[] = MCP_REGISTRY,
): McpManifest {
  const operations = indexOperations(spec);
  const toolNames = new Set<string>();
  const tools = registry.map((entry) => {
    if (toolNames.has(entry.toolName)) {
      fail(entry, `duplicate tool name ${entry.toolName}`);
    }
    toolNames.add(entry.toolName);
    const ref = operations.get(entry.operationId);
    if (!ref) fail(entry, "operationId not found in the OpenAPI document");
    return buildTool(spec, entry, ref);
  });
  const info = isObject(spec.info) ? spec.info : {};
  return {
    server: { ...MCP_SERVER_INFO },
    protocolVersions: MCP_PROTOCOL_VERSIONS,
    generatedFrom: {
      openapi: String(spec.openapi ?? ""),
      title: String(info.title ?? ""),
      version: String(info.version ?? ""),
    },
    tools,
  };
}

/**
 * Validate tool-call arguments against the manifest schema before any
 * future executor touches them: unknown keys (credentials included),
 * missing required keys, and wrong primitive types all reject.
 */
export function validateToolArguments(
  tool: McpTool,
  args: unknown,
): { ok: true; value: JsonObject } | { ok: false; error: string } {
  if (!isObject(args)) return { ok: false, error: "arguments must be an object" };
  const properties = isObject(tool.inputSchema.properties)
    ? tool.inputSchema.properties
    : {};
  for (const key of Object.keys(args)) {
    // hasOwn, never `in`: prototype keys (toString, constructor,
    // __proto__) are unknown arguments, not inherited-known ones.
    if (!Object.hasOwn(properties, key)) {
      return { ok: false, error: `unknown argument "${key}"` };
    }
  }
  const required = Array.isArray(tool.inputSchema.required)
    ? tool.inputSchema.required
    : [];
  for (const key of required) {
    if (typeof key === "string" && !Object.hasOwn(args, key)) {
      return { ok: false, error: `missing required argument "${key}"` };
    }
  }
  for (const [key, value] of Object.entries(args)) {
    const schema = properties[key];
    const type = isObject(schema) ? schema.type : undefined;
    if (type === "string" && typeof value !== "string") {
      return { ok: false, error: `argument "${key}" must be a string` };
    }
    if (type === "string" && typeof value === "string" && value.length > 512) {
      return { ok: false, error: `argument "${key}" is too long` };
    }
    if (
      (type === "number" || type === "integer") &&
      typeof value !== "number"
    ) {
      return { ok: false, error: `argument "${key}" must be a number` };
    }
    if (type === "boolean" && typeof value !== "boolean") {
      return { ok: false, error: `argument "${key}" must be a boolean` };
    }
  }
  return { ok: true, value: args };
}
