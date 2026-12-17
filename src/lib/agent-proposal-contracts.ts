/**
 * Proposal-tool input contracts — one validator per proposal,
 * shared by the agent runtime tools (agent-proposal-tools.ts)
 * and the MCP write manifest (src/lib/mcp/proposal-tools.ts), so
 * the two surfaces can never drift into accepting different
 * shapes for the same proposal. Pure leaf: no DB, no model.
 *
 * Every contract is exact-keys: an agent cannot smuggle an
 * apply/publish/send/guest field past validation, because there
 * is no such field to smuggle into — unknown keys refuse.
 */
import type {
  DesignMotif, DesignOccasion, Formality, PaletteMood,
} from "./agent-design";
import { MAX_VENUE_DESCRIPTION_CHARS } from "./shared/venue-parsing";

export const DESIGN_OCCASIONS: readonly DesignOccasion[] = [
  "wedding", "engagement", "katb-kitab", "henna", "birthday",
  "graduation", "baby", "conference", "company", "other",
];
export const DESIGN_MOODS: readonly PaletteMood[] = [
  "warm", "cool", "garden", "night", "minimal", "romantic",
];
export const DESIGN_FORMALITIES: readonly Formality[] = [
  "formal", "relaxed", "playful",
];
export const DESIGN_MOTIFS: readonly DesignMotif[] = [
  "arch", "botanical", "line", "winter", "arch-window",
  "foil-frame", "marginalia", "double-frame",
];

export interface DesignProposalInput {
  eventId: string;
  occasion?: DesignOccasion;
  mood?: PaletteMood;
  formality?: Formality;
  motif?: DesignMotif;
  currentDesignId?: string;
  count?: 2 | 3;
}

export interface VenueSpecInput {
  roundTables: number;
  seatsPerRound: number;
  longTables: number;
  seatsPerLong: number;
  vipTables: number;
  danceFloor: boolean;
  squareTables?: number;
  seatsPerSquare?: number;
  ovalTables?: number;
  seatsPerOval?: number;
  headTable?: boolean;
  headTableSeats?: number;
  screen?: boolean;
  auctionArea?: boolean;
}

export interface VenueLayoutProposalInput {
  eventId: string;
  /** Host's own words, parsed deterministically — never modelled. */
  description?: string;
  spec?: VenueSpecInput;
}

export interface SeatingProposalInput {
  eventId: string;
}

const MAX_ID = 128;

function plainObject(
  input: unknown,
): Record<string, unknown> | null {
  return input !== null && typeof input === "object"
    && !Array.isArray(input)
    ? input as Record<string, unknown> : null;
}

/** Exact keys, some optional. Returns the object or an error. */
export function exactProposalKeys(
  input: unknown,
  required: readonly string[],
  optional: readonly string[] = [],
): Record<string, unknown> | string {
  const obj = plainObject(input);
  if (!obj) return "input must be an object";
  const allowed = new Set([...required, ...optional]);
  const extra = Object.keys(obj).filter((k) => !allowed.has(k));
  if (extra.length > 0) return `unexpected field: ${extra[0]}`;
  const missing = required.filter((k) => !(k in obj));
  if (missing.length > 0) return `missing field: ${missing[0]}`;
  return obj;
}

export function validProposalId(value: unknown): value is string {
  return typeof value === "string"
    && value.trim().length > 0 && value.length <= MAX_ID;
}

function enumField<T extends string>(
  obj: Record<string, unknown>, key: string,
  values: readonly T[],
): string | null {
  const value = obj[key];
  if (value === undefined) return null;
  return typeof value === "string"
    && (values as readonly string[]).includes(value)
    ? null : `${key} must be one of: ${values.join(", ")}`;
}

