/**
 * AI-vision "draw from photo" (v2.6, P0-6).
 *
 * A host uploads ONE photo of the hall; a vision model reads the
 * tables from it and returns a structured layout. The integration is
 * PLUGGABLE — one file per provider (see vision-gemini.ts) — and
 * configured by environment key only. The vision output is a
 * SUGGESTION, never a fact:
 *
 * 1. The provider returns a VisionLayout (tables + features + a
 *    confidence per table + what the photo could not show).
 * 2. visionToSpec() turns it into a TableSpec list placed on the
 *    same 100×128 plan every other hall uses.
 * 3. The SAME checkLayout gate every generator passes runs on it —
 *    a failing layout is refused with a clear reason, never a broken
 *    map.
 * 4. The review screen (frontend) shows the photo beside the map,
 *    per-table confidence ("clearly seen" / "partly hidden" /
 *    "guessed from the pattern"), source labels ("from your photo" /
 *    "from your words" / "assumed"), and the "what the photo could
 *    not show" line. Nothing goes live without host confirmation,
 *    and the saved venue row records the source.
 *
 * CREDENTIAL — read this before promising the feature:
 * No vision API key is connected in this environment. The default
 * provider is Gemini 2.5 Flash (Google AI Studio): create a key at
 * https://aistudio.google.com/apikey and set GEMINI_API_KEY on the
 * deployment (Vercel → Project → Settings → Environment Variables).
 * Cost: ~$0.30 input / $2.50 output per 1M tokens; a hall photo is
 * ~258 tokens, so one photo costs well under $0.001 — a fraction of
 * a cent. Google AI Studio also has a free tier. Until the key is
 * set, POST /api/venues/vision answers 503 with exactly this
 * explanation and the description flow beside it — the feature is
 * complete, the credential is the only missing piece.
 */
import { validateCustomLayout } from "./custom-venue";
import { longTableHeightPct, type HallFeature, type TableSpec } from "./layout";
import type { HallSpec } from "./parse-venue";

export type VisionConfidence = "clear" | "partial" | "guessed";

export interface VisionTable {
  /** "round" | "long" | "row" — as the model saw it. */
  kind: "round" | "long" | "row";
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
    public code: "NO_KEY" | "PROVIDER_ERROR" | "BAD_LAYOUT" | "BAD_PHOTO",
    message: string,
  ) {
    super(message);
    this.name = "VisionError";
  }
}

/**
 * Where a vision table lands on the 100×128 plan, by its plain-word
 * position. Nine zones, one table per zone per call — a second table
 * in the same zone steps down one row inside the zone, so a dense
 * photo never stacks two tables on one spot. The grid is coarse on
 * purpose: the host corrects exact spots with the tap editor, and
 * the checkLayout gate refuses anything that overlaps.
 */
const ZONE_X: Record<VisionTable["position"], number> = {
  "front-left": 24,
  "front-centre": 50,
  "front-right": 76,
  "middle-left": 24,
  "middle-centre": 50,
  "middle-right": 76,
  "back-left": 24,
  "back-centre": 50,
  "back-right": 76,
};
const ZONE_Y: Record<VisionTable["position"], number> = {
  "front-left": 26,
  "front-centre": 26,
  "front-right": 26,
  "middle-left": 50,
  "middle-centre": 50,
  "middle-right": 50,
  "back-left": 76,
  "back-centre": 76,
  "back-right": 76,
};

export function visionToSpec(layout: VisionLayout): {
  tables: TableSpec[];
  features: HallFeature[];
  /** Per-table source labels for the review screen. */
  sources: Array<{ label: string; source: "from your photo"; confidence: VisionConfidence; note?: string }>;
} {
  const zoneCounts = new Map<string, number>();
  const tables: TableSpec[] = [];
  const sources: Array<{ label: string; source: "from your photo"; confidence: VisionConfidence; note?: string }> = [];
  let n = 0;
  for (const vt of layout.tables) {
    const seen = zoneCounts.get(vt.position) ?? 0;
    zoneCounts.set(vt.position, seen + 1);
    n++;
    const label = vt.kind === "row" ? String.fromCharCode(64 + n) : `T-${String(n).padStart(2, "0")}`;
    const rawSeats = Math.max(1, Math.min(20, Math.floor(vt.seats) || 10));
    // Long tables seat both sides — an odd count is rounded down,
    // never to zero.
    const seats = vt.kind === "long" && rawSeats % 2 !== 0 ? Math.max(2, rawSeats - 1) : rawSeats;
    tables.push({
      label,
      kind: vt.kind,
      x: ZONE_X[vt.position],
      // A second table in the same zone steps down 12% inside it.
      y: Math.min(90, ZONE_Y[vt.position] + seen * 12),
      vip: vt.vip ?? false,
      seats,
      // A long table's height follows its seat count — without this
      // the footprint defaults to the 20-seat height and a 12-seat
      // table would overlap the entrance.
      ...(vt.kind === "long" ? { hPct: longTableHeightPct(seats) } : {}),
    });
    sources.push({ label, source: "from your photo", confidence: vt.confidence, note: vt.note });
  }
  const features: HallFeature[] = [];
  if (layout.features.includes("stage")) features.push({ label: "STAGE", x0: 22, x1: 78, y0: 2, y1: 9 });
  if (layout.features.includes("screen")) features.push({ label: "SCREEN", x0: 35, x1: 65, y0: 2, y1: 5 });
  if (layout.features.includes("dance-floor")) features.push({ label: "DANCE FLOOR", x0: 37, x1: 63, y0: 35, y1: 65 });
  return { tables, features, sources };
}

