"use client";

/**
 * Custom-venue correction editor — the host fixes small things on
 * the generated map. Tap a table (accent ring) and its size is the
 * one clear next step: Small/Medium/Large presets, a slider with
 * steppers, or the 44px corner handle on the map itself — all
 * snapped, all through src/lib/shared/table-resize (one size
 * truth; shrinking lowers seats only when chairs would squeeze).
 * Seats, then "More options" (VIP, exact move, row jump, delete).
 * Drag moves a table (snap 1%, <6px is still a tap). Every edit —
 * move, resize, seats, add, delete, reset — re-runs the overlap
 * gate; a change that would touch a neighbour is refused with a
 * plain reason and nothing is half-applied. Undo (button or
 * Ctrl/Cmd+Z) steps back one edit; a resize gesture is one step.
 * The editor edits a draft list of TableSpecs and hands it back
 * on Done; it never creates the event by itself.
 *
 * HOME (feature boundaries): stays in src/components — a client
 * component, so it cannot sit behind the seating server barrel.
 * Its seating values come from shared (layout-generation,
 * hall-geometry, table-resize, venue-parsing).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { SeatMap } from "@/components/SeatMap";
import { ErrorNotice, SansDigits } from "@/components/ui";
import { useLang } from "@/components/LanguageProvider";
import { formatSeatCount, formatTableCount } from "@/lib/i18n-client";
import { generateLayout, layoutTablesToPreview, nextFreeSlot, validateCustomLayout } from "@/lib/shared/layout-generation";
import { normalizeLayoutGeometry } from "@/lib/shared/layout-check";
import { TABLE_SEAT_LIMITS } from "@/lib/shared/hall-geometry";
import {
  activeSizePreset,
  comfortableMaxSeats,
  resizeTable,
  resizeTableByStep,
  resizeTableToPreset,
  tableSizeBounds,
  tableSizePct,
  type ResizeResult,
  type TableSizePreset,
} from "@/lib/shared/table-resize";
import type { TableKind } from "@/lib/types";
import type { HallSpec } from "@/lib/shared/venue-parsing";
import type { TableSpec } from "@/lib/types";
import type { TableWithSeats, VenueTheme } from "@/lib/types";

// v2.28: the editor's strings live in the dictionary (i18n.ts) —
// tableSquare/tableOval, editorSeatLimitsSquare/Oval,
// editorStepperRemoveSeat/AddSeat, editorDragHint, editorShape*,
// editorForm* — so the seat-limit numbers can never drift from
// the dict again (the local map used to say 8–20 while the dict
// still said 10–20).

const NUDGE = 5; // one grid step, % of the plan

export default function CustomVenueEditor({
  initialTables,
  spec,
  theme,
  onDone,
  onCancel,
}: {
  initialTables: TableSpec[];
  /** The spec the description produced — "Reset" re-generates from it. */
  spec: HallSpec;
  theme: VenueTheme;
  onDone: (tables: TableSpec[]) => void;
  onCancel: () => void;
}) {
  const { dict, lang } = useLang();
  const [tables, setTables] = useState<TableSpec[]>(initialTables);
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const [deleteArming, setDeleteArming] = useState(false);
  const [notice, setNotice] = useState<{ title: string; reason?: string; action?: string } | null>(null);
  // v2.28: the shape the next added table gets (round by default —
  // the old behaviour, when add was round-only).
  const [addShape, setAddShape] = useState<Exclude<TableKind, "row">>("round");
  // Undo: every successful edit pushes the previous draft (capped);
  // a resize gesture (handle drag / slider) is ONE step, however
  // many snapped sizes it passed through.
  const [history, setHistory] = useState<TableSpec[][]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  const resizeGestureRef = useRef<{ active: boolean; recorded: boolean }>({
    active: false,
    recorded: false,
  });

  const preview = useMemo(() => layoutTablesToPreview(tables), [tables]);
  const seats = tables.reduce((n, t) => n + t.seats, 0);
  const selected = tables.find((t) => t.label === selectedLabel) ?? null;

  function commit(next: TableSpec[], record = true) {
    if (record) setHistory((h) => [...h.slice(-29), tables]);
    setTables(next);
  }

  function undo() {
    const previous = history[history.length - 1];
    if (!previous) return;
    setHistory(history.slice(0, -1));
    setTables(previous);
    setNotice(null);
    setFeedback(null);
    setDeleteArming(false);
    if (selectedLabel && !previous.some((t) => t.label === selectedLabel)) {
      setSelectedLabel(null);
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, selectedLabel]);

  function trySet(
    next: TableSpec[],
    movedLabel?: string,
    opts?: { blockedTitle?: string; record?: boolean },
  ): boolean {
    // Long-table length re-derives from seats before the gate judges it.
    next = normalizeLayoutGeometry(next);
    const problems = validateCustomLayout(next);
    if (problems.length > 0) {
      // Name the table it would land on, when the failure says so.
      const other = movedLabel
        ? (problems[0].match(/overlaps (\S+)/)?.[1] ?? null)
        : null;
      setNotice({
        title: opts?.blockedTitle ?? dict.editorMoveBlocked,
        reason: other
          ? dict.editorMoveBlockedWhy
              .replace("{label}", movedLabel ?? "")
              .replace("{other}", other)
          : undefined,
        action: dict.customDrawFailedNext,
      });
      return false;
    }
    setNotice(null);
    commit(next, opts?.record ?? true);
    return true;
  }

  // --- Table size -------------------------------------------------
  // One apply path for handle, slider, steppers and presets: the
  // pure resize module decides the new spec (snap + seats that
  // still fit comfortably), the same overlap gate as a move decides
  // whether it lands. A refused size changes nothing and says why.
  function applyResize(result: ResizeResult, record: boolean): boolean {
    const next = tables.map((t) =>
      t.label === result.table.label ? result.table : t,
    );
    const ok = trySet(next, result.table.label, {
      blockedTitle: dict.editorSizeBlocked,
      record,
    });
    if (ok) {
      setFeedback(
        result.seatsReducedFrom !== null
          ? dict.editorSizeSeatsReduced
              .replace("{label}", result.table.label)
              .replace("{n}", String(result.table.seats))
          : null,
      );
    }
    return ok;
  }

  function beginResizeGesture() {
    resizeGestureRef.current = { active: true, recorded: false };
  }
  function endResizeGesture() {
    resizeGestureRef.current = { active: false, recorded: false };
  }
  /** Live resize from the corner handle or the slider. */
  function liveResize(result: ResizeResult): boolean {
    const g = resizeGestureRef.current;
    if (!g.active) beginResizeGesture();
    const record = !resizeGestureRef.current.recorded;
    const ok = applyResize(result, record);
    if (ok && record) resizeGestureRef.current.recorded = true;
    return ok;
  }
  function onTableResize(table: TableWithSeats, sizePct: number): boolean {
    const spec = tables.find((t) => t.label === table.label);
    if (!spec) return false;
    if (tableSizePct(spec) === sizePct) return true;
    return liveResize(resizeTable(spec, sizePct));
  }

  function changeSeats(delta: number) {
    if (!selected) return;
    // Limits/step from hall-geometry (the generator's own); long
    // tables step by 2. Growing is validated like a move.
    const limits = TABLE_SEAT_LIMITS[selected.kind as Exclude<TableKind, "row">];
    if (!limits) return;
    const nextSeats = Math.max(limits.min, Math.min(limits.max, selected.seats + delta));
    if (nextSeats === selected.seats) return;
    const next = tables.map((t) => (t.label === selected.label ? { ...t, seats: nextSeats } : t));
    trySet(next, selected.label);
  }

  function toggleVip() {
    // Square/oval can be crowned too; long tables and rows cannot.
    if (!selected || selected.kind === "long" || selected.kind === "row") return;
    commit(tables.map((t) => (t.label === selected.label ? { ...t, vip: !t.vip } : t)));
  }

  function nudge(dx: number, dy: number) {
    if (!selected) return;
    const next = tables.map((t) =>
      t.label === selected.label
        ? { ...t, x: Math.max(0, Math.min(100, t.x + dx)), y: Math.max(0, Math.min(100, t.y + dy)) }
        : t,
    );
    trySet(next, selected.label);
  }

  function moveToRow(which: "front" | "middle" | "back") {
    // Any grid kind can jump rows.
    if (!selected || selected.kind === "long" || selected.kind === "row") return;
    const ys = [...new Set(tables.filter((t) => t.kind !== "long" && t.kind !== "row").map((t) => t.y))].sort((a, b) => a - b);
    if (ys.length === 0) return;
    const y = which === "front" ? ys[0] : which === "back" ? ys[ys.length - 1] : ys[Math.floor(ys.length / 2)];
    const next = tables.map((t) => (t.label === selected.label ? { ...t, y } : t));
    trySet(next, selected.label);
  }

  function deleteSelected() {
    if (!selected) return;
    if (tables.length <= 1) {
      setNotice({ title: dict.editorMinTable });
      return;
    }
    if (!deleteArming) {
      setDeleteArming(true);
      return;
    }
    setDeleteArming(false);
    commit(tables.filter((t) => t.label !== selected.label));
    setSelectedLabel(null);
  }

  function addTable() {
    const maxN = tables.reduce((m, t) => {
      const n = Number(t.label.replace(/^T-/, ""));
      return Number.isFinite(n) ? Math.max(m, n) : m;
    }, 0);
    const label = `T-${String(maxN + 1).padStart(2, "0")}`;
    // Validated before it lands: long tables try the far sides
    // first, grid kinds the next free slot; first fit wins.
    const defaults: Record<Exclude<TableKind, "row">, number> = {
      round: 10,
      long: 10,
      square: 8,
      oval: 10,
    };
    const candidates: TableSpec[] =
      addShape === "long"
        ? [
            { label, kind: "long", x: 6.5, y: 61, vip: false, seats: defaults.long },
            { label, kind: "long", x: 93.5, y: 61, vip: false, seats: defaults.long },
          ]
        : [];
    const slot = nextFreeSlot(tables);
    if (slot) {
      // Joins at the hall's own scale, not full-size among compact neighbours.
      const gridScale = tables.find((t) => t.kind !== "long" && t.kind !== "row")?.scale;
      candidates.push({
        label, kind: addShape, x: slot.x, y: slot.y, vip: false,
        seats: defaults[addShape],
        ...(gridScale !== undefined ? { scale: gridScale } : {}),
      });
    }
    for (const raw of candidates) {
      const candidate = normalizeLayoutGeometry([raw])[0];
      if (validateCustomLayout([...tables, candidate]).length === 0) {
        commit([...tables, candidate]);
        setSelectedLabel(label);
        setNotice(null);
        return;
      }
    }
    setNotice({ title: dict.editorNoRoom });
  }

  function reset() {
    try {
      const fresh = generateLayout(spec);
      commit(fresh.tables);
      setSelectedLabel(null);
      setNotice(null);
    } catch {
      setNotice({ title: dict.customDrawFailed, reason: dict.customDrawFailedWhy, action: dict.customDrawFailedNext });
    }
  }

  function onTableClick(table: TableWithSeats) {
    setSelectedLabel(table.label);
    setShowMore(false);
    setFeedback(null);
    setDeleteArming(false);
    setNotice(null);
  }

  // Drag drop: validated like any move; a good drop selects it.
  function onTableDragEnd(table: TableWithSeats, x: number, y: number) {
    const next = tables.map((t) =>
      t.label === table.label ? { ...t, x, y } : t,
    );
    if (trySet(next, table.label)) {
      setSelectedLabel(table.label);
      setDeleteArming(false);
    }
  }

  // Seat-limit line from the dictionary (matches TABLE_SEAT_LIMITS).
  const seatLimit = selected
    ? selected.kind === "long"
      ? dict.editorSeatLimitsLong
      : selected.kind === "square"
        ? dict.editorSeatLimitsSquare
        : selected.kind === "oval"
          ? dict.editorSeatLimitsOval
          : dict.editorSeatLimitsRound
    : dict.editorSeatLimitsRound;
  const selectedName = selected
    ? selected.kind === "long"
      ? dict.tableLong.replace("{label}", selected.label)
      : selected.kind === "square"
        ? dict.tableSquare.replace("{label}", selected.label)
        : selected.kind === "oval"
          ? dict.tableOval.replace("{label}", selected.label)
          : dict.tableRound.replace("{label}", selected.label)
    : "";
  // Long tables step 2 seats at a time; the rest 1.
  const seatStep =
    selected?.kind === "long"
      ? TABLE_SEAT_LIMITS.long.step
      : 1;
  const sizePct = selected ? tableSizePct(selected) : 100;
  const sizeBounds = selected
    ? tableSizeBounds(selected)
    : { canShrink: false, canGrow: false };
  const preset = selected ? activeSizePreset(selected) : null;
  const comfortSeats = selected
    ? comfortableMaxSeats(selected.kind, sizePct)
    : 0;

  // One distinct element, one next step (Waheed): the map, then —
  // when a table is tapped — its size. Everything else (VIP, exact
  // move, delete) waits behind "More options" instead of shouting
  // at once; the Done button stays the single finishing action.
  const chip =
    "min-h-11 rounded-full border px-4 text-xs font-semibold disabled:opacity-40";
  const chipStyle = { borderColor: `${theme.gold}88` } as const;
  const stepper =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-base font-bold disabled:opacity-40";

  return (
    <section className="mt-4 rounded-2xl border p-4" style={{ borderColor: `${theme.gold}44`, background: theme.surface, color: theme.ink }}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">
          {formatSeatCount(seats, lang)}
          {" · "}
          {formatTableCount(tables.length, lang)}
        </p>
        <button
          type="button"
          onClick={undo}
          disabled={history.length === 0}
          className={chip}
          style={chipStyle}
        >
          ↩ {dict.editorUndo}
        </button>
      </div>
      <div className="mt-3">
        <SeatMap
          presentation="canvas"
          tables={preview}
          theme={theme}
          onTableClick={onTableClick}
          selectedTableLabel={selectedLabel}
          draggable
          onTableDragEnd={onTableDragEnd}
          onTableResize={onTableResize}
          onTableResizeEnd={endResizeGesture}
        />
        <p className="mt-2 text-center text-xs opacity-60">
          {selected ? dict.editorDragHint : dict.editorTapTable}
        </p>
      </div>
      {notice && (
        <div className="mt-3">
          <ErrorNotice title={notice.title} reason={notice.reason} action={notice.action} onDismiss={() => setNotice(null)} />
        </div>
      )}
      {selected && selected.kind !== "row" && (
        <div className="mt-4 rounded-2xl border p-4" style={{ borderColor: `${theme.gold}66`, background: theme.surface, color: theme.ink }}>
          <p className="font-serif text-lg font-semibold">
            <SansDigits text={selectedName} />
          </p>

          {/* Table size — presets first (few choices), then the
              slider/steppers for in-between sizes; the corner
              handle on the map does the same thing by dragging. */}
          <div className="mt-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold">{dict.editorSize}</span>
              <span className="text-sm font-bold" dir="ltr">{sizePct}%</span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label={dict.editorSize}>
              {(
                [
                  ["small", dict.editorSizeSmall],
                  ["medium", dict.editorSizeMedium],
                  ["large", dict.editorSizeLarge],
                ] as [TableSizePreset, string][]
              ).map(([name, label]) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={preset === name}
                  onClick={() => applyResize(resizeTableToPreset(selected, name), true)}
                  className="min-h-11 rounded-full border px-3 text-sm font-semibold"
                  style={{
                    borderColor: preset === name ? theme.gold : `${theme.gold}88`,
                    background: preset === name ? `${theme.gold}22` : undefined,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                disabled={!sizeBounds.canShrink}
                onClick={() => applyResize(resizeTableByStep(selected, -1), true)}
                className={stepper}
                style={chipStyle}
                aria-label={dict.editorSizeShrink}
              >
                −
              </button>
              <input
                type="range"
                min={selected.kind === "long" ? 40 : 50}
                max={100}
                step={selected.kind === "long" ? 10 : 5}
                value={sizePct}
                aria-label={dict.editorSize}
                className="h-11 min-w-0 flex-1"
                style={{ accentColor: theme.gold }}
                onPointerDown={beginResizeGesture}
                onPointerUp={endResizeGesture}
                onFocus={beginResizeGesture}
                onBlur={endResizeGesture}
                onChange={(e) => liveResize(resizeTable(selected, Number(e.target.value)))}
              />
              <button
                type="button"
                disabled={!sizeBounds.canGrow}
                onClick={() => applyResize(resizeTableByStep(selected, 1), true)}
                className={stepper}
                style={chipStyle}
                aria-label={dict.editorSizeGrow}
              >
                +
              </button>
            </div>
            <p className="text-xs opacity-60" aria-live="polite">
              {feedback ??
                dict.editorSizeComfort.replace("{n}", String(comfortSeats))}
            </p>
          </div>

          {/* Seats — the count itself; size above already lowered it
              when a shrink would have squeezed the chairs. */}
          <div className="mt-4 flex items-center gap-3">
            <span className="text-sm font-semibold">{dict.partySize}</span>
            <button type="button" onClick={() => changeSeats(-seatStep)} className={stepper} style={chipStyle} aria-label={seatStep === 2 ? dict.stepperRemoveSeats : dict.editorStepperRemoveSeat}>−</button>
            <span className="min-w-8 text-center font-bold" dir="ltr">{selected.seats}</span>
            <button type="button" onClick={() => changeSeats(seatStep)} className={stepper} style={chipStyle} aria-label={seatStep === 2 ? dict.stepperAddSeats : dict.editorStepperAddSeat}>+</button>
            <span className="text-xs opacity-60">{seatLimit}</span>
          </div>

          <button
            type="button"
            aria-expanded={showMore}
            onClick={() => setShowMore((v) => !v)}
            className={`${chip} mt-4`}
            style={chipStyle}
          >
            {dict.editorMore} {showMore ? "▴" : "▾"}
          </button>
          {showMore && (
            <div className="mt-3">
              {selected.kind !== "long" && (
                <button
                  type="button"
                  onClick={toggleVip}
                  className={`${chip} btn-secondary`}
                  style={{ borderColor: selected.vip ? theme.gold : `${theme.gold}88`, background: selected.vip ? `${theme.gold}22` : undefined }}
                >
                  {dict.vip} {selected.vip ? "✓" : ""}
                </button>
              )}
              <div className="mt-3">
                <span className="text-sm font-semibold">{dict.editorMove}</span>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => nudge(0, -NUDGE)} className={chip} style={chipStyle}>↑ {dict.moveUp}</button>
                  <button type="button" onClick={() => nudge(0, NUDGE)} className={chip} style={chipStyle}>↓ {dict.moveDown}</button>
                  <button type="button" onClick={() => nudge(-NUDGE, 0)} className={chip} style={chipStyle}>← {dict.moveLeft}</button>
                  <button type="button" onClick={() => nudge(NUDGE, 0)} className={chip} style={chipStyle}>→ {dict.moveRight}</button>
                </div>
                {selected.kind !== "long" && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" onClick={() => moveToRow("front")} className={chip} style={chipStyle}>{dict.rowFront}</button>
                    <button type="button" onClick={() => moveToRow("middle")} className={chip} style={chipStyle}>{dict.rowMiddle}</button>
                    <button type="button" onClick={() => moveToRow("back")} className={chip} style={chipStyle}>{dict.rowBack}</button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={deleteSelected}
                disabled={tables.length <= 1}
                className={`${chip} btn-secondary mt-4`}
                style={{ borderColor: "#8E2438" }}
              >
                {deleteArming
                  ? dict.editorDeleteConfirm.replace("{label}", selected.label)
                  : dict.editorDelete}
              </button>
              {tables.length <= 1 && (
                <p className="mt-2 text-xs opacity-60">{dict.editorMinTable}</p>
              )}
            </div>
          )}
        </div>
      )}
      {/* Add-table shape picker — the shape the next table gets. */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold">{dict.editorShapeLabel}</span>
        {(
          [
            ["round", dict.editorShapeRound],
            ["long", dict.editorShapeLong],
            ["square", dict.editorShapeSquare],
            ["oval", dict.editorShapeOval],
          ] as const
        ).map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            onClick={() => setAddShape(kind)}
            aria-pressed={addShape === kind}
            className={chip}
            style={{
              borderColor: addShape === kind ? theme.gold : `${theme.gold}88`,
              background: addShape === kind ? `${theme.gold}22` : undefined,
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={addTable} className={`${chip} btn-secondary`} style={chipStyle}>
          + {dict.editorAddTable}
        </button>
        <button type="button" onClick={reset} className={`${chip} btn-secondary`} style={chipStyle}>
          {dict.editorReset}
        </button>
        <button type="button" onClick={() => onDone(tables)} className="btn-primary min-h-12 flex-1 rounded-full px-5 text-sm font-bold sm:flex-none">
          {dict.done}
        </button>
        <button type="button" onClick={onCancel} className={`${chip} btn-secondary`} style={chipStyle}>
          {dict.dismiss}
        </button>
      </div>
    </section>
  );
}
