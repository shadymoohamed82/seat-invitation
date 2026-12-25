"use client";

/**
 * The visible organizer agent surface. In the order a person
 * thinks (Waheed: emotion first, one distinct element — the
 * teddy in the page hero — one next step per section, choice
 * diet): what the assistant can do, ask for a proposal, decide
 * what is waiting, read the checks and counts.
 *
 * Everything here talks to the existing owner-scoped agent
 * routes only (propose / approvals / checks / analytics).
 * Asking prepares a pending proposal; the decision stays the
 * organizer's tap on the existing approvals panel. Nothing is
 * applied, sent or decided by this component, and no account
 * id ever leaves the browser — tenant is the session.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Armchair, ClipboardCheck, Map as MapIcon, Palette, Pencil,
  TrendingUp, Users, type LucideIcon,
} from "lucide-react";
import type { Dict, Lang } from "@/lib/i18n-core";
import { csrfHeaders } from "@/lib/host-client";
import type { PaletteMood } from "@/lib/agent-design";
import { agentCopy, type AgentCapabilityId } from "./agent-copy";
import {
  AGENT_CAPABILITIES, buildProposalRequest, checksView,
  parseEventChecks, proposalRequestKey,
  type ChecksView, type ProposalKind,
} from "./agent-surface-view";
import {
  ownedEvents, type OwnedEventOption, type OwnedEventSelection,
} from "./approvals/agent-panel-view";
import AnalyticsLoader from "./approvals/AnalyticsLoader";
import ApprovalsPanel from "./approvals/ApprovalsPanel";
import ProposePanel from "./approvals/ProposePanel";

const CAPABILITY_ICON: Record<AgentCapabilityId, LucideIcon> = {
  design: Palette,
  venue: MapIcon,
  seating: Armchair,
  guestQuality: Users,
  readiness: ClipboardCheck,
  analytics: TrendingUp,
  rename: Pencil,
};

const MOODS: readonly PaletteMood[] = [
  "warm", "cool", "garden", "night", "minimal", "romantic",
];

export type AgentSurfacePart = "all" | "watching" | "done";

export default function AgentSurface({
  dict, lang, part = "all", onProposed, selection,
}: {
  dict: Dict;
  lang: Lang;
  /** Room zones (S6): watching = ask, done = checks/analytics.
   *  "all" keeps the standalone surface whole. Approvals live in
   *  the room's Waiting zone, never duplicated here in part mode. */
  part?: AgentSurfacePart;
  onProposed?: () => void;
  /** The room's one own-events load + occasion selection, passed
   *  down so every region reads the same occasion. Absent only
   *  standalone ("all"), where this surface owns the one load
   *  itself and still passes it to its panels — no child ever
   *  re-fetches /api/auth/me. */
  selection?: OwnedEventSelection;
}) {
  const copy = agentCopy[lang];
  const [refreshKey, setRefreshKey] = useState(0);
  const [ownEvents, setOwnEvents] =
    useState<OwnedEventOption[] | null>(null);
  const [ownLoadError, setOwnLoadError] = useState(false);
  const [ownEventId, setOwnEventId] = useState("");
  const events = selection ? selection.events : ownEvents;
  const loadError = selection ? selection.loadError : ownLoadError;
  const eventId = selection ? selection.eventId : ownEventId;
  const setEventId = selection ? selection.onEventChange : setOwnEventId;
  const childSelection: OwnedEventSelection = selection ?? {
    events, loadError, eventId, onEventChange: setOwnEventId,
  };
  const [kind, setKind] = useState<ProposalKind>("design");
  const [mood, setMood] = useState<"" | PaletteMood>("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<ChecksView | null>(null);
  const [checksError, setChecksError] = useState(false);
  // One key per prepare intent: a retry replays the original
  // pending proposal instead of preparing a second one. The key
  // is bound to kind+occasion: the shared selection can move
  // from another region (analytics/rename) without this form's
  // changed() running, and a replay must never prepare the old
  // occasion's proposal under the new one's name.
  const intentKey = useRef<string | null>(null);
  const intentFor = useRef("");

  const loadOwn = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) throw new Error("load failed");
      const mine = ownedEvents(await res.json());
      if (!mine) throw new Error("load shape");
      setOwnEvents(mine);
      setOwnLoadError(false);
      setOwnEventId((prev) =>
        mine.some((event) => event.id === prev)
          ? prev : mine[0]?.id ?? "");
    } catch {
      setOwnLoadError(true);
      setOwnEvents((prev) => prev ?? []);
    }
  }, []);
  useEffect(() => {
    // In the room the parent owns this load; standalone only.
    if (!selection) void loadOwn();
  }, [selection, loadOwn]);

  useEffect(() => {
    // Watching renders no checks; never fetch what is not shown
    // (Done reads the same shared occasion once).
    if (part === "watching" || !eventId) { setChecks(null); return; }
    let live = true;
    setChecks(null);
    setChecksError(false);
    void (async () => {
      try {
        const res = await fetch(
          `/api/agent/checks/${encodeURIComponent(eventId)}`,
          { cache: "no-store", headers: { ...csrfHeaders() } },
        );
        if (!res.ok) throw new Error("load failed");
        const parsed = parseEventChecks(await res.json());
        if (!live) return;
        if (!parsed) { setChecksError(true); return; }
        setChecks(checksView(lang, parsed));
      } catch {
        if (live) setChecksError(true);
      }
    })();
    return () => { live = false; };
  }, [eventId, lang, part]);

  const changed = useCallback((next: () => void) => {
    intentKey.current = null;
    setNotice(null);
    setError(null);
    next();
  }, []);

  async function prepare() {
    const built = buildProposalRequest(
      kind === "design"
        ? { kind, eventId, ...(mood ? { mood } : {}) }
        : kind === "venue"
          ? { kind, eventId, description }
          : { kind, eventId },
    );
    if (!built.ok) {
      setNotice(null);
      setError(built.reason === "event" ? copy.errorEvent
        : built.reason === "mood" ? copy.errorMood
          : copy.errorDescription);
      return;
    }
    const intentScope = `${kind}:${eventId}`;
    if (intentFor.current !== intentScope) {
      intentFor.current = intentScope;
      intentKey.current = null;
    }
    intentKey.current ??= proposalRequestKey(
      kind, globalThis.crypto?.randomUUID?.() ?? `${Date.now()}`);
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
          toolName: built.toolName,
          input: built.input,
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
        setError(copy.prepareError);
        return;
      }
      intentKey.current = null;
      setNotice(copy.prepared);
      setRefreshKey((key) => key + 1);
      onProposed?.();
    } catch {
      setError(copy.prepareError);
    } finally {
      setBusy(false);
    }
  }

  const kindLabel = (value: ProposalKind) =>
    value === "design" ? copy.kindDesign
      : value === "venue" ? copy.kindVenue : copy.kindSeating;

  return (
    <div className={part === "all" ? "mt-8 space-y-10" : "space-y-6"}>
      {part === "all" && (
      <section aria-labelledby="agent-capabilities-title">
        <h2 id="agent-capabilities-title" className="text-lg font-bold">
          {copy.capabilitiesTitle}
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {AGENT_CAPABILITIES.map((capability) => {
            const Icon = CAPABILITY_ICON[capability.id];
            const card = copy.capabilities[capability.id];
            return (
              <article key={capability.id} className="chrome-card p-5">
                <div className="flex items-center gap-3">
                  <Icon aria-hidden className="h-5 w-5 shrink-0" />
                  <h3 className="text-base font-bold">{card.title}</h3>
                </div>
                <p className="mt-2 text-sm leading-relaxed chrome-ink-2">
                  {card.what}
                </p>
                <p className="mt-2 text-sm leading-relaxed">
                  {card.never}
                </p>
                <a
                  href={`#${capability.anchor}`}
                  className="chrome-btn-secondary mt-4 inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-bold"
                >
                  {card.action}
                </a>
              </article>
            );
          })}
        </div>
      </section>
      )}

      {part !== "done" && (
      <section
        id="agent-request"
        className="chrome-card scroll-mt-24 p-5"
        aria-labelledby="agent-request-title"
      >
        <h2 id="agent-request-title" className="text-lg font-bold">
          {copy.requestTitle}
        </h2>
        <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
          {copy.requestWhat}
        </p>
        {/* In the room the parent owns the one load-failed
            notice + retry; standalone this surface says it here,
            with the same in-place retry — never reload advice. */}
        {loadError && !selection && (
          <div className="mt-4">
            <p className="text-sm font-semibold" role="alert">
              {dict.loadFailedTitle}. {dict.loadFailedWhy}
            </p>
            <button
              type="button"
              className="chrome-btn-secondary mt-3 min-h-11 rounded-full px-5 py-3 text-sm font-bold"
              onClick={() => void loadOwn()}
            >
              {dict.tryAgain}
            </button>
          </div>
        )}
        {events !== null && events.length === 0 && !loadError && (
          <p className="mt-4 text-sm leading-relaxed chrome-ink-2">
            {copy.noEvents}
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
              <label htmlFor="agent-request-event" className="text-sm font-bold">
                {copy.eventLabel}
              </label>
              <select
                id="agent-request-event"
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
            <div
              className="flex flex-wrap gap-2"
              role="radiogroup"
              aria-label={copy.requestTitle}
            >
              {(["design", "venue", "seating"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={kind === value}
                  disabled={busy}
                  onClick={() => changed(() => setKind(value))}
                  // Selected state is an accent ring, never a
                  // second gold: the one gold next step on this
                  // section is the prepare button below.
                  style={kind === value ? {
                    borderColor: "var(--chrome-accent-strong)",
                    boxShadow:
                      "inset 0 0 0 1px var(--chrome-accent-strong)",
                  } : undefined}
                  className="chrome-btn-secondary min-h-11 rounded-full px-5 py-3 text-sm font-bold"
                >
                  {kindLabel(value)}
                </button>
              ))}
            </div>
            {kind === "design" && (
              <div>
                <label htmlFor="agent-request-mood" className="text-sm font-bold">
                  {copy.moodLabel}
                </label>
                <select
                  id="agent-request-mood"
                  className="chrome-input mt-2 w-full px-4 py-3 text-base"
                  value={mood}
                  disabled={busy}
                  onChange={(event) => changed(() =>
                    setMood(event.target.value as "" | PaletteMood))}
                >
                  <option value="">{copy.moodAny}</option>
                  {MOODS.map((value) => (
                    <option key={value} value={value}>
                      {copy.moods[value]}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {kind === "venue" && (
              <div>
                <label htmlFor="agent-request-venue" className="text-sm font-bold">
                  {copy.venueLabel}
                </label>
                <textarea
                  id="agent-request-venue"
                  className="chrome-input mt-2 w-full px-4 py-3 text-base"
                  value={description}
                  maxLength={500}
                  rows={3}
                  aria-describedby="agent-request-venue-hint"
                  disabled={busy}
                  onChange={(event) =>
                    changed(() => setDescription(event.target.value))}
                />
                <p
                  id="agent-request-venue-hint"
                  className="mt-1 text-sm chrome-ink-2"
                >
                  {copy.venueHint}
                </p>
              </div>
            )}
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
              {busy ? copy.preparing : copy.prepare}
            </button>
          </form>
        )}
      </section>
      )}

      {part === "all" && (
        <ApprovalsPanel dict={dict} lang={lang} refreshKey={refreshKey} />
      )}

      {part !== "watching" && (
      <>
      <section
        id="agent-checks"
        className="chrome-card scroll-mt-24 p-5"
        aria-labelledby="agent-checks-title"
      >
        <h2 id="agent-checks-title" className="text-lg font-bold">
          {copy.checksTitle}
        </h2>
        <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
          {copy.checksWhat}
        </p>
        {checksError && (
          <p className="mt-4 text-sm font-semibold" role="alert">
            {copy.checksLoadError}
          </p>
        )}
        {checks && (
          <div className="mt-4 space-y-3">
            <p className="text-base font-semibold leading-relaxed">
              {checks.verdictLine}
            </p>
            {checks.daysLine && (
              <p className="text-sm chrome-ink-2">{checks.daysLine}</p>
            )}
            {checks.cleanLine && (
              <p className="text-sm leading-relaxed">{checks.cleanLine}</p>
            )}
            {checks.issueLines.length > 0 && (
              <>
                <h3 className="text-sm font-bold">{copy.issuesTitle}</h3>
                <ul className="list-disc space-y-2 ps-5 text-sm leading-relaxed">
                  {checks.issueLines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </section>

      <div id="agent-analytics" className="scroll-mt-24">
        <AnalyticsLoader dict={dict} lang={lang} selection={childSelection} />
      </div>
      </>
      )}

      {part !== "done" && (
      <div id="agent-rename" className="scroll-mt-24">
        <ProposePanel
          dict={dict}
          selection={childSelection}
          onProposed={() => {
            setRefreshKey((key) => key + 1);
            onProposed?.();
          }}
        />
      </div>
      )}
    </div>
  );
}
