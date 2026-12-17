"use client";

/**
 * Wiring for the analytics panel (flag on only — the page 404s
 * while off, so no ghost section ever renders). Loads the
 * signed-in account's own events, defaults to the most recent
 * one (the /api/auth/me order) with a visible selector when
 * there are several, and reads that event's counts-only
 * analysis from the owner-scoped analytics route. The panel
 * itself stays presentational; this loader only fetches.
 *
 * No events = no section at all (the propose card above already
 * explains that state). A failed event-list load also stays
 * silent here for the same reason; a failed analysis read says
 * so plainly. Nothing is sent, applied or decided here, and no
 * account id ever leaves the browser — tenant is the session.
 */
import { useEffect, useState } from "react";
import type { Dict, Lang } from "@/lib/i18n-core";
import { csrfHeaders } from "@/lib/host-client";
import type { EventAnalytics } from "@/lib/shared/analytics-intelligence";
import AnalyticsPanel from "./AnalyticsPanel";
import {
  ownedEvents, parseEventAnalytics, type OwnedEventOption,
} from "./agent-panel-view";

export default function AnalyticsLoader(
  { dict, lang }: { dict: Dict; lang: Lang },
) {
  const [events, setEvents] = useState<OwnedEventOption[] | null>(null);
  const [eventId, setEventId] = useState("");
  const [analysis, setAnalysis] = useState<EventAnalytics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!res.ok) throw new Error("load failed");
        const mine = ownedEvents(await res.json());
        if (!live) return;
        setEvents(mine);
        if (mine.length > 0) setEventId(mine[0].id);
      } catch {
        if (live) setEvents([]);
      }
    })();
    return () => { live = false; };
  }, []);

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
  }, [eventId]);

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
        <p className="text-sm font-semibold" role="alert">
          {dict.teamError}
        </p>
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
