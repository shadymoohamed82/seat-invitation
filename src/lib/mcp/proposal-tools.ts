/**
 * MCP proposal write tools — contract preparation, NOT exposure.
 * Mirrors of the agent-runtime proposal tools
 * (invitation.design-propose, venue.layout-propose,
 * seating.propose) for a future external agent: same input
 * contracts (agent-proposal-contracts.ts validators, shared so
 * the surfaces cannot drift), seat:create scope, client
 * idempotency key, proposal-only semantics. No route imports
 * this for execution, tools/list does not advertise these, and
 * protocol.ts refuses their tools/call with
 * MCP_EXECUTION_NOT_ENABLED exactly like create_invitation_draft.
 *
 * Safety shape, in code: there is no apply, publish, send,
 * guest-list or credential field in any schema, so an external
 * agent cannot express those actions; tenant = token subject
 * only (no account/owner argument, refused if offered); the
 * strongest outcome a future executor may produce is a pending
 * proposal in the organizer's own account awaiting their
 * approval through the existing runtime — never an applied
 * design, hall or seating change.
 */
import { createHash } from "node:crypto";
import {
  DESIGN_FORMALITIES, DESIGN_MOODS, DESIGN_MOTIFS,
  DESIGN_OCCASIONS, validateDesignProposalInput,
  validateSeatingProposalInput, validateVenueLayoutProposalInput,
} from "@/lib/agent-proposal-contracts";
import { MCP_CREATE_SCOPE } from "./registry";
import type { JsonObject, McpWriteTool } from "./types";

const IDEMPOTENCY = {
  type: "string", minLength: 16, maxLength: 128,
  pattern: "^[A-Za-z0-9_-]+$",
} as const;
const EVENT_ID = { type: "string", maxLength: 128 } as const;
const ANNOTATIONS = {
  readOnlyHint: false, destructiveHint: false,
  idempotentHint: true, openWorldHint: false,
} as const;
const META = {
  "seat-invitation/auth": "account",
  "seat-invitation/scope": MCP_CREATE_SCOPE,
  "seat-invitation/draftOnly": true,
} as const;
const OUTPUT = {
  type: "object", additionalProperties: false,
  required: ["status", "proposalId", "replayed"],
  properties: {
    status: { type: "string", enum: ["pending_approval"] },
    proposalId: { type: "string" },
    replayed: { type: "boolean" },
  },
} as const;

export const MCP_PROPOSAL_TOOLS: readonly McpWriteTool[] = [
  {
    name: "propose_invitation_design",
    title: "Propose invitation designs",
    description:
      "Ask for 2-3 different invitation design proposals for one " +
      "of the signed-in organizer's events, for their review. " +
      "Nothing is applied, published or shared with guests by " +
      "this tool — the organizer approves the request, reviews " +
      "the proposals, and applies one themselves in Settings. " +
      "Reuse the same idempotencyKey when retrying.",
    inputSchema: {
      type: "object", additionalProperties: false,
      required: ["eventId", "idempotencyKey"],
      properties: {
        eventId: EVENT_ID,
        occasion: { type: "string", enum: [...DESIGN_OCCASIONS] },
        mood: { type: "string", enum: [...DESIGN_MOODS] },
        formality: { type: "string", enum: [...DESIGN_FORMALITIES] },
        motif: { type: "string", enum: [...DESIGN_MOTIFS] },
        currentDesignId: { type: "string", maxLength: 128 },
        count: { type: "integer", enum: [2, 3] },
        idempotencyKey: IDEMPOTENCY,
      },
    },
    outputSchema: OUTPUT, annotations: ANNOTATIONS, _meta: META,
  },
  {
    name: "propose_venue_layout",
    title: "Propose a hall layout",
    description:
      "Ask for a hall layout proposal for one of the signed-in " +
      "organizer's events, from their own description of the " +
      "hall or structured table counts, for their review. No " +
      "hall is created or changed by this tool — the organizer " +
      "approves the request and saves a layout themselves in " +
      "the hall builder. Give exactly one of description or " +
      "spec. Reuse the same idempotencyKey when retrying.",
    inputSchema: {
      type: "object", additionalProperties: false,
      required: ["eventId", "idempotencyKey"],
      properties: {
        eventId: EVENT_ID,
        description: { type: "string", maxLength: 500 },
        spec: {
          type: "object", additionalProperties: false,
          required: ["roundTables", "seatsPerRound", "longTables",
            "seatsPerLong", "vipTables", "danceFloor"],
          properties: {
            roundTables: { type: "integer", minimum: 0, maximum: 30 },
            seatsPerRound: { type: "integer", minimum: 2, maximum: 20 },
            longTables: { type: "integer", minimum: 0, maximum: 8 },
            seatsPerLong: { type: "integer", minimum: 2, maximum: 40 },
            vipTables: { type: "integer", minimum: 0, maximum: 30 },
            danceFloor: { type: "boolean" },
            squareTables: { type: "integer", minimum: 0, maximum: 30 },
            seatsPerSquare: { type: "integer", minimum: 2, maximum: 20 },
            ovalTables: { type: "integer", minimum: 0, maximum: 30 },
            seatsPerOval: { type: "integer", minimum: 2, maximum: 20 },
            headTable: { type: "boolean" },
            headTableSeats: { type: "integer", minimum: 2, maximum: 40 },
            screen: { type: "boolean" },
            auctionArea: { type: "boolean" },
          },
        },
        idempotencyKey: IDEMPOTENCY,
      },
    },
    outputSchema: OUTPUT, annotations: ANNOTATIONS, _meta: META,
  },
  {
    name: "propose_seating_plan",
    title: "Propose a seating plan",
    description:
      "Ask for a seating proposal for unassigned confirmed " +
      "parties of one of the signed-in organizer's events, for " +
      "their review. No guest is moved by this tool — the " +
      "organizer approves the request and applies placements " +
      "themselves in the seating flow. Reuse the same " +
      "idempotencyKey when retrying.",
    inputSchema: {
      type: "object", additionalProperties: false,
      required: ["eventId", "idempotencyKey"],
      properties: {
        eventId: EVENT_ID,
        idempotencyKey: IDEMPOTENCY,
      },
    },
    outputSchema: OUTPUT, annotations: ANNOTATIONS, _meta: META,
  },
];

