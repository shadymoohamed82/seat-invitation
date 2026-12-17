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
// Seating feature (row 3, feature boundaries): moved verbatim from
// src/lib/vision.ts — the "draw from photo" engine belongs to
// seating. Layout generation + venue parsing already live in shared
// (Builder 2, (e)/(f) — D-3B2-1/D-3B2-2); the layout.ts import stays
// on the legacy lib path until Builder 3 moves it. The provider
// contract already lives in shared (@/lib/shared/vision-provider,
// B1). This file exports ONLY the engine — never the contract.
import { MAX_LONG_TABLES, validateCustomLayout } from "@/lib/shared/layout-generation";
import { longTableHeightPct, tableFootprint } from "@/lib/shared/layout-check";
import type { HallFeature, TableSpec } from "@/lib/types";
import type { HallSpec } from "@/lib/shared/venue-parsing";
// B1 (row 3): the provider contract lives in shared
// (src/lib/shared/vision-provider.ts) — the Gemini client there
// implements it, so it cannot live in this file once it moves into
// the seating feature (shared must never import a feature, R5).
import {
  VISION_TIMEOUT_MS,
  VisionError,
  type VisionConfidence,
  type VisionLayout,
  type VisionProvider,
  type VisionTable,
} from "@/lib/shared/vision-provider";

