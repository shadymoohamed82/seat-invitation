/**
 * The MCP tool registry — the single allowlist between the OpenAPI
 * contract and any future MCP server (agentic slice B).
 *
 * Rules every entry must satisfy (enforced in manifest.ts, fail-closed):
 *  - the operation is a GET with no request body;
 *  - its security is public, or account-session based — never a host
 *    secret, door credential/PIN, or guest token, in any alternative;
 *  - no credential-shaped parameter becomes a tool argument;
 *  - what it returns is public data or the signed-in organizer's own
 *    assets — never guest lists, exports, audit trails, or sessions.
 *
 * Deliberately NOT here (named, not forgotten):
 *  - getEvent: the tiered payload can include the full guest list for
 *    the owning account; it needs a field-level projection first.
 *  - listApprovals / exportGuestsCsv / listEventAudit: guest PII,
 *    bulk export, and audit history — no agent surface.
 *  - door* / getInvite / listSessions / getDeputy: credential-bearing
 *    or session surfaces; an MCP client must never hold these secrets.
 *  - seatingSuggestions / listSeatingRules / listKeepApart: they name
 *    guests; revisit with the same projection work as getEvent.
 *  - every mutation: read-only is the whole point of this slice.
 */
import type { McpRegistryEntry } from "./types";

/** OAuth scope the future resource server requires for account tools. */
export const MCP_READ_SCOPE = "seat:read";

/**
 * OAuth scope for the draft-creation write tool — deliberately
 * distinct from seat:read so read consent never implies creation,
 * and creation consent is asked for (and revocable) on its own.
 * The tool itself lives in create-invitation.ts, outside this
 * read-only registry.
 */
export const MCP_CREATE_SCOPE = "seat:create";

export const MCP_REGISTRY: readonly McpRegistryEntry[] = [
  {
    operationId: "getHealth",
    toolName: "get_health",
    description:
      "Check whether Seat Invitation is up and its database answers. " +
      "Returns status only — no counts, no configuration.",
    auth: "public",
    dataClass: "public",
    parameters: [],
    rationale: "Public liveness probe; the spec promises no counts or env values.",
  },
  {
    operationId: "getPublicEvent",
    toolName: "get_public_event",
    description:
      "Read the public payload of one event (title, schedule, venue) " +
      "by its event id — the same view an invitation link shows.",
    auth: "public",
    dataClass: "public",
    parameters: ["id"],
    rationale: "Already public with no credential; contains no guest data.",
  },
  {
    operationId: "listEvents",
    toolName: "list_events",
    description:
      "List the events visible to the signed-in organizer account " +
      "(plus the public demo). Never another organizer's events.",
    auth: "account",
    dataClass: "organizer-own",
    parameters: [],
    rationale:
      "Account-scoped in the spec; anonymous callers only ever see the demo.",
  },
  {
    operationId: "listHalls",
    toolName: "list_halls",
    description:
      "List the signed-in organizer's own halls with capacity and setups.",
    auth: "account",
    dataClass: "organizer-own",
    parameters: [],
    rationale: "Owner-scoped asset list; another account's halls never appear.",
  },
  {
    operationId: "getHall",
    toolName: "get_hall",
    description: "Read one of the signed-in organizer's own halls by id.",
    auth: "account",
    dataClass: "organizer-own",
    parameters: ["id"],
    rationale: "Owner-scoped; a foreign hall id answers like a missing one.",
  },
  {
    operationId: "hallConflicts",
    toolName: "check_hall_conflicts",
    description:
      "Check whether one of the organizer's halls already hosts an " +
      "event on a given date (YYYY-MM-DD). Warns only; never blocks.",
    auth: "account",
    dataClass: "organizer-own",
    parameters: ["id", "date"],
    rationale: "Owner-scoped read over the organizer's own calendar.",
  },
  {
    operationId: "listTemplates",
    toolName: "list_templates",
    description:
      "List the signed-in organizer's invitation templates. " +
      "Set builtins to \"1\" to include the read-only starter templates.",
    auth: "account",
    dataClass: "organizer-own",
    // eventId is intentionally omitted: it switches the operation into
    // a host-access proof path, which an MCP caller must not drive.
    parameters: ["builtins"],
    rationale: "Own library plus public starters, without the eventId path.",
  },
  {
    operationId: "getTemplate",
    toolName: "get_template",
    description: "Read one of the signed-in organizer's templates by id.",
    auth: "account",
    dataClass: "organizer-own",
    // eventId omitted for the same reason as listTemplates.
    parameters: ["id"],
    rationale: "Visibility-scoped; a foreign template id answers 404.",
  },
  {
    operationId: "getOrganizerProfile",
    toolName: "get_organizer_profile",
    description:
      "Read the signed-in organizer's own profile (display name, " +
      "branding defaults), or null when none is saved yet.",
    auth: "account",
    dataClass: "organizer-own",
    parameters: [],
    rationale: "The caller's own profile only; no other account is reachable.",
  },
];
