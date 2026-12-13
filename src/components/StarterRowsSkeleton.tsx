"use client";

/**
 * Starter-row skeleton for the template picker (Details Wave 1,
 * Slice 4 — audit H9).
 *
 * The four public starters arrive by fetch, so the picker's first
 * render — the one SSR puts in the initial HTML — used to be a
 * bare "Loading…" line: no shape, no name, and the page jumped
 * when the rows landed. This renders the section the host is
 * about to see: the real starter heading + hint (dictionary copy,
 * known before any fetch) over four shimmer rows shaped like
 * TemplatePickerRow (bordered rounded card, name line, two
 * description lines), so arrival replaces shape with content
 * instead of reflowing the form.
 *
 * The shimmer is the shared `.skeleton` treatment (globals.css):
 * light/dark aware, stopped under prefers-reduced-motion. The
 * loading word survives only as the screen-reader status label —
 * never as bare visible text.
 */
import type { Dict } from "@/lib/i18n-client";

/** The four public starters (annual dinner, wedding, standing
 * reception, conference) — one skeleton row each. */
const STARTER_ROW_COUNT = 4;

export default function StarterRowsSkeleton({ dict }: { dict: Dict }) {
  return (
    <div className="mt-4" role="status" aria-busy="true">
      <span className="sr-only">{dict.nightBeingSet}</span>
      <h3 className="text-sm font-bold">{dict.templatesStartersTitle}</h3>
      <p className="mt-0.5 text-sm opacity-70">{dict.templatesStartersHint}</p>
      <ul className="mt-2 space-y-2" aria-hidden="true">
        {Array.from({ length: STARTER_ROW_COUNT }, (_, i) => (
          <li
            key={i}
            data-starter-skeleton-row="true"
            className="rounded-xl border p-3"
            style={{ borderColor: "var(--chrome-line)" }}
          >
            <div className="skeleton h-5 w-2/5 rounded" />
            <div className="skeleton mt-2 h-4 w-3/4 rounded" />
            <div className="skeleton mt-1.5 h-4 w-1/2 rounded" />
          </li>
        ))}
      </ul>
    </div>
  );
}