export async function withVisionTimeout<T>(work: Promise<T>, timeoutMs = VISION_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new VisionError(
                "TIMEOUT",
                "Photo reading took too long — pick the hall shape yourself.",
              ),
            ),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Where a vision table lands on the 100×128 plan, by its plain-word
 * position. Nine zones, one table per zone per call — a second table
 * in the same zone steps down one row inside the zone, so a dense
 * photo never stacks two tables on one spot. The grid is coarse on
 * purpose: the host corrects exact spots with the tap editor, and
 * the checkLayout gate refuses anything that overlaps.
 *
 * v2.28 — the old rule stepped a second table in a zone down by a
 * FIXED 12%: a 10-seat long table's footprint is ~21% tall, so two
 * long tables in one zone overlapped by ~10% and the gate refused
 * the whole photo (Shady's hall: "T-01 overlaps T-03 by 10.3% ×
 * 4.7%"). Placement is now footprint-aware: tables are grouped by
 * column (left/centre/right), ordered front-to-back inside it, and
 * stacked from just below the stage with each table's OWN footprint
 * height + a shared-out gap. A column of four 8-seat long tables
 * fits with a 1.7% gap; a column of four 10-seat ones does not fit
 * at all, and the gate refuses it with the reason instead of a
 * squeezed map. The zone words survive only as the ORDER inside a
 * column — a "back-left" table still lands behind a "front-left"
 * one — and the final labels run in reading order (front to back,
 * left to right), so T-01 is the front-left table, not the first
 * table the model happened to list.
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
const ZONE_ROW: Record<VisionTable["position"], number> = {
  "front-left": 0,
  "front-centre": 0,
  "front-right": 0,
  "middle-left": 1,
  "middle-centre": 1,
  "middle-right": 1,
  "back-left": 2,
  "back-centre": 2,
  "back-right": 2,
};

/**
 * Clamp a counted seat number to the kind's limits — the SAME limits
 * the editor enforces. A model that counts 4 chairs on a long table
 * (Shady's photo: one long table with 4 chairs) does not get to
 * store a 4-seat long table: the count is raised to the minimum and
 * the change is reported (as `changedFrom`), so the host checks it
 * instead of finding a broken table.
 */
export function clampVisionSeats(
  kind: VisionTable["kind"],
  seats: number,
): { seats: number; changedFrom: number | null } {
  // `shown` is the count the model actually reported, kept for the
  // warning: capping it to 20 first made a 22-chair long table
  // clamp to 20 with changedFrom null — a silent change. A
  // missing/non-positive count defaults to 10 and is reported as
  // shown 0, never presented as a count the model made.
  const shown = Number.isFinite(seats) ? Math.floor(seats) : 0;
  const raw = shown > 0 ? shown : 10;
  const changed = (clamped: number) => ({
    seats: clamped,
    changedFrom: clamped !== shown ? shown : null,
  });
  if (kind === "long") {
    // Long tables seat both sides — an odd count rounds down, never
    // to zero — and the floor is 8 (the editor's minimum; see
    // TABLE_SEAT_LIMITS in layout.ts for why it is 8 and not 10).
    const even = raw % 2 !== 0 ? Math.max(2, raw - 1) : raw;
    return changed(Math.max(8, Math.min(20, even)));
  }
  if (kind === "row") {
    return changed(Math.max(4, Math.min(20, raw)));
  }
  // v2.28: oval caps at 10 (TABLE_SEAT_LIMITS) — 11+ seats
  // squeeze the ellipse ends below the dot-gap rule at phone
  // widths, so the model seeing 12 chairs on an oval gets 10.
  const limits =
    kind === "square"
      ? { min: 4, max: 8 }
      : kind === "oval"
        ? { min: 6, max: 10 }
        : { min: 6, max: 12 };
  return changed(Math.max(limits.min, Math.min(limits.max, raw)));
}

/** The warning line for a clamped count, once the label is known. */
export function visionClampWarning(
  label: string,
  kind: VisionTable["kind"],
  from: number,
  to: number,
): string {
  const range =
    kind === "long"
      ? "8 to 20"
      : kind === "row"
        ? "4 to 20"
        : kind === "square"
          ? "4 to 8"
          : kind === "oval"
            ? "6 to 10"
            : "6 to 12";
  const noun =
    kind === "long"
      ? "long tables"
      : kind === "row"
        ? "a row"
        : kind === "square"
          ? "square tables"
          : kind === "oval"
            ? "oval tables"
            : "round tables";
  return `${label} showed ${from} chairs — ${noun} hold ${range}, so we set ${to}. Check this one.`;
}

/**
 * Vision count clamp (full-team round, Phase 2, feature #1) — never
 * suggest more long tables than the hall can hold.
 *
 * The photo can show MORE long tables than the editor/generator
 * allow: Shady's photo has 8 long tables in the room and vision
 * said 10. The 10-table suggestion passes the checkLayout gate —
 * long tables are narrow, so the placer stacks them cleanly — while
 * the editor/generator refuse anything above MAX_LONG_TABLES (8).
 * Without this clamp the host could book guests onto tables that do
 * not exist in the room.
 *
 * The other kinds need no clamp (proven by probe, see
 * tests/vision-count-clamp.test.ts): round/square/oval above their
 * ceilings (30/30/15) are refused by the gate itself ("Table T-16
 * sits outside the hall"), and rows fail closed on overlap — only
 * long tables slip through the gate, so only longs are clamped.
 *
 * Which tables are kept: the clearest first (confidence clear >
 * partial > guessed), VIP tables before non-VIP at the same
 * confidence (a VIP table the model saw is a real table the host
 * cares about), then the model's listing order. The dropped tables
 * are named by position + confidence in the warning — never dropped
 * silently — and the warning points at the editor for a genuinely
 * larger room, instead of pretending 8 is the room.
 */
const CONFIDENCE_RANK: Record<VisionConfidence, number> = {
  clear: 0,
  partial: 1,
  guessed: 2,
};

export function clampVisionLongTables(tables: VisionTable[]): {
  kept: VisionTable[];
  dropped: VisionTable[];
} {
  const longs = tables.filter((t) => t.kind === "long");
  if (longs.length <= MAX_LONG_TABLES) return { kept: tables, dropped: [] };
  const ranked = longs
    .map((vt, i) => ({ vt, i }))
    .sort((a, b) => {
      const c =
        CONFIDENCE_RANK[a.vt.confidence] - CONFIDENCE_RANK[b.vt.confidence];
      if (c !== 0) return c;
      if ((a.vt.vip ?? false) !== (b.vt.vip ?? false)) return a.vt.vip ? -1 : 1;
      return a.i - b.i;
    });
  const keepSet = new Set(ranked.slice(0, MAX_LONG_TABLES).map((r) => r.vt));
  // Kept tables stay in the model's original order — placement
  // sorts by column/row itself, so the clamp never reorders the map.
  const kept = tables.filter((t) => t.kind !== "long" || keepSet.has(t));
  const dropped = ranked
    .slice(MAX_LONG_TABLES)
    .sort((a, b) => a.i - b.i)
    .map((r) => r.vt);
  return { kept, dropped };
}

/** One dropped table, named so the host can match it to the photo. */
export function describeDroppedTable(vt: VisionTable): string {
  return `long table at ${vt.position} (${vt.confidence})`;
}

/** The count-clamp warning line for the review screen. */
export function visionCountClampWarning(
  shown: number,
  kept: number,
  dropped: VisionTable[],
): string {
  const droppedList = dropped.map(describeDroppedTable).join(", ");
  return (
    `Your photo showed ${shown} long tables — the hall holds at most ${MAX_LONG_TABLES}, ` +
    `so we kept the ${kept} clearest. Left out: ${droppedList}. ` +
    `If your hall really has more than ${MAX_LONG_TABLES}, add the rest in the editor. Check this one.`
  );
}

export function visionToSpec(layout: VisionLayout): {
  tables: TableSpec[];
  features: HallFeature[];
  /** Per-table source labels for the review screen. */
  sources: Array<{ label: string; source: "from your photo"; confidence: VisionConfidence; note?: string }>;
  /** Seat counts the clamping changed, as warning lines for the
   * review screen ("T-03 showed 4 chairs — …"). */
  adjustments: string[];
} {
  // Clamp every count first (a 4-seat long table never reaches the
  // placer), then place by column with each table's own footprint.
  // The count clamp runs first too: a photo showing more long
  // tables than the hall holds is cut to MAX_LONG_TABLES here, so
  // the placer, the labels and the spec all see the kept tables
  // only — the dropped ones survive solely as names in the warning.
  const { kept: keptTables, dropped: droppedTables } =
    clampVisionLongTables(layout.tables);
  const countWarning =
    droppedTables.length > 0
      ? visionCountClampWarning(
          layout.tables.filter((t) => t.kind === "long").length,
          MAX_LONG_TABLES,
          droppedTables,
        )
      : null;
  type Placed = {
    vt: VisionTable;
    seats: number;
    x: number;
    y: number;
    halfH: number;
  };
  const byColumn = new Map<number, Placed[]>();
  const changed = new Map<VisionTable, { from: number; seats: number }>();
  for (const vt of keptTables) {
    const { seats, changedFrom } = clampVisionSeats(vt.kind, vt.seats);
    if (changedFrom !== null) changed.set(vt, { from: changedFrom, seats });
    const x = ZONE_X[vt.position];
    const probe: TableSpec = {
      label: "T",
      kind: vt.kind,
      x,
      y: 50,
      vip: false,
      seats,
      ...(vt.kind === "long"
        ? {
            hPct: longTableHeightPct(seats),
            ...(vt.orientation === "horizontal" ? { orient: "h" as const } : {}),
          }
        : {}),
    };
    // Footprint half-height at the narrowest rendered width (256px,
    // where fixed-px seat dots loom largest) — the stacking pitch
    // is built from this, so a column can never overlap itself.
    const fp = tableFootprint(probe, 256);
    const halfH = (fp.y1 - fp.y0) / 2;
    const col = byColumn.get(x) ?? [];
    col.push({ vt, seats, x, y: 0, halfH });
    byColumn.set(x, col);
  }
  // Stack each column front-to-back. The gap is shared out across
  // the free band (stage to entrance): a sparse column spreads out,
  // a full one packs to a 0.5% minimum — and when even that does not
  // fit, the tables keep their stacked positions and the gate below
  // refuses the layout with the reason instead of a squeezed map.
  const placed: Placed[] = [];
  for (const col of byColumn.values()) {
    const sorted = [...col].sort((a, b) => {
      const ra = ZONE_ROW[a.vt.position];
      const rb = ZONE_ROW[b.vt.position];
      if (ra !== rb) return ra - rb;
      return layout.tables.indexOf(a.vt) - layout.tables.indexOf(b.vt);
    });
    const span = 94 - 9.5;
    const sumH = sorted.reduce((n, p) => n + 2 * p.halfH, 0);
    const gap =
      sorted.length > 1
        ? Math.max(0.5, (span - sumH) / (sorted.length - 1))
        : 0;
    let y = 9.5 + sorted[0].halfH;
    for (let k = 0; k < sorted.length; k++) {
      sorted[k].y = y;
      const next = sorted[k + 1];
      if (next) y += sorted[k].halfH + gap + next.halfH;
    }
    placed.push(...sorted);
  }
  // Reading order (front to back, left to right) decides the labels,
  // so T-01 is the front-left table whatever order the model listed.
  placed.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
  const tables: TableSpec[] = [];
  const sources: Array<{ label: string; source: "from your photo"; confidence: VisionConfidence; note?: string }> = [];
  const adjustments: string[] = [];
  // The count warning comes first: it is about the hall as a whole
  // ("your photo showed 10 long tables"), before the per-table seat
  // warnings below. It renders through the same warnings path on
  // the review screen (see suggestLayoutFromPhoto).
  if (countWarning) adjustments.push(countWarning);
  placed.forEach((p, i) => {
    const n = i + 1;
    const label = p.vt.kind === "row" ? String.fromCharCode(64 + n) : `T-${String(n).padStart(2, "0")}`;
    const change = changed.get(p.vt);
    if (change) {
      adjustments.push(visionClampWarning(label, p.vt.kind, change.from, change.seats));
    }
    tables.push({
      label,
      kind: p.vt.kind,
      x: p.x,
      // No clamp: a column that does not fit keeps its stacked
      // positions and the gate below refuses it with the reason.
      y: p.y,
      vip: p.vt.vip ?? false,
      seats: p.seats,
      // A long table's height follows its seat count — without this
      // the footprint defaults to the 20-seat height and a 12-seat
      // table would overlap the entrance.
      ...(p.vt.kind === "long"
        ? {
            hPct: longTableHeightPct(p.seats),
            ...(p.vt.orientation === "horizontal" ? { orient: "h" as const } : {}),
          }
        : {}),
    });
    sources.push({ label, source: "from your photo", confidence: p.vt.confidence, note: p.vt.note });
  });
  const features: HallFeature[] = [];
  if (layout.features.includes("stage")) features.push({ label: "STAGE", x0: 22, x1: 78, y0: 2, y1: 9 });
  if (layout.features.includes("screen")) features.push({ label: "SCREEN", x0: 35, x1: 65, y0: 2, y1: 5 });
  if (layout.features.includes("dance-floor")) features.push({ label: "DANCE FLOOR", x0: 37, x1: 63, y0: 35, y1: 65 });
  return { tables, features, sources, adjustments };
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
  const { tables, features, sources, adjustments } = visionToSpec(layout);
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
  const squares = tables.filter((t) => t.kind === "square");
  const ovals = tables.filter((t) => t.kind === "oval");
  const warnings: string[] = [];
  // v2.28: a degenerate read — one or two tables from a hall photo —
  // is warned, not silently served. Shady's photo came back as one
  // long table with 4 chairs: the map the host saw was a single
  // table in an empty room, with nothing saying the detection looked
  // wrong. The warning names the fix (the editor is one tap away on
  // the review screen) instead of leaving the host to wonder why
  // the hall is empty.
  if (tables.length <= 2) {
    warnings.push(
      tables.length === 1
        ? "Only one table came back from the photo — that looks wrong for a hall this size. Check the map below and fix it in the editor, or describe the hall instead."
        : `Only ${tables.length} tables came back from the photo — that looks low for a hall this size. Check the map below and fix it in the editor, or describe the hall instead.`,
    );
  }
  for (const a of adjustments) {
    warnings.push(a);
  }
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
      // Mixed round sizes (a photo of 10s and 8s) keep every seat
      // in the spec total via tableGroups — homogenising to the
      // first size made the spec seat a different number of
      // guests from the tables the host approved.
      ...(new Set(rounds.map((t) => t.seats)).size > 1
        ? {
            tableGroups: [...new Set(rounds.map((t) => t.seats))].map(
              (seats) => ({
                count: rounds.filter((t) => t.seats === seats).length,
                seats,
              }),
            ),
          }
        : {}),
      longTables: longs.length,
      seatsPerLong: longs[0]?.seats ?? 20,
      squareTables: squares.length,
      seatsPerSquare: squares[0]?.seats ?? 8,
      ovalTables: ovals.length,
      seatsPerOval: ovals[0]?.seats ?? 10,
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

