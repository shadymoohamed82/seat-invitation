"use client";

/**
 * dnd kit (MIT) integrated for programme-row ordering in Studio:
 * pointer + touch + keyboard sensors, screen-reader announcements
 * in the reader's language, and the inputs/remove buttons remain
 * the non-drag alternative (WCAG 2.5.7). Reordering writes the
 * same draft.program array the preview and publish consume.
 *
 * Rebuild38: row identity is stable across reorder/remove/add
 * (ids travel with their row, not their position — before, the
 * index was the id, so focus and drag state jumped rows after
 * any change). Every control names its row ("Remove row 2"),
 * and removing a row offers Undo instead of silent loss.
 */
import { useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { StudioProgramRow } from "@/lib/shared/studio-draft";

export interface ProgrammeOrderCopy {
  time: string;
  programme: string;
  remove: string;
  drag: string;
  pickedUp: string;
  dropped: string;
  /** "Row" / "فقرة" — names each control's row. */
  row: string;
  undo: string;
  removedRow: string;
}

function Row({
  id,
  row,
  index,
  copy,
  onPatch,
  onRemove,
}: {
  id: string;
  row: StudioProgramRow;
  index: number;
  copy: ProgrammeOrderCopy;
  onPatch: (patch: Partial<StudioProgramRow>) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  const named = `${copy.row} ${index + 1}${row.label.trim() ? `: ${row.label.trim()}` : ""}`;
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.65 : undefined,
      }}
      className="flex flex-wrap gap-2"
    >
      <button
        type="button"
        aria-label={`${copy.drag} — ${named}`}
        {...attributes}
        {...listeners}
        className="min-h-11 min-w-11 cursor-grab touch-none rounded-full border px-2 text-sm font-bold active:cursor-grabbing"
      >
        ⠿
      </button>
      <input
        type="time"
        value={row.time}
        aria-label={`${copy.time} — ${named}`}
        onChange={(e) => onPatch({ time: e.target.value })}
        className="min-h-11 rounded-xl border border-[var(--chrome-line)] bg-[var(--chrome-surface)] px-3 py-2 text-[var(--chrome-ink)]"
      />
      <input
        value={row.label}
        maxLength={120}
        aria-label={`${copy.programme} — ${named}`}
        onChange={(e) => onPatch({ label: e.target.value })}
        className="min-h-11 min-w-40 flex-1 rounded-xl border border-[var(--chrome-line)] bg-[var(--chrome-surface)] px-3 py-2 text-[var(--chrome-ink)]"
      />
      <button
        type="button"
        aria-label={`${copy.remove} — ${named}`}
        onClick={onRemove}
        className="min-h-11 rounded-full border px-3 text-sm font-semibold"
      >
        {copy.remove}
      </button>
    </div>
  );
}

export default function ProgrammeOrder({
  program,
  copy,
  onChange,
}: {
  program: StudioProgramRow[];
  copy: ProgrammeOrderCopy;
  onChange: (program: StudioProgramRow[]) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // Stable row ids: minted once per row, carried through every
  // reorder/remove/add this component performs. External length
  // changes (example load) reconcile by appending/truncating.
  const counter = useRef(0);
  const mint = () => `programme-${counter.current++}`;
  const [ids, setIds] = useState<string[]>(() => program.map(mint));
  const [removed, setRemoved] = useState<{
    row: StudioProgramRow; index: number; id: string;
  } | null>(null);
  const liveIds = ids.length === program.length
    ? ids
    : program.map((_, i) => ids[i] ?? mint());

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = liveIds.indexOf(String(active.id));
    const to = liveIds.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    setIds(arrayMove(liveIds, from, to));
    onChange(arrayMove(program, from, to));
  }

  function removeAt(i: number) {
    setRemoved({ row: program[i], index: i, id: liveIds[i] });
    setIds(liveIds.filter((_, j) => j !== i));
    onChange(program.filter((_, j) => j !== i));
  }

  function undoRemove() {
    if (!removed) return;
    const at = Math.min(removed.index, program.length);
    const nextIds = [...liveIds];
    nextIds.splice(at, 0, removed.id);
    const next = [...program];
    next.splice(at, 0, removed.row);
    setIds(nextIds);
    setRemoved(null);
    onChange(next);
  }

  return (
    <div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        accessibility={{
          announcements: {
            onDragStart: () => copy.pickedUp,
            onDragOver: () => undefined,
            onDragEnd: () => copy.dropped,
            onDragCancel: () => copy.dropped,
          },
        }}
      >
        <SortableContext items={liveIds} strategy={verticalListSortingStrategy}>
          <div className="space-y-2">
            {program.map((row, i) => (
              <Row
                key={liveIds[i]}
                id={liveIds[i]}
                row={row}
                index={i}
                copy={copy}
                onPatch={(patch) =>
                  onChange(program.map((r, j) => (j === i ? { ...r, ...patch } : r)))
                }
                onRemove={() => removeAt(i)}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
      {removed && (
        <p role="status" className="core-enter mt-2 flex flex-wrap items-center gap-3 text-sm">
          <span className="chrome-ink-2">{copy.removedRow}</span>
          <button
            type="button"
            data-studio-programme-undo
            onClick={undoRemove}
            className="min-h-11 rounded-full border px-4 py-2 font-semibold"
          >
            {copy.undo}
          </button>
        </p>
      )}
    </div>
  );
}
