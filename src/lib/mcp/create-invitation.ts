/**
 * Create-invitation via an external agent — draft-first contract
 * preparation (MCP create slice). NOT exposure: no route imports
 * this, tools/list does not advertise it, and protocol.ts refuses
 * its tools/call with MCP_EXECUTION_NOT_ENABLED exactly like every
 * read tool. See docs/mcp-server.md for the ordered flip gates.
 *
 * The safety shape, in code rather than prose:
 *  - Draft-only semantics. The strongest outcome this contract can
 *    describe is an unpublished draft in the organizer's own
 *    account, awaiting their review. There is no publish, send,
 *    invite-guests, or guest-data field anywhere in the input or
 *    output schema, so an external agent cannot express those
 *    actions even if a future executor is wired carelessly.
 *  - Tenant = token subject only. No account/owner/subject argument
 *    exists; strict validation refuses one if offered.
 *  - Persona-true defaults (persona-true-defaults skill): a wedding
 *    is invitation + RSVP on one general link, no hall, no meals,
 *    no QR forced; hall/seating/meals/QR are independent opt-ins.
 *    The table below mirrors EVENT_TYPE_PRESETS
 *    (src/lib/shared/new-event-presets.ts); it is duplicated, not
 *    imported, because that leaf pulls the i18n/layout graph into
 *    what must stay a small pure contract. The test suite pins the
 *    two tables together.
 *  - The mapped draft reuses the existing AI-creation proposal
 *    shape (AiCreateProposal) minus its server-minted idempotency
 *    key: the MCP idempotency key is client-generated and scoped
 *    to (subject, tool); the internal ai_create_keys key is minted
 *    server-side by the future executor and never accepted from,
 *    or returned to, an external agent.
 */
import { createHash } from "node:crypto";
import {
  CREATE_DEFAULT_MEAL_AR,
  CREATE_DEFAULT_MEALS,
  CREATE_DEFAULT_TIME,
  CREATE_EVENT_TYPES,
} from "@/lib/ai-create-schema";
import type {
  AiCreateEventType,
  AiCreateProposal,
} from "@/lib/ai-create-schema";
import { MCP_CREATE_SCOPE } from "./registry";
import { MCP_PROPOSAL_TOOLS } from "./proposal-tools";
import type { JsonObject, McpManifest, McpWriteTool } from "./types";

export const MCP_CREATE_TOOL_NAME = "create_invitation_draft";

/** Arguments that must never appear: credentials and tenant selectors. */
const FORBIDDEN_ARGUMENT =
  /^(host|pin|token|secret|password|passwd|authorization|cookie|csrf|api[-_]?key|access[-_]?token|refresh[-_]?token|door[-_]?credential|door[-_]?pin|guest[-_]?token|guest[-_]?code|host[-_]?secret|entry[-_]?code|session|account[-_]?id|owner[-_]?id|subject|sub|tenant[-_]?id|publish|send|invite[-_]?guests|guests)$/i;

interface PersonaDefaults {
  hall: boolean;
  seating: boolean;
  meals: boolean;
  linkMode: "private" | "general";
  doorMode: "qr" | "name-list";
}

/** Mirror of EVENT_TYPE_PRESETS + its seating implication. */
const PERSONA_DEFAULTS: Record<AiCreateEventType, PersonaDefaults> = {
  "annual-dinner": { hall: true, seating: true, meals: true, linkMode: "private", doorMode: "qr" },
  wedding: { hall: false, seating: false, meals: false, linkMode: "general", doorMode: "name-list" },
  engagement: { hall: false, seating: false, meals: false, linkMode: "general", doorMode: "name-list" },
  "katb-kitab": { hall: false, seating: false, meals: false, linkMode: "general", doorMode: "name-list" },
  henna: { hall: false, seating: false, meals: false, linkMode: "general", doorMode: "name-list" },
  birthday: { hall: false, seating: false, meals: false, linkMode: "general", doorMode: "name-list" },
  graduation: { hall: false, seating: false, meals: false, linkMode: "general", doorMode: "name-list" },
  "baby-shower": { hall: false, seating: false, meals: false, linkMode: "general", doorMode: "name-list" },
  "standing-reception": { hall: false, seating: false, meals: false, linkMode: "general", doorMode: "name-list" },
  conference: { hall: false, seating: false, meals: false, linkMode: "private", doorMode: "qr" },
  "open-house": { hall: false, seating: false, meals: false, linkMode: "general", doorMode: "name-list" },
  // Custom suggests nothing; the draft falls back to the least
  // exposing shape (private link, confirmation only) and every
  // module stays an explicit opt-in the organizer reviews.
  custom: { hall: false, seating: false, meals: false, linkMode: "private", doorMode: "name-list" },
};

