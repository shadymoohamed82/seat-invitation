"use client";

/**
 * Ask-the-assistant panel (flag on only — the page 404s while
 * off). The organizer sees the room's chosen occasion (the
 * shared selection, visible in the select below and movable
 * here) and a new name; tapping prepare asks the assistant to
 * *prepare* that rename through the existing propose API.
 * Nothing is renamed, sent or executed here: the prepared
 * change waits in the approvals list for the organizer's own
 * decision on the exact change.
 *
 * The own-events list and selection are the parent's one load,
 * passed down — this panel fetches no event list of its own.
 * Tenant isolation is the server's: the propose route re-checks
 * ownership before creating anything. This component sends no
 * account id and shows no server error detail.
 */
import { useRef, useState } from "react";
import type { Dict } from "@/lib/i18n-core";
import { csrfHeaders } from "@/lib/host-client";
import {
  checkRenameProposal, proposalIdempotencyKey,
  type OwnedEventSelection,
} from "./agent-panel-view";

export default function ProposePanel(
  { dict, selection, onProposed }: {
    dict: Dict;
    selection: OwnedEventSelection;
    onProposed?: () => void;
  },
) {
  const { events, loadError, eventId } = selection;
  const setEventId = selection.onEventChange;
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // One key per prepare intent: a retry of the same intent replays
  // the original pending proposal instead of preparing a second.
  // Bound to the occasion: the shared selection can move from
  // another region without this panel's changed() running, and a
  // replay must never rename the old occasion under the new one.
  const intentKey = useRef<string | null>(null);
  const intentFor = useRef("");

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
    if (intentFor.current !== check.eventId) {
      intentFor.current = check.eventId;
      intentKey.current = null;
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
      const data = await res.json().catch(() => null) as
        { proposal?: unknown } | null;
      const isRecord = (v: unknown): v is Record<string, unknown> =>
        !!v && typeof v === "object" && !Array.isArray(v);
      if (!res.ok || !isRecord(data?.proposal)) {
        // Malformed 200: no "prepared" claim, draft + idempotency
        // key kept so the retry replays instead of duplicating.
        setError(dict.agentProposeError);
        return;
      }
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
      {/* A failed own-events load is named once by the parent
          (notice + in-place retry); here it only suppresses the
          "no events" claim — failure never reads as empty. */}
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