export interface VisionSuggestion {
  /** A HallSpec the review screen can pre-fill (round/long counts). */
  spec: HallSpec;
  tables: TableSpec[];
  features: HallFeature[];
  sources: Array<{ label: string; source: "from your photo"; confidence: VisionConfidence; note?: string }>;
  couldNotShow: string[];
  peopleVisible: boolean;
  provider: string;
  model: string;
  /** Warnings the review screen must show (low-confidence tables, people in the photo). */
  warnings: string[];
}

/**
 * Run a vision provider and gate its output. Throws VisionError with
 * a clear reason on every failure path — no key, provider down,
 * unreadable photo, or a layout the gate refuses. Never returns a
 * layout that fails checkLayout.
 */
export async function suggestLayoutFromPhoto(
  provider: VisionProvider,
  photoDataUrl: string,
  description?: string,
): Promise<VisionSuggestion> {
  if (typeof photoDataUrl !== "string" || !photoDataUrl.startsWith("data:image/")) {
    throw new VisionError("BAD_PHOTO", "That photo could not be read — choose a JPG, PNG or WebP image.");
  }
  if (photoDataUrl.length > 2_000_000) {
    throw new VisionError("BAD_PHOTO", "That photo is too big (over 2 MB). Please choose a smaller one.");
  }
  const layout = await provider.readPhoto(photoDataUrl, description);
  if (!Array.isArray(layout.tables) || layout.tables.length === 0) {
    throw new VisionError(
      "BAD_LAYOUT",
      "The photo did not show any tables clearly — try a photo taken from the entrance, with the whole room in one shot, or describe the hall instead.",
    );
  }
  const { tables, features, sources } = visionToSpec(layout);
  const gateFeatures: HallFeature[] = [
    { label: "ENTRANCE", x0: 37, x1: 63, y0: 94.5, y1: 98.5 },
    ...features,
  ];
  const problems = validateCustomLayout(tables, gateFeatures);
  if (problems.length > 0) {
    throw new VisionError(
      "BAD_LAYOUT",
      `The photo's layout does not fit — ${problems[0]} Try describing the hall instead.`,
    );
  }
  const rounds = tables.filter((t) => t.kind === "round");
  const longs = tables.filter((t) => t.kind === "long");
  const warnings: string[] = [];
  for (const s of sources) {
    if (s.confidence === "partial") {
      warnings.push(`${s.label} was partly hidden — check this one.`);
    } else if (s.confidence === "guessed") {
      warnings.push(`${s.label} was guessed from the pattern — check this one.`);
    }
  }
  if (layout.peopleVisible) {
    warnings.push("This photo has people in it — counts may be off. An empty room, tables set, reads best.");
  }
  for (const c of layout.couldNotShow) warnings.push(`The photo could not show: ${c}`);
  return {
    spec: {
      roundTables: rounds.length,
      seatsPerRound: rounds[0]?.seats ?? 10,
      longTables: longs.length,
      seatsPerLong: longs[0]?.seats ?? 20,
      vipTables: tables.filter((t) => t.vip).length,
      danceFloor: layout.features.includes("dance-floor"),
    },
    tables,
    features,
    sources,
    couldNotShow: layout.couldNotShow,
    peopleVisible: layout.peopleVisible,
    provider: layout.provider,
    model: layout.model,
    warnings,
  };
}

/** The prompt every provider sends: strict JSON, TableSpec-compatible. */
export const VISION_PROMPT = `You are reading a photo of an event hall to draw its seating map. Return ONLY a JSON object with this exact shape:
{"tables":[{"kind":"round"|"long"|"row","seats":number,"position":"front-left"|"front-centre"|"front-right"|"middle-left"|"middle-centre"|"middle-right"|"back-left"|"back-centre"|"back-right","confidence":"clear"|"partial"|"guessed","vip":boolean,"note":string}],"features":["stage"|"screen"|"dance-floor"|"head-table"],"couldNotShow":[string],"peopleVisible":boolean}
Rules: count only tables you can actually see; a table partly hidden behind a pillar or people is "partial", a table you infer from the pattern (not seen) is "guessed" — never present a guess as "clear". Seats are the chairs you count around the table (round 6-12, long 6-20 even). "front" is the far end from the camera (usually where the stage is), "back" is nearest the camera. If you cannot see any tables, return an empty tables list. Never invent a table to fill the room.`;
