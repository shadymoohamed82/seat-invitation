"use client";

/**
 * Transform1 — one step open, the rest summary. The summary row
 * is the wayfinding (number, step, current value); tapping it
 * opens that step and closes the previous one, so the Studio
 * never shows five open forms at once. Closed steps render no
 * controls at all — choice diet by construction, not hiding.
 *
 * Navigation is the summary rows + the phone tool rail only —
 * no third "next" surface. A finished step wears a check in
 * place of its number; the open step's marker is a filled dot,
 * not a fake collapse toggle.
 */
import type { ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";

export default function StudioStep({
  id,
  anchor,
  number,
  title,
  summary,
  open,
  done = false,
  onOpen,
  children,
}: {
  id: string;
  anchor: string;
  number: number;
  title: string;
  summary: string;
  open: boolean;
  /** This step's required work is in — check, not number. */
  done?: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  const { lang } = useLang();
  return (
    <section id={anchor} aria-label={title} className="scroll-mt-6">
      <button
        type="button"
        data-studio-step-summary={id}
        aria-expanded={open}
        aria-controls={`${anchor}-panel`}
        aria-current={open ? "step" : undefined}
        onClick={onOpen}
        className={`sys-card flex w-full items-center justify-between gap-3 text-start ${open ? "ring-2 ring-inset" : ""}`}
      >
        <span className="sys-caption flex shrink-0 items-center gap-2">
          <span
            aria-hidden
            className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold ${done || open ? "border-transparent bg-[var(--sys-ink)] text-[var(--sys-ground)]" : ""}`}
          >
            {done && !open ? "✓" : number.toLocaleString(lang === "ar" ? "ar-EG" : "en-US")}
          </span>
          {title}
        </span>
        <span className="sys-small min-w-0 flex-1 break-words text-end font-semibold">
          {summary}
        </span>
        <span aria-hidden className="sys-small sys-muted shrink-0 font-bold">
          {open ? "●" : "+"}
        </span>
      </button>
      {open && <div id={`${anchor}-panel`} className="core-enter space-y-4 pt-4">{children}</div>}
    </section>
  );
}
