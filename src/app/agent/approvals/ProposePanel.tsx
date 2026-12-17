"use client";

/**
 * Ask-the-assistant panel (flag on only — the page 404s while
 * off). The organizer picks one of their own events and a new
 * name; tapping prepare asks the assistant to *prepare* that
 * rename through the existing propose API. Nothing is renamed,
 * sent or executed here: the prepared change waits in the
 * approvals list below for the organizer's own decision.
 *
 * Tenant isolation is the server's: the event list comes from the
 * signed-in account's own events, and the propose route re-checks
 * ownership before creating anything. This component sends no
 * account id and shows no server error detail.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Dict } from "@/lib/i18n-core";
import { csrfHeaders } from "@/lib/host-client";
import {
  checkRenameProposal, proposalIdempotencyKey,
  type OwnedEventOption,
} from "./agent-panel-view";

function ownedEvents(data: unknown): OwnedEventOption[] {
  if (!data || typeof data !== "object") return [];
  const events = (data as { events?: unknown }).events;
  if (!Array.isArray(events)) return [];
  return events.filter((event): event is OwnedEventOption =>
    !!event && typeof event === "object"
    && typeof (event as OwnedEventOption).id === "string"
    && typeof (event as OwnedEventOption).name === "string");
}

export default function ProposePanel(
  { dict, onProposed }: { dict: Dict; onProposed?: () => void },
) {
  const [events, setEvents] = useState<OwnedEventOption[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [eventId, setEventId] = useState("");
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // One key per prepare intent: a retry of the same intent replays
  // the original pending proposal instead of preparing a second.
  const intentKey = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) throw new Error("load failed");
      const mine = ownedEvents(await res.json());
      setEvents(mine);
      // A single event needs no choosing; with several, the
      // organizer chooses — never a silent pick among many.
      if (mine.length === 1) setEventId(mine[0].id);
    } catch {
      setLoadError(true);
      setEvents([]);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  function changed(next: () => void) {
    intentKey.current = null;
    setNotice(null);
    setError(null);
    next();
  }

  async function prepare() {
    const current = events?.find((event) => event.id === eventId);
    const check = checkRenameProposal({
      eventId, newName, currentName: current?.name,
    });
    if (!check.ok) {
      setNotice(null);
      setError(check.reason === "event"
        ? dict.agentProposeEventError
        : check.reason === "same"
          ? dict.agentProposeSameError
          : dict.agentProposeNameError);
      return;
    }
    intentKey.current ??= proposalIdempotencyKey(
      globalThis.crypto?.randomUUID?.() ?? `${Date.now()}`);
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/agent/propose", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...csrfHeaders(),
        },
        body: JSON.stringify({
          toolName: "events.rename",
          input: { eventId: check.eventId, name: check.name },
          idempotencyKey: intentKey.current,
        }),
      });
      if (!res.ok) { setError(dict.agentProposeError); return; }
      intentKey.current = null;
      setNewName("");
      setNotice(dict.agentProposePrepared);
      onProposed?.();
    } catch {
      setError(dict.agentProposeError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="chrome-card p-5" aria-labelledby="agent-propose-title">
      <h2 id="agent-propose-title" className="text-lg font-bold">
        {dict.agentProposeTitle}
      </h2>
      <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
        {dict.agentProposeWhat}
      </p>
      {loadError && (
        <p className="mt-4 text-sm font-semibold" role="alert">
          {dict.agentProposeLoadError}
        </p>
      )}
      {events !== null && events.length === 0 && !loadError && (
        <p className="mt-4 text-sm leading-relaxed chrome-ink-2">
          {dict.agentProposeNoEvents}
        </p>
      )}
      {events !== null && events.length > 0 && (
        <form
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void prepare();
          }}
        >
          <div>
            <label htmlFor="agent-propose-event" className="text-sm font-bold">
              {dict.agentProposeEvent}
            </label>
            <select
              id="agent-propose-event"
              className="chrome-input mt-2 w-full px-4 py-3 text-base"
              value={eventId}
              disabled={busy}
              onChange={(event) =>
                changed(() => setEventId(event.target.value))}
            >
              <option value="">{dict.agentProposeEvent}</option>
              {events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="agent-propose-name" className="text-sm font-bold">
              {dict.agentProposeNewName}
            </label>
            <input
              id="agent-propose-name"
              className="chrome-input mt-2 w-full px-4 py-3 text-base"
              value={newName}
              maxLength={120}
              autoComplete="off"
              aria-describedby="agent-propose-name-hint"
              disabled={busy}
              onChange={(event) =>
                changed(() => setNewName(event.target.value))}
            />
            <p
              id="agent-propose-name-hint"
              className="mt-1 text-sm chrome-ink-2"
            >
              {dict.agentProposeNewNameHint}
            </p>
          </div>
          {error && (
            <p className="text-sm font-semibold" role="alert">{error}</p>
          )}
          {notice && (
            <p className="text-sm font-semibold" role="status">{notice}</p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="btn-gold min-h-11 rounded-full px-5 py-3 text-sm font-bold"
          >
            {busy ? dict.agentProposePreparing : dict.agentProposeButton}
          </button>
        </form>
      )}
    </section>
  );
}