export interface McpCreateModules {
  hall?: boolean;
  seating?: boolean;
  meals?: boolean;
  qr?: boolean;
}

export interface McpCreateInvitationInput {
  occasion: AiCreateEventType;
  /** Event title as the organizer wants it; or hosts to derive one. */
  title?: string;
  hosts?: string[];
  /** ISO day, YYYY-MM-DD. */
  date: string;
  /** HH:mm 24h; defaults to the AI-create default time. */
  time?: string;
  /** Free-text place ("Grand Hall, Nasr City") — display text only,
   *  never a hall identity. Use hallId for a saved hall. */
  venueText?: string;
  /** One of the organizer's own saved halls (from list_halls). */
  hallId?: string;
  language?: "en" | "ar";
  guestCount?: number;
  linkMode?: "private" | "general";
  modules?: McpCreateModules;
  /** Client-generated, stable across retries of the same request. */
  idempotencyKey: string;
}

/**
 * The draft an executor would create: the AI-creation proposal
 * shape (business rules stay with that flow) plus the draft-only
 * facts the organizer reviews. No publish/send/guest surface.
 */
export type McpInvitationDraftProposal = Omit<
  AiCreateProposal,
  "idempotencyKey"
> & {
  status: "draft";
  language: "en" | "ar";
  venueText: string | null;
  modules: { hall: boolean; seating: boolean; meals: boolean; qr: boolean };
  /** Plain-language defaults the organizer should confirm. */
  assumptions: string[];
  /** Structural: an external agent can never flip these. */
  agentMayPublish: false;
  agentMaySend: false;
};

export const MCP_CREATE_INVITATION_TOOL: McpWriteTool = {
  name: MCP_CREATE_TOOL_NAME,
  title: "Create an invitation draft",
  description:
    "Create an unpublished invitation draft in the signed-in " +
    "organizer's Seat Invitation account for their review. The " +
    "draft is never published, sent, or shared with guests by " +
    "this tool — the organizer opens it, adjusts anything, and " +
    "publishes it themselves. Defaults follow the occasion: a " +
    "wedding starts as one invitation link guests confirm on, " +
    "with no hall, meals, or QR unless the modules opt-ins ask " +
    "for them. Ask the user for the occasion, the hosts or title, " +
    "and the date before calling; reuse the same idempotencyKey " +
    "when retrying the same request.",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["occasion", "date", "idempotencyKey"],
    properties: {
      occasion: { type: "string", enum: [...CREATE_EVENT_TYPES] },
      title: { type: "string", maxLength: 120 },
      hosts: {
        type: "array",
        items: { type: "string", maxLength: 60 },
        maxItems: 4,
      },
      date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      time: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" },
      venueText: { type: "string", maxLength: 120 },
      hallId: { type: "string", maxLength: 128 },
      language: { type: "string", enum: ["en", "ar"] },
      guestCount: { type: "integer", minimum: 1, maximum: 1000 },
      linkMode: { type: "string", enum: ["private", "general"] },
      modules: {
        type: "object",
        additionalProperties: false,
        properties: {
          hall: { type: "boolean" },
          seating: { type: "boolean" },
          meals: { type: "boolean" },
          qr: { type: "boolean" },
        },
      },
      idempotencyKey: {
        type: "string",
        minLength: 16,
        maxLength: 128,
        pattern: "^[A-Za-z0-9_-]+$",
      },
    },
  },
  outputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["status", "draftId", "replayed", "summary"],
    properties: {
      status: { type: "string", enum: ["draft"] },
      draftId: { type: "string" },
      replayed: { type: "boolean" },
      summary: { type: "string", maxLength: 500 },
      assumptions: { type: "array", items: { type: "string", maxLength: 200 } },
    },
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  _meta: {
    "seat-invitation/auth": "account",
    "seat-invitation/scope": MCP_CREATE_SCOPE,
    "seat-invitation/draftOnly": true,
  },
};

export interface McpWriteManifest {
  tools: McpWriteTool[];
  scopes: [typeof MCP_CREATE_SCOPE];
}

