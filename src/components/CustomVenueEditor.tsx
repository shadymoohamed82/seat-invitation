"use client";

/**
 * Custom-venue correction editor (v2.3, §3) — the host fixes small
 * things on the generated map. Tap a table (gold ring — "selected"
 * always means the same thing) and use the explicit controls:
 * stepper, VIP toggle, nudge buttons, row cycler, two-tap delete,
 * add table, reset. v2.28: a table can ALSO be dragged (snap 1% —
 * a press under 6px is still a tap, so tap targets are untouched);
 * the nudge buttons stay for precise moves and keyboards. Every
 * move — drag, nudge, row jump, add, or a seat change that grows
 * the table — re-runs checkLayout client-side; a move that would
 * overlap is refused with a plain reason and the table stays where
 * it was — nothing is half-moved.
 *
 * The editor never creates the event by itself — creation happens
 * from the review screen only. It edits a draft list of TableSpecs
 * and hands it back on Done.
 */
import { useMemo, useState } from "react";
import { SeatMap } from "@/components/SeatMap";
import { ErrorNotice, SansDigits } from "@/components/ui";
import { useLang } from "@/components/LanguageProvider";
import { formatSeatCount, formatTableCount } from "@/lib/i18n";
import { generateLayout, layoutTablesToPreview, nextFreeSlot, validateCustomLayout } from "@/lib/custom-venue";
import { TABLE_SEAT_LIMITS, type TableKind } from "@/lib/layout";
import type { HallSpec } from "@/lib/parse-venue";
import type { TableSpec } from "@/lib/layout";
import type { TableWithSeats, VenueTheme } from "@/lib/types";

// v2.28: strings this editor (and the review screen's shape rows)
// need that i18n.ts does not have yet — new shapes, the 8-seat long
// floor, step-1 stepper labels. ONE local {en, ar} map (the
// coordinator's rule: Engineer 2's sweep audits these for purity
// and moves them into i18n.ts). NOTE: dict.editorSeatLimitsLong
// still says "10 to 20" — stale since the floor moved to 8 (see
// TABLE_SEAT_LIMITS in layout.ts); the editor reads the long limit
// from here until Engineer 2 updates the dict.
export const EDITOR_STRINGS = {
  en: {
    tableSquare: "Table {label} · Square table",
    tableOval: "Table {label} · Oval table",
    seatLimitsRound: "Round tables hold 6 to 12 seats.",
    seatLimitsLong: "Long tables hold 8 to 20 seats.",
    seatLimitsSquare: "Square tables hold 4 to 8 seats.",
    seatLimitsOval: "Oval tables hold 6 to 10 seats.",
    stepperRemoveSeat: "Remove a seat",
    stepperAddSeat: "Add a seat",
    dragHint: "Drag a table to move it — or use the arrows below.",
    shapeLabel: "Table shape",
    shapeRound: "Round",
    shapeLong: "Long",
    shapeSquare: "Square",
    shapeOval: "Oval",
    // Review-screen form labels for the new shapes.
    formSquareTables: "Square tables",
    formSeatsPerSquare: "Seats per square table",
    formOvalTables: "Oval tables",
    formSeatsPerOval: "Seats per oval table",
  },
  ar: {
    tableSquare: "طاولة {label} · مربعة",
    tableOval: "طاولة {label} · بيضاوية",
    seatLimitsRound: "الطاولة المدورة بتشيل من ٦ لـ ١٢ كرسي.",
    seatLimitsLong: "الطاولة الطويلة بتشيل من ٨ لـ ٢٠ كرسي.",
    seatLimitsSquare: "الطاولة المربعة بتشيل من ٤ لـ ٨ كراسي.",
    seatLimitsOval: "الطاولة البيضاوية بتشيل من ٦ لـ ١٠ كراسي.",
    stepperRemoveSeat: "شيل مقعد",
    stepperAddSeat: "ضيف مقعد",
    dragHint: "اسحب الطاولة عشان تنقلها — أو استخدم الأسهم اللي تحت.",
    shapeLabel: "شكل الطاولة",
    shapeRound: "مدورة",
    shapeLong: "طويلة",
    shapeSquare: "مربعة",
    shapeOval: "بيضاوية",
    formSquareTables: "طاولات مربعة",
    formSeatsPerSquare: "مقاعد الطاولة المربعة",
    formOvalTables: "طاولات بيضاوية",
    formSeatsPerOval: "مقاعد الطاولة البيضاوية",
  },
} as const;

export type EditorStrings = Record<
  keyof (typeof EDITOR_STRINGS)["en"],
  string
