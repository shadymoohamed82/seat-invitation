/**
 * Analytics intelligence panel — calm, counts-only presentation
 * of one owned event's deterministic analysis (events.analyze).
 *
 * Presentational by design: it receives the analysis and renders
 * it; it fetches nothing, sends nothing and applies nothing.
 * Every risk is re-worded from its kind + counts through the
 * dictionary (see agent-panel-view), never from the library's
 * English agent-facing message, so the Arabic surface stays
 * Arabic-only. Sections exist only for capabilities the event
 * actually has — a confirmation-only event shows no capacity,
 * meal or seating shell. With no analysis there is no panel at
 * all: absence is clean, never a greyed ghost.
 *
 * Wiring note: events.analyze exists as a flag-off agent tool;
 * there is no owner-scoped HTTP read for it yet, so the page
 * passes no analysis today and this panel stays unrendered
 * rather than inventing an endpoint or pulling guest records
 * into the browser to recompute counts.
 */
import React from "react";
import type { Dict, Lang } from "@/lib/i18n-core";
import type { EventAnalytics } from "@/lib/shared/analytics-intelligence";
import { analyticsView } from "./agent-panel-view";

export default function AnalyticsPanel({ dict, lang, analysis }: {
  dict: Dict;
  lang: Lang;
  analysis: EventAnalytics | null;
}) {
  if (!analysis) return null;
  const view = analyticsView(dict, lang, analysis);
  const lines = [
    view.capacityLine, view.seatingLine, view.mealLine,
    ...view.sectionLines,
  ].filter((line): line is string => line !== null);
  return (
    <section
      className="chrome-card p-5"
      aria-labelledby="agent-analytics-title"
    >
      <h2 id="agent-analytics-title" className="text-lg font-bold">
        {dict.agentAnalyticsTitle}
      </h2>
      <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
        {dict.agentAnalyticsWhat}
      </p>

      <ul className="mt-5 space-y-3">
        {view.funnel.map((stage) => (
          <li key={stage.stage}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-sm font-semibold">{stage.label}</span>
              <span className="text-base font-bold">
                <bdi>{stage.people}</bdi>
              </span>
            </div>
            <div
              aria-hidden="true"
              className="mt-1 h-2 overflow-hidden rounded-full"
              style={{ background: "var(--chrome-line)" }}
            >
              <div
                className="h-full rounded-full"
                style={{
                  width: `${stage.barPct}%`,
                  background: "var(--chrome-accent-solid)",
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm chrome-ink-2">{view.responseRateLine}</p>

      {lines.length > 0 && (
        <ul className="mt-4 space-y-2 text-sm leading-relaxed">
          {lines.map((line) => (
            <li key={line}><bdi>{line}</bdi></li>
          ))}
        </ul>
      )}
      {view.mealOptions.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm chrome-ink-2">
          {view.mealOptions.map((line) => (
            <li key={line}><bdi>{line}</bdi></li>
          ))}
        </ul>
      )}

      <h3 className="mt-6 text-base font-bold">
        {dict.agentAnalyticsAttention}
      </h3>
      {view.risks.length === 0 ? (
        <p className="mt-2 text-sm leading-relaxed chrome-ink-2">
          {dict.agentAnalyticsNoRisks}
        </p>
      ) : (
        <ul className="mt-3 space-y-4">
          {view.risks.map((risk) => (
            <li key={risk.kind}>
              <p className="text-xs font-bold uppercase tracking-wide chrome-accent-text">
                {risk.severityLabel}
              </p>
              <p className="mt-1 text-sm leading-relaxed">
                <bdi>{risk.text}</bdi>
              </p>
              {risk.actionText && (
                <p className="mt-1 text-sm font-semibold">
                  <bdi>{risk.actionText}</bdi>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-5 text-sm leading-relaxed chrome-ink-2">
        {dict.agentAnalyticsHumanNote}
      </p>
    </section>
  );
}