/**
 * The write manifest is a separate object from the read manifest
 * by design: buildMcpManifest's proof (GET-only, readOnlyHint on
 * every tool) must never be diluted by a write tool riding along.
 * A future transport advertises write tools only when the
 * exposure gate and seat:create are both live.
 */
export function buildMcpWriteManifest(): McpWriteManifest {
  return {
    tools: [MCP_CREATE_INVITATION_TOOL, ...MCP_PROPOSAL_TOOLS],
    scopes: [MCP_CREATE_SCOPE],
  };
}

/** Fail closed if the two manifests ever mix or overlap. */
export function assertMcpManifestsSeparated(
  read: McpManifest,
  write: McpWriteManifest,
): void {
  const readNames = new Set(read.tools.map((t) => t.name));
  for (const tool of read.tools) {
    if (tool.annotations.readOnlyHint !== true) {
      throw new Error(`MCP manifests: read tool ${tool.name} is not read-only`);
    }
  }
  for (const tool of write.tools) {
    if (readNames.has(tool.name)) {
      throw new Error(`MCP manifests: write tool ${tool.name} is in the read manifest`);
    }
    if (tool.annotations.readOnlyHint !== false) {
      throw new Error(`MCP manifests: write tool ${tool.name} claims read-only`);
    }
    if (tool._meta["seat-invitation/scope"] !== MCP_CREATE_SCOPE) {
      throw new Error(`MCP manifests: write tool ${tool.name} has the wrong scope`);
    }
  }
}

type Validation =
  | { ok: true; value: McpCreateInvitationInput }
  | { ok: false; error: string };

