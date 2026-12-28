/**
 * AI-vision "draw from photo" (v2.6, P0-6). A host uploads ONE
 * hall photo; a pluggable vision provider returns a VisionLayout
 * (tables + features + per-table confidence + what the photo
 * could not show). The output is a SUGGESTION, never a fact:
 * visionToSpec() places it on the 100x128 plan, the same
 * checkLayout gate every generator passes runs on it, and the
 * review screen shows photo beside map with confidence/source
 * labels. Nothing goes live without host confirmation.
 * CREDENTIAL: no vision key is connected here; set GEMINI_API_KEY
 * (Gemini 2.5 Flash, ~$0.001/photo, free tier exists) on the
 * deployment or POST /api/venues/vision answers 503. Provider
 * contract lives in shared (@/lib/shared/vision-provider).
 */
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

/** Where a vision table lands on the 100x128 plan: three
 * columns, zone rows anchor y, footprint-aware stacking.
 * Coarse on purpose — the host corrects spots in the editor. */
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
 * Vision count clamp: never suggest more long tables than the
 * hall holds (MAX_LONG_TABLES). Long tables slip through the
 * overlap gate above the editor ceiling; other kinds are refused
 * by the gate itself (tests/vision-count-clamp.test.ts). Kept:
 * clearest first, VIP before non-VIP, then listing order.
 * Dropped tables are named in the warning, never silent.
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
  /** Seats of the matched head table, or null (none reported/matched). */
  headTableSeats: number | null;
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
    /** x was pulled toward the centre so the table fits the canvas. */
    centred: boolean;
    /** The head table the model reported as a feature, matched to
     * this (horizontal long) table — never invented, never doubled. */
    headTable: boolean;
  };
  // REC-3A: a reported head table matches the clearest horizontal
  // long table (VIP first). Without a match it is warned about
  // below, not drawn from nothing and not silently dropped.
  const headCandidate = layout.features.includes("head-table")
    ? keptTables
        .filter((t) => t.kind === "long" && t.orientation === "horizontal")
        .sort((a, b) =>
          CONFIDENCE_RANK[a.confidence] - CONFIDENCE_RANK[b.confidence] ||
          Number(b.vip ?? false) - Number(a.vip ?? false))[0]
    : undefined;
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
    // Widest footprint across the gate's rendered widths — seat
    // dots are fixed px with discrete size steps, so the narrowest
    // width is not always the widest footprint (REC-3A probe:
    // centred at 256px still hung off at 326px).
    const fps = [560, 358, 326, 256].map((w) => tableFootprint(probe, w));
    const halfH = Math.max(...fps.map((f) => (f.y1 - f.y0) / 2));
    // REC-3A: a side-to-side long table in a side column hung off
    // the canvas (x 24, half-width ~28) and the gate refused the
    // whole photo. Pull x into the canvas; the move is reported
    // per table below. Rows span the hall by definition — their
    // footprint ignores x, so they are never "centred".
    const halfW = Math.max(...fps.map((f) => (f.x1 - f.x0) / 2));
    const fittedX = vt.kind === "row"
      ? x
      : Math.min(Math.max(x, halfW + 0.1), 100 - halfW - 0.1);
    const col = byColumn.get(x) ?? [];
    col.push({
      vt, seats, x: fittedX, y: 0, halfH,
      centred: fittedX !== x, headTable: vt === headCandidate,
    });
    byColumn.set(x, col);
  }
  // Stack each column anchored to the reported zone row
  // (REC-3A): ideal y = zone band centre, clamped in-span;
  // forward pass enforces separation, backward pass pulls an
  // overrun inside. A column that cannot fit keeps stacked
  // positions and the gate refuses it with the reason.
  const placed: Placed[] = [];
  const ZONE_Y = [9.5 + 84.5 / 6, 51.75, 94 - 84.5 / 6];
  for (const col of byColumn.values()) {
    const sorted = [...col].sort((a, b) => {
      const ra = ZONE_ROW[a.vt.position];
      const rb = ZONE_ROW[b.vt.position];
      if (ra !== rb) return ra - rb;
      return layout.tables.indexOf(a.vt) - layout.tables.indexOf(b.vt);
    });
    const span = 94 - 9.5;
    const sumH = sorted.reduce((n, p) => n + 2 * p.halfH, 0);
    if (sumH + 0.5 * (sorted.length - 1) > span) {
      const gap = sorted.length > 1
        ? Math.max(0.5, (span - sumH) / (sorted.length - 1))
        : 0;
      let y = 9.5 + sorted[0].halfH;
      for (let k = 0; k < sorted.length; k++) {
        sorted[k].y = y;
        const next = sorted[k + 1];
        if (next) y += sorted[k].halfH + gap + next.halfH;
      }
    } else {
      for (const p of sorted) {
        p.y = Math.min(
          Math.max(ZONE_Y[ZONE_ROW[p.vt.position]], 9.5 + p.halfH),
          94 - p.halfH,
        );
      }
      for (let k = 1; k < sorted.length; k++) {
        const minY = sorted[k - 1].y + sorted[k - 1].halfH + 0.5 + sorted[k].halfH;
        if (sorted[k].y < minY) sorted[k].y = minY;
      }
      const last = sorted[sorted.length - 1];
      if (last.y > 94 - last.halfH) last.y = 94 - last.halfH;
      for (let k = sorted.length - 2; k >= 0; k--) {
        const maxY = sorted[k + 1].y - sorted[k + 1].halfH - 0.5 - sorted[k].halfH;
        if (sorted[k].y > maxY) sorted[k].y = maxY;
      }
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
  if (layout.features.includes("head-table") && !headCandidate) {
    adjustments.push(
      "The photo showed a head table, but no side-to-side long table matched it — add it in the editor. Check this one.",
    );
  }
  // Row labels count rows only and stay letters past Z (A…Z, AA,
  // AB — REC-3A: the old overall-index label ran into "[\\]^").
  let rowCount = 0;
  const rowLabel = () => {
    let n = ++rowCount;
    let s = "";
    while (n > 0) {
      s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  };
  placed.forEach((p, i) => {
    const n = i + 1;
    const label = p.vt.kind === "row" ? rowLabel() : `T-${String(n).padStart(2, "0")}`;
    const change = changed.get(p.vt);
    if (change) {
      adjustments.push(visionClampWarning(label, p.vt.kind, change.from, change.seats));
    }
    if (p.centred) {
      adjustments.push(
        `${label} runs side to side, so we moved it toward the centre to fit the hall. Check this one.`,
      );
    }
    tables.push({
      label,
      kind: p.vt.kind,
      x: p.x,
      // No clamp: a column that does not fit keeps its stacked
      // positions and the gate below refuses it with the reason.
      y: p.y,
      vip: p.headTable ? true : (p.vt.vip ?? false),
      ...(p.headTable ? { displayName: "Head Table" } : {}),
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
  if (layout.features.includes("dance-floor")) {
    // REC-3A: the dance-floor rect is our assumed centre, not a
    // measured one. When the placed tables cover it, the floor
    // follows the tables (the updateCustomVenueLayout rule) and
    // is omitted with a warning — the old gate refused the whole
    // photo for overlapping a rectangle we invented.
    const dance: HallFeature = { label: "DANCE FLOOR", x0: 37, x1: 63, y0: 35, y1: 65 };
    const covered = tables.some((t) =>
      [560, 358, 326, 256].some((w) => {
        const fp = tableFootprint(t, w);
        return fp.x0 < dance.x1 && fp.x1 > dance.x0 && fp.y0 < dance.y1 && fp.y1 > dance.y0;
      }),
    );
    if (covered) {
      adjustments.push(
        "The photo showed a dance floor, but the tables cover the middle of the hall, so we left the dance floor out. Check this one.",
      );
    } else {
      features.push(dance);
    }
  }
  const head = placed.find((p) => p.headTable);
  return {
    tables, features, sources, adjustments,
    headTableSeats: head ? head.seats : null,
  };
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
  const { tables, features, sources, adjustments, headTableSeats } =
    visionToSpec(layout);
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
  // The matched head table is the spec's headTable, not one of the
  // longTables — counting it in both would redraw it twice.
  const longs = tables.filter(
    (t) => t.kind === "long" && t.displayName !== "Head Table",
  );
  const squares = tables.filter((t) => t.kind === "square");
  const ovals = tables.filter((t) => t.kind === "oval");
  const rowTables = tables.filter((t) => t.kind === "row");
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
  // REC-3A: the spec carries mixed sizes for rounds only
  // (tableGroups). Mixed long/square/oval sizes homogenise to the
  // first size in the spec — probed at 76 spec seats vs 56 drawn,
  // silently. The drawn tables stay exact; the loss is named.
  const mixedKinds = (
    [["long", longs], ["square", squares], ["oval", ovals]] as const
  ).filter(([, list]) => new Set(list.map((t) => t.seats)).size > 1);
  if (mixedKinds.length > 0) {
    const drawn = tables.reduce((n, t) => n + t.seats, 0);
    warnings.push(
      `Your photo showed mixed ${mixedKinds.map(([k]) => k).join(", ")} table sizes — the map below keeps every table exact (${drawn} seats), but the counts beside it use one size per shape. Check this one.`,
    );
  }
  if (rowTables.length > 0) {
    const rowSeats = rowTables.reduce((n, t) => n + t.seats, 0);
    warnings.push(
      `Your photo showed ${rowTables.length} rows of seats (${rowSeats} seats) — the map below keeps them exact, but the counts beside it do not include rows. Check this one.`,
    );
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
      ...(headTableSeats !== null
        ? { headTable: true, headTableSeats }
        : {}),
      squareTables: squares.length,
      seatsPerSquare: squares[0]?.seats ?? 8,
      ovalTables: ovals.length,
      seatsPerOval: ovals[0]?.seats ?? 10,
      vipTables: tables.filter((t) => t.vip).length,
      // The floor that survived placement, not the one reported:
      // a covered floor was omitted above and must not redraw.
      danceFloor: features.some((f) => f.label === "DANCE FLOOR"),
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