export function validateDesignProposalInput(
  input: unknown,
): string | null {
  const obj = exactProposalKeys(input, ["eventId"], [
    "occasion", "mood", "formality", "motif", "currentDesignId",
    "count",
  ]);
  if (typeof obj === "string") return obj;
  if (!validProposalId(obj.eventId)) return "eventId is required";
  for (const [key, values] of [
    ["occasion", DESIGN_OCCASIONS], ["mood", DESIGN_MOODS],
    ["formality", DESIGN_FORMALITIES], ["motif", DESIGN_MOTIFS],
  ] as const) {
    const err = enumField(obj, key, values);
    if (err) return err;
  }
  if (obj.currentDesignId !== undefined
    && !validProposalId(obj.currentDesignId)) {
    return "currentDesignId must be a design id";
  }
  if (obj.count !== undefined && obj.count !== 2 && obj.count !== 3) {
    return "count must be 2 or 3";
  }
  return null;
}

const SPEC_INT_RANGES: Record<string, [number, number]> = {
  roundTables: [0, 30], seatsPerRound: [2, 20],
  longTables: [0, 8], seatsPerLong: [2, 40],
  vipTables: [0, 30], squareTables: [0, 30],
  seatsPerSquare: [2, 20], ovalTables: [0, 30],
  seatsPerOval: [2, 20], headTableSeats: [2, 40],
};
const SPEC_REQUIRED = [
  "roundTables", "seatsPerRound", "longTables", "seatsPerLong",
  "vipTables", "danceFloor",
] as const;
const SPEC_OPTIONAL = [
  "squareTables", "seatsPerSquare", "ovalTables", "seatsPerOval",
  "headTable", "headTableSeats", "screen", "auctionArea",
] as const;

export function validateVenueSpecInput(input: unknown): string | null {
  const obj = exactProposalKeys(input, SPEC_REQUIRED, SPEC_OPTIONAL);
  if (typeof obj === "string") return obj;
  for (const [key, [min, max]] of Object.entries(SPEC_INT_RANGES)) {
    const value = obj[key];
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isInteger(value)
      || value < min || value > max) {
      return `${key} must be an integer ${min}-${max}`;
    }
  }
  for (const key of ["danceFloor", "headTable", "screen", "auctionArea"]) {
    if (obj[key] !== undefined && typeof obj[key] !== "boolean") {
      return `${key} must be true or false`;
    }
  }
  const tables = ["roundTables", "longTables", "squareTables",
    "ovalTables"].reduce(
    (sum, k) => sum + (typeof obj[k] === "number" ? obj[k] : 0), 0);
  if (tables === 0 && obj.headTable !== true) {
    return "spec must describe at least one table";
  }
  return null;
}

export function validateVenueLayoutProposalInput(
  input: unknown,
): string | null {
  const obj = exactProposalKeys(
    input, ["eventId"], ["description", "spec"]);
  if (typeof obj === "string") return obj;
  if (!validProposalId(obj.eventId)) return "eventId is required";
  const hasDescription = obj.description !== undefined;
  const hasSpec = obj.spec !== undefined;
  if (hasDescription === hasSpec) {
    return "give exactly one of description or spec";
  }
  if (hasDescription) {
    const text = obj.description;
    if (typeof text !== "string" || !text.trim()
      || text.length > MAX_VENUE_DESCRIPTION_CHARS) {
      return `description must be 1-${MAX_VENUE_DESCRIPTION_CHARS} characters`;
    }
    return null;
  }
  return validateVenueSpecInput(obj.spec);
}

export function validateSeatingProposalInput(
  input: unknown,
): string | null {
  const obj = exactProposalKeys(input, ["eventId"]);
  if (typeof obj === "string") return obj;
  return validProposalId(obj.eventId) ? null : "eventId is required";
}

/** Event-type label -> design occasion (vocabulary, not capability). */
export function designOccasionForEventType(
  eventType: string | null | undefined,
): DesignOccasion {
  switch (eventType) {
    case "wedding": return "wedding";
    case "engagement": return "engagement";
    case "katb-kitab": return "katb-kitab";
    case "henna": return "henna";
    case "birthday": return "birthday";
    case "graduation": return "graduation";
    case "baby-shower": return "baby";
    case "conference": return "conference";
    case "annual-dinner": return "company";
    default: return "other";
  }
}