function isObject(v: unknown): v is JsonObject {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function cleanString(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const trimmed = v.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : undefined;
}

const ALLOWED_KEYS = new Set([
  "occasion", "title", "hosts", "date", "time", "venueText",
  "hallId", "language", "guestCount", "linkMode", "modules",
  "idempotencyKey",
]);
const MODULE_KEYS = new Set(["hall", "seating", "meals", "qr"]);

/**
 * Strict argument validation: unknown keys refused (credential and
 * tenant-selector keys named as such), length caps, enum and date
 * sanity. `now` is injected so the future-date rule is testable.
 */
export function validateCreateInvitationArguments(
  args: unknown,
  now: Date = new Date(),
): Validation {
  if (!isObject(args)) return { ok: false, error: "arguments must be an object" };
  for (const key of Object.keys(args)) {
    if (FORBIDDEN_ARGUMENT.test(key)) {
      return { ok: false, error: `argument "${key}" is not accepted` };
    }
    if (!ALLOWED_KEYS.has(key)) {
      return { ok: false, error: `unknown argument "${key}"` };
    }
  }
  const occasion = args.occasion;
  if (
    typeof occasion !== "string" ||
    !(CREATE_EVENT_TYPES as readonly string[]).includes(occasion)
  ) {
    return { ok: false, error: "occasion must be one of the listed event types" };
  }
  const idempotencyKey = args.idempotencyKey;
  if (
    typeof idempotencyKey !== "string" ||
    !/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey)
  ) {
    return { ok: false, error: "idempotencyKey must be 16-128 chars of [A-Za-z0-9_-]" };
  }
  const date = typeof args.date === "string" ? args.date : "";
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!dateMatch) return { ok: false, error: "date must be YYYY-MM-DD" };
  const [, y, m, d] = dateMatch;
  const day = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (
    day.getUTCFullYear() !== Number(y) ||
    day.getUTCMonth() !== Number(m) - 1 ||
    day.getUTCDate() !== Number(d)
  ) {
    return { ok: false, error: "date is not a real calendar day" };
  }
  const time = args.time === undefined ? CREATE_DEFAULT_TIME : args.time;
  if (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return { ok: false, error: "time must be HH:mm (24h)" };
  }
  const when = new Date(`${date}T${time}:00`);
  if (Number.isNaN(when.getTime()) || when.getTime() < now.getTime()) {
    return { ok: false, error: "date and time must be in the future" };
  }
  if (when.getTime() - now.getTime() > 5 * 365.25 * 24 * 3600 * 1000) {
    return { ok: false, error: "date is too far ahead (over 5 years)" };
  }
  const title = args.title === undefined ? undefined : cleanString(args.title, 120);
  if (args.title !== undefined && title === undefined) {
    return { ok: false, error: "title must be 1-120 characters" };
  }
  let hosts: string[] | undefined;
  if (args.hosts !== undefined) {
    if (!Array.isArray(args.hosts) || args.hosts.length < 1 || args.hosts.length > 4) {
      return { ok: false, error: "hosts must be an array of 1-4 names" };
    }
    hosts = [];
    for (const host of args.hosts) {
      const name = cleanString(host, 60);
      if (name === undefined) return { ok: false, error: "each host name must be 1-60 characters" };
      hosts.push(name);
    }
  }
  if (title === undefined && hosts === undefined) {
    return { ok: false, error: "give a title or the hosts' names" };
  }
  const venueText =
    args.venueText === undefined ? undefined : cleanString(args.venueText, 120);
  if (args.venueText !== undefined && venueText === undefined) {
    return { ok: false, error: "venueText must be 1-120 characters" };
  }
  const hallId = args.hallId === undefined ? undefined : cleanString(args.hallId, 128);
  if (args.hallId !== undefined && hallId === undefined) {
    return { ok: false, error: "hallId must be 1-128 characters" };
  }
  if (args.language !== undefined && args.language !== "en" && args.language !== "ar") {
    return { ok: false, error: 'language must be "en" or "ar"' };
  }
  if (
    args.guestCount !== undefined &&
    (typeof args.guestCount !== "number" ||
      !Number.isInteger(args.guestCount) ||
      args.guestCount < 1 ||
      args.guestCount > 1000)
  ) {
    return { ok: false, error: "guestCount must be an integer 1-1000" };
  }
  if (
    args.linkMode !== undefined &&
    args.linkMode !== "private" &&
    args.linkMode !== "general"
  ) {
    return { ok: false, error: 'linkMode must be "private" or "general"' };
  }
  let modules: McpCreateModules | undefined;
  if (args.modules !== undefined) {
    if (!isObject(args.modules)) return { ok: false, error: "modules must be an object" };
    modules = {};
    for (const [key, value] of Object.entries(args.modules)) {
      if (!MODULE_KEYS.has(key)) return { ok: false, error: `unknown module "${key}"` };
      if (typeof value !== "boolean") return { ok: false, error: `module "${key}" must be true or false` };
      modules[key as keyof McpCreateModules] = value;
    }
  }
  // An explicit hall/seating opt-in needs a real saved hall: the
  // draft must not silently drop a capability the user asked for,
  // and free-text venueText is display text, not a hall identity.
  if ((modules?.hall === true || modules?.seating === true) && hallId === undefined) {
    return {
      ok: false,
      error: "hall/seating needs hallId from list_halls; venueText alone cannot provide a hall",
    };
  }
  if (modules?.seating === true && modules?.hall === false) {
    return { ok: false, error: "seating requires the hall module" };
  }
  return {
    ok: true,
    value: {
      occasion: occasion as AiCreateEventType,
      ...(title !== undefined ? { title } : {}),
      ...(hosts !== undefined ? { hosts } : {}),
      date,
      ...(args.time !== undefined ? { time } : {}),
      ...(venueText !== undefined ? { venueText } : {}),
      ...(hallId !== undefined ? { hallId } : {}),
      ...(args.language !== undefined ? { language: args.language as "en" | "ar" } : {}),
      ...(args.guestCount !== undefined ? { guestCount: args.guestCount as number } : {}),
      ...(args.linkMode !== undefined
        ? { linkMode: args.linkMode as "private" | "general" }
        : {}),
      ...(modules !== undefined ? { modules } : {}),
      idempotencyKey,
    },
  };
}