>;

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
  // v2.28: the local strings, in the current language.
  const s: EditorStrings = EDITOR_STRINGS[lang];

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
    // v2.28: the limits and the step come from layout.ts (the SAME
    // limits the generator enforces) — long tables step by 2 (seats
    // run down both sides, so the sides stay balanced), the rest by
    // 1. A seat change that grows the table is validated like a move:
    // a long table's footprint grows with its seats, so growing it
    // onto a neighbour is refused with the reason.
    const limits = TABLE_SEAT_LIMITS[selected.kind as Exclude<TableKind, "row">];
    if (!limits) return;
    const nextSeats = Math.max(limits.min, Math.min(limits.max, selected.seats + delta));
    if (nextSeats === selected.seats) return;
    const next = tables.map((t) => (t.label === selected.label ? { ...t, seats: nextSeats } : t));
    trySet(next, selected.label);
  }

  function toggleVip() {
    // v2.28: VIP is a round-table thing in the generator, but the
    // editor can crown a square or an oval too — same gold crown,
    // same meaning. Long tables and rows cannot be VIP (a long table
    // seats a whole side, a row is a block).
    if (!selected || selected.kind === "long" || selected.kind === "row") return;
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
    // v2.28: any grid kind (round/square/oval) can jump rows — the
    // rows are the grid's rows, whatever shape fills them.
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
    setTables(tables.filter((t) => t.label !== selected.label));
    setSelectedLabel(null);
  }

  function addTable() {
    const maxN = tables.reduce((m, t) => {
      const n = Number(t.label.replace(/^T-/, ""));
      return Number.isFinite(n) ? Math.max(m, n) : m;
    }, 0);
    const label = `T-${String(maxN + 1).padStart(2, "0")}`;
    // v2.28: a new table is validated before it lands (the old code
    // never validated an add). Long tables try the far sides first
    // (x 6.5 / 93.5, y 61 — the generator's vertical slots); grid
    // kinds take the next free grid slot. Each candidate is checked
    // against the whole hall; the first one that fits lands.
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
      candidates.push({ label, kind: addShape, x: slot.x, y: slot.y, vip: false, seats: defaults[addShape] });
    }
    for (const candidate of candidates) {
      if (validateCustomLayout([...tables, candidate]).length === 0) {
        setTables([...tables, candidate]);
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

  // v2.28 drag: the snapped position is validated like any move —
  // an overlapping drop is refused with the reason and the table
  // stays where it was. A good drop selects the table, so the host
  // can nudge it further without tapping it again.
  function onTableDragEnd(table: TableWithSeats, x: number, y: number) {
    const next = tables.map((t) =>
      t.label === table.label ? { ...t, x, y } : t,
    );
    if (trySet(next, table.label)) {
      setSelectedLabel(table.label);
      setDeleteArming(false);
    }
  }

  // v2.28: the seat-limit line comes from the local map (all four
  // kinds) — dict.editorSeatLimitsLong still says 10–20, stale
  // since the floor moved to 8.
  const seatLimit = selected
    ? selected.kind === "long"
      ? s.seatLimitsLong
      : selected.kind === "square"
        ? s.seatLimitsSquare
        : selected.kind === "oval"
          ? s.seatLimitsOval
          : s.seatLimitsRound
    : s.seatLimitsRound;
  const selectedName = selected
    ? selected.kind === "long"
      ? dict.tableLong.replace("{label}", selected.label)
      : selected.kind === "square"
        ? s.tableSquare.replace("{label}", selected.label)
        : selected.kind === "oval"
          ? s.tableOval.replace("{label}", selected.label)
          : dict.tableRound.replace("{label}", selected.label)
    : "";
  // v2.28: the stepper step is the kind's step — long tables move
  // 2 seats at a time (sides stay balanced), the rest 1.
  const seatStep =
    selected?.kind === "long"
      ? TABLE_SEAT_LIMITS.long.step
      : 1;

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
          draggable
          onTableDragEnd={onTableDragEnd}
        />
        <p className="mt-2 text-center text-xs opacity-60">{s.dragHint}</p>
      </div>
      {notice && (
        <div className="mt-3">
          <ErrorNotice title={notice.title} reason={notice.reason} action={notice.action} onDismiss={() => setNotice(null)} />
        </div>
      )}
      {selected && (
        <div className="mt-4 rounded-2xl border bg-white p-4" style={{ borderColor: "#C9A22766" }}>
          <p className="font-serif text-lg font-semibold">
            {/* The label carries digits (T-09) — SansDigits keeps
                them sans inside the serif line (v2.4: Cormorant's 0
                reads as o, its 1 as I). */}
            <SansDigits text={selectedName} />
          </p>
          {/* Seats stepper — long tables step by 2 to keep the ring
              even and the sides balanced; the rest step by 1. */}
          <div className="mt-3 flex items-center gap-3">
            <span className="text-sm font-semibold">{dict.partySize}</span>
            <button type="button" onClick={() => changeSeats(-seatStep)} className="rounded-full border px-3 py-1.5 text-sm font-bold" style={{ borderColor: "#C9A22788" }} aria-label={seatStep === 2 ? dict.stepperRemoveSeats : s.stepperRemoveSeat}>−</button>
            <span className="min-w-8 text-center font-bold" dir="ltr">{selected.seats}</span>
            <button type="button" onClick={() => changeSeats(seatStep)} className="rounded-full border px-3 py-1.5 text-sm font-bold" style={{ borderColor: "#C9A22788" }} aria-label={seatStep === 2 ? dict.stepperAddSeats : s.stepperAddSeat}>+</button>
            <span className="text-xs opacity-60">{seatLimit}</span>
          </div>
          {selected.kind !== "long" && selected.kind !== "row" && (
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
            {selected.kind !== "long" && selected.kind !== "row" && (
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
      {/* v2.28: add-table shape picker — the shape the next table
          gets. Long tables try the far sides first (see addTable). */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold">{s.shapeLabel}</span>
        {(
          [
            ["round", s.shapeRound],
            ["long", s.shapeLong],
            ["square", s.shapeSquare],
            ["oval", s.shapeOval],
          ] as const
        ).map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            onClick={() => setAddShape(kind)}
            aria-pressed={addShape === kind}
            className="rounded-full border px-3 py-1.5 text-xs font-semibold"
            style={{
              borderColor: addShape === kind ? "#C9A227" : "#C9A22788",
              background: addShape === kind ? "#C9A22722" : undefined,
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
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
