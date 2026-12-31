"use client";

/**
 * dnd kit (MIT) integrated for programme-row ordering in Studio:
 * pointer + touch + keyboard sensors, screen-reader announcements
 * in the reader's language, and the inputs/remove buttons remain
 * the non-drag alternative (WCAG 2.5.7). Rows keep stable ids from
 * their index at mount of the list; reordering writes the same
 * draft.program array the preview and publish already consume.
 */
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
}

function Row({
  id,
  row,
  copy,
  onPatch,
  onRemove,
}: {
  id: string;
  row: StudioProgramRow;
  copy: ProgrammeOrderCopy;
  onPatch: (patch: Partial<StudioProgramRow>) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id });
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
        aria-label={copy.drag}
        {...attributes}
        {...listeners}
        className="min-h-11 min-w-11 cursor-grab touch-none rounded-full border px-2 text-sm font-bold active:cursor-grabbing"
      >
        ⠿
      </button>
      <input
        type="time"
        value={row.time}
        aria-label={copy.time}
        onChange={(e) => onPatch({ time: e.target.value })}
        className="min-h-11 rounded-xl border border-[var(--chrome-line)] bg-[var(--chrome-surface)] px-3 py-2 text-[var(--chrome-ink)]"
      />
      <input
        value={row.label}
        maxLength={120}
        aria-label={copy.programme}
        onChange={(e) => onPatch({ label: e.target.value })}
        className="min-h-11 min-w-40 flex-1 rounded-xl border border-[var(--chrome-line)] bg-[var(--chrome-surface)] px-3 py-2 text-[var(--chrome-ink)]"
      />
      <button
        type="button"
        aria-label={copy.remove}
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
  const ids = program.map((_, i) => `programme-${i}`);
  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onChange(arrayMove(program, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  }
  return (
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
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="space-y-2">
          {program.map((row, i) => (
            <Row
              key={ids[i]}
              id={ids[i]}
              row={row}
              copy={copy}
              onPatch={(patch) =>
                onChange(program.map((r, j) => (j === i ? { ...r, ...patch } : r)))
              }
              onRemove={() => onChange(program.filter((_, j) => j !== i))}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
