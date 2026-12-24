"use client";

/**
 * Wiring for the analytics panel (flag on only — the page 404s
 * while off, so no ghost section ever renders). The own-events
 * list and the chosen occasion are the parent's one load and
 * shared selection, passed down (visible selector when there
 * are several; moving it moves every region); this loader
 * reads that occasion's counts-only analysis from the
 * owner-scoped analytics route. The panel itself stays
 * presentational; this loader only fetches the analysis.
 *
 * No events = no section at all (the propose card above already
 * explains that state, and a failed event-list load is named
 * once by the parent); a failed/malformed analysis read names
 * the failure and offers Try again in place (Design44 R1) —
 * retrying re-runs this same load for the same occasion.
 * Nothing is sent, applied or decided here, and no account id
 * ever leaves the browser — tenant is the session.
 */
import { useEffect, useState } from "react";
import type { Dict, Lang } from "@/lib/i18n-core";
import { csrfHeaders } from "@/lib/host-client";
import { LoadFailedNotice } from "@/components/ui";
import type { EventAnalytics } from "@/lib/shared/analytics-intelligence";
import AnalyticsPanel from "./AnalyticsPanel";
import {
  parseEventAnalytics, type OwnedEventSelection,
} from "./agent-panel-view";

export default function AnalyticsLoader(
  { dict, lang, selection }: {
    dict: Dict; lang: Lang; selection: OwnedEventSelection;
  },
) {
  const { events, eventId } = selection;
  const setEventId = selection.onEventChange;
  const [analysis, setAnalysis] = useState<EventAnalytics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  // Design44 R1: Try again bumps this and the effect re-runs the
  // same load — a failed read is never a dead end.
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!eventId) return;
    let live = true;
    setLoading(true);
    setError(false);
    // Never show one event's counts under another's name.
    setAnalysis(null);
    void (async () => {
      try {
        const res = await fetch(
          `/api/agent/analytics/${encodeURIComponent(eventId)}`,
          { cache: "no-store", headers: { ...csrfHeaders() } },
        );
        if (!res.ok) throw new Error("load failed");
        const parsed = parseEventAnalytics(await res.json());
        if (!live) return;
        if (!parsed) { setError(true); setAnalysis(null); return; }
        setAnalysis(parsed);
      } catch {
        if (live) { setError(true); setAnalysis(null); }
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [eventId, retryTick]);

  if (!events || events.length === 0) return null;
  return (
    <div className="space-y-4">
      {events.length > 1 && (
        <div>
          <label htmlFor="agent-analytics-event" className="text-sm font-bold">
            {dict.agentProposeEvent}
          </label>
          <select
            id="agent-analytics-event"
            className="chrome-input mt-2 w-full px-4 py-3 text-base"
            value={eventId}
            onChange={(event) => setEventId(event.target.value)}
          >
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {error && (
        <LoadFailedNotice
          onRetry={() => setRetryTick((tick) => tick + 1)}
          retryBusy={loading}
        />
      )}
      {loading && !analysis && !error && (
        <p className="text-sm chrome-ink-2" role="status">
          {dict.loading}
        </p>
      )}
      <AnalyticsPanel dict={dict} lang={lang} analysis={analysis} />
    </div>
  );
}