/** Map validated input to the draft proposal. Pure; creates nothing. */
export function mapCreateInvitationToDraft(
  input: McpCreateInvitationInput,
): McpInvitationDraftProposal {
  const preset = PERSONA_DEFAULTS[input.occasion];
  const language = input.language ?? "en";
  const assumptions: string[] = [];
  const hall = input.modules?.hall ?? (input.hallId !== undefined ? true : preset.hall);
  const seatingWanted = input.modules?.seating ?? preset.seating;
  const mealsOn = input.modules?.meals ?? preset.meals;
  const qr = input.modules?.qr ?? preset.doorMode === "qr";
  const hasHall = hall && input.hallId !== undefined;
  if (hall && !hasHall) {
    assumptions.push("No hall chosen yet — pick one of your halls when you review the draft.");
  }
  const seating = hasHall && seatingWanted;
  if (input.time === undefined) assumptions.push(`Time assumed ${CREATE_DEFAULT_TIME}.`);
  if (input.guestCount === undefined) assumptions.push("Guest count assumed 100.");
  if (mealsOn && input.modules?.meals === undefined) {
    assumptions.push("Two standard meals assumed.");
  }
  const name = input.title ?? (input.hosts ?? []).join(" & ");
  return {
    status: "draft",
    language,
    venueText: input.venueText ?? null,
    modules: { hall: hasHall, seating, meals: mealsOn, qr },
    assumptions,
    agentMayPublish: false,
    agentMaySend: false,
    name,
    nameAssumed: input.title === undefined,
    date: `${input.date}T${input.time ?? CREATE_DEFAULT_TIME}:00`,
    timeAssumed: input.time === undefined,
    venueId: hasHall ? (input.hallId as string) : null,
    venueName: input.venueText ?? null,
    venueAssumed: false,
    seating: seating ? "round" : null,
    guestCount: input.guestCount ?? 100,
    countExact: input.guestCount !== undefined,
    meals: mealsOn ? "two" : "none",
    mealNames: mealsOn ? [...CREATE_DEFAULT_MEALS] : [],
    mealNamesAr: mealsOn ? [...CREATE_DEFAULT_MEAL_AR] : [],
    mealsAssumed: mealsOn && input.modules?.meals === undefined,
    linkMode: input.linkMode ?? preset.linkMode,
    doorMode: qr ? "qr" : "name-list",
    eventType: input.occasion,
    typeAssumed: false,
    templateId: null,
    seatingOff: !seating,
  };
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

/** Canonical fingerprint of the request (hash only — audit-safe). */
export function createInvitationFingerprint(input: McpCreateInvitationInput): string {
  const { idempotencyKey: _key, ...rest } = input;
  const canonical = JSON.stringify(sortKeys(rest));
  return createHash("sha256").update(canonical).digest("hex");
}

export interface McpDraftIdempotencyRecord {
  fingerprint: string;
  draft: McpInvitationDraftProposal;
}

/**
 * Idempotency store contract for the future executor. The durable
 * implementation owed at flip time is a DB table with
 * UNIQUE(subject, tool, idempotency_key) — the agent-store
 * precedent — written in the same transaction as the draft. The
 * in-memory reference below exists so the replay/conflict
 * semantics are testable now; it persists nothing.
 */
export interface McpDraftIdempotencyStore {
  get(subject: string, key: string): McpDraftIdempotencyRecord | undefined;
  put(subject: string, key: string, record: McpDraftIdempotencyRecord): void;
}

export function createInMemoryDraftIdempotencyStore(): McpDraftIdempotencyStore {
  const rows = new Map<string, McpDraftIdempotencyRecord>();
  const id = (subject: string, key: string) => `${subject}\0${MCP_CREATE_TOOL_NAME}\0${key}`;
  return {
    get: (subject, key) => rows.get(id(subject, key)),
    put: (subject, key, record) => {
      rows.set(id(subject, key), record);
    },
  };
}

export type McpCreateDraftPlan =
  | { ok: true; replayed: boolean; draft: McpInvitationDraftProposal }
  | { ok: false; error: string; code: "invalid-arguments" | "idempotency-conflict" | "subject-missing" };

/**
 * Pure handler: validate → idempotency check → draft proposal.
 * `subject` comes from the validated token claims, never from
 * arguments. Execution (actually creating the draft row) is the
 * gated executor slice; protocol.ts refuses the call today.
 */
export function planCreateInvitationDraft(input: {
  subject: string;
  arguments: unknown;
  store: McpDraftIdempotencyStore;
  now?: Date;
}): McpCreateDraftPlan {
  if (typeof input.subject !== "string" || input.subject.trim() === "") {
    return { ok: false, error: "token subject is required", code: "subject-missing" };
  }
  const check = validateCreateInvitationArguments(input.arguments, input.now);
  if (!check.ok) return { ok: false, error: check.error, code: "invalid-arguments" };
  const fingerprint = createInvitationFingerprint(check.value);
  const existing = input.store.get(input.subject, check.value.idempotencyKey);
  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      return {
        ok: false,
        error: "idempotencyKey was already used with different arguments",
        code: "idempotency-conflict",
      };
    }
    return { ok: true, replayed: true, draft: existing.draft };
  }
  const draft = mapCreateInvitationToDraft(check.value);
  input.store.put(input.subject, check.value.idempotencyKey, { fingerprint, draft });
  return { ok: true, replayed: false, draft };
}
