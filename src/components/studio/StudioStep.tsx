"use client";

/**
 * Transform1 — one step open, the rest summary. The summary row
 * is the wayfinding (number, step, current value); tapping it
 * opens that step and closes the previous one, so the Studio
 * never shows five open forms at once. Closed steps render no
 * controls at all — choice diet by construction, not hiding.
 */
import type { ReactNode } from "react";

export default function StudioStep({
  id,
  anchor,
  number,
  title,
  summary,
  open,
  onOpen,
  children,
}: {
  id: string;
  anchor: string;
  number: number;
  title: string;
  summary: string;
  open: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <section id={anchor} aria-label={title} className="scroll-mt-6">
      <button
        type="button"
        data-studio-step-summary={id}
        aria-expanded={open}
        aria-controls={`${anchor}-panel`}
        aria-current={open ? "step" : undefined}
        onClick={onOpen}
        className={`chrome-card flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-start ${
          open ? "border-[var(--chrome-accent-solid)]" : ""
        }`}
      >
        <span className="eyebrow eyebrow-gold shrink-0">
          {number} · {title}
        </span>
        <span className="min-w-0 break-words text-end text-sm font-semibold">
          {summary}
        </span>
        <span aria-hidden className="chrome-ink-2 shrink-0 font-bold">
          {open ? "−" : "+"}
        </span>
      </button>
      {open && <div id={`${anchor}-panel`} role="region" aria-label={title} className="core-enter space-y-4 pt-4">{children}</div>}
    </section>
  );
}