const VALIDATORS: Record<string, (input: unknown) => string | null> = {
  propose_invitation_design: validateDesignProposalInput,
  propose_venue_layout: validateVenueLayoutProposalInput,
  propose_seating_plan: validateSeatingProposalInput,
};

/** Arguments that must never appear: credentials, tenant
 *  selectors, and apply/publish/send verbs. */
const FORBIDDEN_ARGUMENT =
  /^(host|pin|token|secret|password|passwd|authorization|cookie|csrf|api[-_]?key|access[-_]?token|refresh[-_]?token|door[-_]?credential|door[-_]?pin|guest[-_]?token|guest[-_]?code|host[-_]?secret|entry[-_]?code|session|account[-_]?id|owner[-_]?id|subject|sub|tenant[-_]?id|publish|send|apply|invite[-_]?guests|guests|guest[-_]?list)$/i;

function isObject(v: unknown): v is JsonObject {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export type McpProposalValidation =
  | { ok: true; value: JsonObject & { idempotencyKey: string } }
  | { ok: false; error: string };

/**
 * Strict validation: the shared agent contract (exact keys,
 * enums, ranges) plus the MCP-only idempotency key. The key is
 * stripped before the contract check and re-attached after, so
 * both surfaces validate the identical proposal shape.
 */
export function validateMcpProposalArguments(
  toolName: string, args: unknown,
): McpProposalValidation {
  // hasOwn: "__proto__"/"toString" are unknown tools, never a
  // prototype lookup that throws or half-validates.
  const validate = Object.hasOwn(VALIDATORS, toolName)
    ? VALIDATORS[toolName] : undefined;
  if (!validate) return { ok: false, error: `unknown tool "${toolName}"` };
  if (!isObject(args)) {
    return { ok: false, error: "arguments must be an object" };
  }
  for (const key of Object.keys(args)) {
    if (FORBIDDEN_ARGUMENT.test(key)) {
      return { ok: false, error: `argument "${key}" is not accepted` };
    }
  }
  const { idempotencyKey, ...rest } = args;
  if (typeof idempotencyKey !== "string"
    || !/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey)) {
    return {
      ok: false,
      error: "idempotencyKey must be 16-128 chars of [A-Za-z0-9_-]",
    };
  }
  const invalid = validate(rest);
  if (invalid) return { ok: false, error: invalid };
  return { ok: true, value: { ...rest, idempotencyKey } };
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (isObject(value)) {
    return Object.fromEntries(
      Object.keys(value).sort().map((k) => [k, sortKeys(value[k])]),
    );
  }
  return value;
}

/** Canonical fingerprint (hash only — audit-safe, no values). */
export function mcpProposalFingerprint(
  toolName: string, value: JsonObject,
): string {
  const { idempotencyKey: _key, ...rest } = value;
  return createHash("sha256")
    .update(JSON.stringify(sortKeys({ toolName, ...rest })))
    .digest("hex");
}
