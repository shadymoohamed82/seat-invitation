/**
 * Vision provider contract (feature boundaries, row 3, B1).
 *
 * Promoted from src/lib/vision.ts: the Gemini client in
 * src/lib/shared/vision-gemini.ts (shared since step 0e) implements
 * this contract, and the vision route + the new-event form read the
 * timeout from it — so the contract lives in shared, NOT in the
 * seating feature `vision.ts` moves to. A provider is any object
 * that reads a hall photo and returns a VisionLayout; the engine in
 * the seating feature (suggestLayoutFromPhoto) gates whatever a
 * provider returns. Nothing here knows about Gemini, the database,
 * or the seating engine — it is only the shapes the two sides agree
 * on, plus the error and the prompt every provider sends.
 *
 * Moved verbatim from vision.ts (VisionConfidence :40, VisionTable
 * :42, VisionLayout :63, VisionProvider :76, VisionError :82,
 * VISION_TIMEOUT_MS :102, VISION_PROMPT :562). VisionTable and
 * VisionConfidence move with VisionLayout because VisionLayout's
 * `tables` field IS VisionTable[] — leaving them behind would make
 * shared import a seating type (R5) or duplicate the shape.
 */
export type VisionConfidence = "clear" | "partial" | "guessed";

export interface VisionTable {
  /** "round" | "long" | "row" | "square" | "oval" — as the model saw it. */
  kind: "round" | "long" | "row" | "square" | "oval";
  /** Seats the model counted on this table. */
  seats: number;
  /** Where in the room, in plain words — the grid below places it. */
  position: "front-left" | "front-centre" | "front-right" | "middle-left" | "middle-centre" | "middle-right" | "back-left" | "back-centre" | "back-right";
  /** How sure the model is about THIS table. */
  confidence: VisionConfidence;
  /** VIP / head table, when the model saw it (crowns, head-table dress). */
  vip?: boolean;
  /** The model's own note ("partly behind a pillar"). */
  note?: string;
  /**
   * v2.28: which way a long table runs — front-to-back (vertical,
   * the photo hall) or side-to-side (horizontal, a banquet head
   * table). The model reports it; anything else stays vertical.
   */
  orientation?: "vertical" | "horizontal";
}

export interface VisionLayout {
  tables: VisionTable[];
  /** Features the model saw: stage, screen, dance floor, head table. */
  features: Array<"stage" | "screen" | "dance-floor" | "head-table">;
  /** What the photo could not show (seat counts on far tables, anything behind a pillar). */
  couldNotShow: string[];
  /** People visible in the photo — counts may be off. */
  peopleVisible: boolean;
  /** The provider + model that read the photo (traceability). */
  provider: string;
  model: string;
}

export interface VisionProvider {
  name: string;
  model: string;
  readPhoto(photoDataUrl: string, description?: string): Promise<VisionLayout>;
}

export class VisionError extends Error {
  constructor(
    public code: "NO_KEY" | "PROVIDER_ERROR" | "BAD_LAYOUT" | "BAD_PHOTO" | "TIMEOUT",
    message: string,
  ) {
    super(message);
    this.name = "VisionError";
  }
}

/**
 * L-07 (market readiness): the vision path NEVER hangs — every
 * layer bounds the "read photo" step at 30 seconds, with a clean
 * fallback to the manual shape pick. One constant, three layers:
 * the Gemini fetch aborts (vision-gemini.ts), the route races the
 * whole suggestion (below), and the client aborts its own fetch
 * (useNewEventForm.ts). A provider that ignores its signal still
 * loses the race here, and a server that never answers still loses
 * the race in the browser.
 */
export const VISION_TIMEOUT_MS = 30_000;

/** The prompt every provider sends: strict JSON, TableSpec-compatible. */
export const VISION_PROMPT = `You are reading a photo of an event hall to draw its seating map. Return ONLY a JSON object with this exact shape:
{"tables":[{"kind":"round"|"long"|"row"|"square"|"oval","seats":number,"position":"front-left"|"front-centre"|"front-right"|"middle-left"|"middle-centre"|"middle-right"|"back-left"|"back-centre"|"back-right","confidence":"clear"|"partial"|"guessed","vip":boolean,"note":string,"orientation":"vertical"|"horizontal"}],"features":["stage"|"screen"|"dance-floor"|"head-table"],"couldNotShow":[string],"peopleVisible":boolean}
Rules: count only tables you can actually see; a table partly hidden behind a pillar or people is "partial", a table you infer from the pattern (not seen) is "guessed" — never present a guess as "clear". Count EVERY table separately: a row of banquet tables is several tables, never one table — if long tables stand in two columns with a centre aisle, count each table in each column. Seats are the chairs you count around the table (round 6-12, long 8-20 even, square 4-8, oval 6-10, row 4-20). A long table that runs from the camera toward the stage is "vertical"; one that runs side to side is "horizontal" — report "orientation" for long tables. "front" is the far end from the camera (usually where the stage is), "back" is nearest the camera. If you cannot see any tables, return an empty tables list. Never invent a table to fill the room.`;
