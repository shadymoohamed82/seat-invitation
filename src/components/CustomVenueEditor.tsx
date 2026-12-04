"use client";

/**
 * Custom-venue correction editor (v2.3, §3) — the host fixes small
 * things on the generated map. NO DRAG: the map's tap targets are
 * 12–28px on a phone, so dragging a table would re-introduce exactly
 * the imprecision the tap-target rules exist to prevent. Tap a table
 * (gold ring — "selected" always means the same thing) and use the
 * explicit controls: stepper, VIP toggle, nudge buttons, row cycler,
 * two-tap delete, add table, reset. Every move re-runs checkLayout
 * client-side; a move that would overlap is refused with a plain
 * reason and the table stays where it was — nothing is half-moved.
 *
 * The editor never creates the event by itself — creation happens
 * from the review screen only. It edits a draft list of TableSpecs
 * and hands it back on Done.
 */
import { useMemo, useState } from "react";
import { SeatMap } from "@/components/SeatMap";
import { ErrorNotice } from "@/components/ui";
import { useLang } from "@/components/LanguageProvider";
import { formatSeatCount, formatTableCount } from "@/lib/i18n";
import { generateLayout, layoutTablesToPreview, nextFreeSlot, validateCustomLayout } from "@/lib/custom-venue";
import type { HallSpec } from "@/lib/parse-venue";
import type { TableSpec } from "@/lib/layout";
import type { TableWithSeats, VenueTheme } from "@/lib/types";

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

  const preview = useMemo(() => layoutTablesToPreview(tables), [tables]);
  const seats = tables.reduce((n, t) => n + t.seats, 0);
  const selected = tables.find((t) => t.label === selectedLabel) ?? null;

  function trySet(next: TableSpec[], movedLabel?: string): boolean {
    const problems = validateCustomLayout(next);
    if (problems.length > 0) {
      // Name the table it would land on, when the failure says so
      // ("T-05 overlaps T-06 by …") — the labels are data, so they
      // read the same in both languages.
      const other = movedLabel
        ? (problems[0].match(/overlaps (\S+)/)?.[1] ?? null)
        : null;
      setNotice({
        title: dict.editorMoveBlocked,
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
    setTables(next);
    return true;
  }

  function changeSeats(delta: number) {
    if (!selected) return;
    const min = selected.kind === "long" ? 10 : 6;
    const max = selected.kind === "long" ? 20 : 12;
    const nextSeats = Math.max(min, Math.min(max, selected.seats + delta));
    if (nextSeats === selected.seats) return;
    setTables(tables.map((t) => (t.label === selected.label ? { ...t, seats: nextSeats } : t)));
  }

  function toggleVip() {
    if (!selected || selected.kind !== "round") return;
    setTables(tables.map((t) => (t.label === selected.label ? { ...t, vip: !t.vip } : t)));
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
    if (!selected || selected.kind !== "round") return;
    const ys = [...new Set(tables.filter((t) => t.kind === "round").map((t) => t.y))].sort((a, b) => a - b);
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
    setTables(tables.filter((t) => t.label !== selected.label));
    setSelectedLabel(null);
  }

  function addTable() {
    const slot = nextFreeSlot(tables);
    if (!slot) {
      setNotice({ title: dict.editorNoRoom });
      return;
    }
    const maxN = tables.reduce((m, t) => {
      const n = Number(t.label.replace(/^T-/, ""));
      return Number.isFinite(n) ? Math.max(m, n) : m;
    }, 0);
    setTables([
      ...tables,
      { label: `T-${String(maxN + 1).padStart(2, "0")}`, kind: "round", x: slot.x, y: slot.y, vip: false, seats: 10 },
    ]);
    setNotice(null);
  }

  function reset() {
    try {
      const fresh = generateLayout(spec);
      setTables(fresh.tables);
      setSelectedLabel(null);
      setNotice(null);
    } catch {
      setNotice({ title: dict.customDrawFailed, reason: dict.customDrawFailedWhy, action: dict.customDrawFailedNext });
    }
  }

  function onTableClick(table: TableWithSeats) {
    setSelectedLabel(table.label);
    setDeleteArming(false);
    setNotice(null);
  }

  const seatLimit =
    selected?.kind === "long" ? dict.editorSeatLimitsLong : dict.editorSeatLimitsRound;

  return (
    <section className="mt-4 rounded-2xl border bg-white/60 p-4" style={{ borderColor: "#C9A22744" }}>
      <p className="text-center text-sm font-semibold">
        {formatSeatCount(seats, lang)}
        {" · "}
        {formatTableCount(tables.length, lang)}
      </p>
      <div className="mt-3">
        <SeatMap
          tables={preview}
          theme={theme}
          onTableClick={onTableClick}
          selectedTableLabel={selectedLabel}
        />
      </div>
      {notice && (
        <div className="mt-3">
          <ErrorNotice title={notice.title} reason={notice.reason} action={notice.action} onDismiss={() => setNotice(null)} />
        </div>
      )}
      {selected && (
        <div className="mt-4 rounded-2xl border bg-white p-4" style={{ borderColor: "#C9A22766" }}>
          <p className="font-serif text-lg font-semibold">
            {selected.kind === "long"
              ? dict.tableLong.replace("{label}", selected.label)
              : dict.tableRound.replace("{label}", selected.label)}
          </p>
          {/* Seats stepper — steps of 2 keep the ring even and the
              long-table sides balanced. */}
          <div className="mt-3 flex items-center gap-3">
            <span className="text-sm font-semibold">{dict.partySize}</span>
            <button type="button" onClick={() => changeSeats(-2)} className="rounded-full border px-3 py-1.5 text-sm font-bold" style={{ borderColor: "#C9A22788" }} aria-label={dict.stepperRemoveSeats}>−</button>
            <span className="min-w-8 text-center font-bold" dir="ltr">{selected.seats}</span>
            <button type="button" onClick={() => changeSeats(2)} className="rounded-full border px-3 py-1.5 text-sm font-bold" style={{ borderColor: "#C9A22788" }} aria-label={dict.stepperAddSeats}>+</button>
            <span className="text-xs opacity-60">{seatLimit}</span>
          </div>
          {selected.kind === "round" && (
            <button
              type="button"
              onClick={toggleVip}
              className="mt-3 rounded-full border px-4 py-2 text-xs font-semibold"
              style={{ borderColor: selected.vip ? "#C9A227" : "#C9A22788", background: selected.vip ? "#C9A22722" : undefined }}
            >
              {dict.vip} {selected.vip ? "✓" : ""}
            </button>
          )}
          {/* Nudge — one grid step per tap, refused when it overlaps. */}
          <div className="mt-3">
            <span className="text-sm font-semibold">{dict.editorMove}</span>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => nudge(0, -NUDGE)} className="rounded-full border px-3 py-1.5 text-xs font-semibold" style={{ borderColor: "#C9A22788" }}>↑ {dict.moveUp}</button>
              <button type="button" onClick={() => nudge(0, NUDGE)} className="rounded-full border px-3 py-1.5 text-xs font-semibold" style={{ borderColor: "#C9A22788" }}>↓ {dict.moveDown}</button>
              <button type="button" onClick={() => nudge(-NUDGE, 0)} className="rounded-full border px-3 py-1.5 text-xs font-semibold" style={{ borderColor: "#C9A22788" }}>← {dict.moveLeft}</button>
              <button type="button" onClick={() => nudge(NUDGE, 0)} className="rounded-full border px-3 py-1.5 text-xs font-semibold" style={{ borderColor: "#C9A22788" }}>→ {dict.moveRight}</button>
            </div>
            {selected.kind === "round" && (
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => moveToRow("front")} className="rounded-full border px-3 py-1.5 text-xs font-semibold" style={{ borderColor: "#C9A22788" }}>{dict.rowFront}</button>
                <button type="button" onClick={() => moveToRow("middle")} className="rounded-full border px-3 py-1.5 text-xs font-semibold" style={{ borderColor: "#C9A22788" }}>{dict.rowMiddle}</button>
                <button type="button" onClick={() => moveToRow("back")} className="rounded-full border px-3 py-1.5 text-xs font-semibold" style={{ borderColor: "#C9A22788" }}>{dict.rowBack}</button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={deleteSelected}
            disabled={tables.length <= 1}
            className="mt-4 rounded-full border px-4 py-2 text-xs font-semibold disabled:opacity-40"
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
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={addTable} className="rounded-full border px-4 py-2 text-xs font-semibold" style={{ borderColor: "#C9A22788" }}>
          + {dict.editorAddTable}
        </button>
        <button type="button" onClick={reset} className="rounded-full border px-4 py-2 text-xs font-semibold" style={{ borderColor: "#C9A22788" }}>
          {dict.editorReset}
        </button>
        <button type="button" onClick={() => onDone(tables)} className="btn-gold rounded-full px-5 py-2 text-xs font-bold">
          {dict.done}
        </button>
        <button type="button" onClick={onCancel} className="rounded-full border px-4 py-2 text-xs font-semibold" style={{ borderColor: "#C9A22788" }}>
          {dict.dismiss}
        </button>
      </div>
    </section>
  );
}
