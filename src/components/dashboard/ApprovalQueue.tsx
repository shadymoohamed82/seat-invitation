"use client";

/**
 * Approval queue (v2.8 Wave 2, control dial §c.2) — the dashboard
 * workspace for seat-pick requests in approval mode.
 *
 * A queue of 100+ requests is a job, not a chip: full rows (guest +
 * party size, requested Table · Seat, time requested, rule flags),
 * oldest first, filters by table / flag, per-row approve/decline
 * (decline takes an optional one-line reason the guest sees), and
 * bulk actions — "Approve all clean" (primary), "Approve all"
 * (two-tap, count + warning, hard-blocked stay blocked), select +
 * "Approve selected (n)". A hard-blocked request is shown blocked,
 * never approvable. The auto-approve-clean checkbox lives in
 * Settings, not here.
 *
 * Refresh (S-17, full-team round Phase 2): fetch on mount + whenever
 * the dashboard's version tick sees a change (refreshSignal, driven
 * by useDashboard's approvalRefresh). The version fingerprint now
 * carries the hold-request count, so a new request, an approval, or
 * a denial moves it within one 3 s cycle — this component keeps NO
 * interval of its own, so the dashboard polls once per tick, not
 * twice. Decide/bulk actions still reload directly. The parent also
 * gets the live count via onCountChange for the "Needs you" strip.
 */
import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { LoadFailedNotice } from "@/components/ui";
import { StateNotice } from "@/components/shared/room-state";
import { withHost, hostFetch } from "@/lib/host-client"
import { formatEventDateTime } from "@/lib/i18n-client";
import type { VenueTheme } from "@/lib/types";
import {
  approveSelectedRequests,
  parseBulkOutcome,
  parseDecideOutcome,
} from "./approval-queue-outcome";

interface QueueRequest {
  id: string;
  guestName: string;
  partySize: number;
  seatLabel: string;
  tableLabel: string;
  createdAt: string;
  flags: { hard: boolean; soft: boolean; reasons: string[] };
}

type FlagFilter = "all" | "clean" | "soft" | "blocked";

/**
 * Design44 R1: a 200 whose body is not exactly
 * `{ holdRequests: QueueRequest[] }` is a load failure, never an
 * empty queue — `data.holdRequests ?? []` dressed a malformed
 * response up as "no requests" (and wiped the known list on a
 * malformed refresh). Every field the rows render is checked;
 * anything else returns null and the caller names the failure.
 */
function parseHoldRequests(data: unknown): QueueRequest[] | null {
  if (!data || typeof data !== "object") return null;
  const list = (data as { holdRequests?: unknown }).holdRequests;
  if (!Array.isArray(list)) return null;
  for (const row of list) {
    if (!row || typeof row !== "object") return null;
    const r = row as Record<string, unknown>;
    const flags = r.flags as Record<string, unknown> | null;
    if (
      typeof r.id !== "string" || typeof r.guestName !== "string"
      || typeof r.seatLabel !== "string" || typeof r.tableLabel !== "string"
      || typeof r.createdAt !== "string"
      || !Number.isFinite(Date.parse(r.createdAt))
      || typeof r.partySize !== "number" || !Number.isFinite(r.partySize)
      || !flags || typeof flags !== "object"
      || typeof flags.hard !== "boolean" || typeof flags.soft !== "boolean"
      || !Array.isArray(flags.reasons)
      || !flags.reasons.every((reason) => typeof reason === "string")
    ) return null;
  }
  return list as QueueRequest[];
}

export default function ApprovalQueue({
  eventId,
  theme,
  onCountChange,
  refreshSignal,
  active,
}: {
  eventId: string;
  theme: VenueTheme;
  /** Guests room is the active place: no approvals fetch outside it. */
  active: boolean;
  onCountChange?: (count: number) => void;
  /** S-17: increments whenever the dashboard version tick sees a
   * change — reload the queue then (no own interval). */
  refreshSignal: number;
}) {
  const { dict, lang } = useLang();
  const [requests, setRequests] = useState<QueueRequest[]>([]);
  const [filter, setFilter] = useState<FlagFilter>("all");
  const [tableFilter, setTableFilter] = useState<string>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [declineFor, setDeclineFor] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const [approveAllArmed, setApproveAllArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  // Save honesty: a failed decide/bulk/load is shown, never silence
  // and never dressed up as a decline or an empty queue.
  const [actionError, setActionError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadBusy, setLoadBusy] = useState(false);

  const load = useCallback(async () => {
    setLoadBusy(true);
    try {
      const res = await hostFetch(`/api/events/${eventId}/approvals`, eventId, {
        cache: "no-store",
      });
      if (!res.ok) { setLoadFailed(true); return; }
      // Malformed 200 = named failure: keep the last known list
      // and count, offer retry in place — never an empty queue.
      const next = parseHoldRequests(await res.json());
      if (!next) { setLoadFailed(true); return; }
      setRequests(next);
      setLoadFailed(false);
      onCountChange?.(next.length);
    } catch {
      // Offline — keep the last queue, retry on the next refresh;
      // but never claim an unloaded queue is empty.
      setLoadFailed(true);
    } finally {
      setLoadBusy(false);
    }
  }, [eventId, onCountChange]);

  // S-17: no own interval — reload on mount and whenever the
  // dashboard version tick reports a change (refreshSignal). A new
  // request, an approval, or a denial moves the version fingerprint,
  // so the queue is at most one 3 s cycle behind, as before — with
  // half the requests. Offline: keep the last queue, retry on the
  // next signal (load() also runs after every decide/bulk).
  useEffect(() => {
    if (!active) return;
    load();
  }, [load, refreshSignal, active]);

  async function decide(requestId: string, approve: boolean, reason?: string | null) {
    setBusy(true);
    setResult(null);
    setActionError(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/approvals`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, approve, reason: reason ?? null }),
      });
      // Success only on the real shape: a malformed 200 (wrong
      // request, status contradicting the decision, unparseable
      // body) is a named failure — keep the row, the selection
      // and any typed decline reason so the same tap retries.
      const saved = res.ok
        && parseDecideOutcome(
          await res.json().catch(() => null), requestId, approve,
        );
      if (!saved) {
        setActionError(dict.queueActionFailed);
        return;
      }
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(requestId);
        return next;
      });
      setDeclineFor(null);
      setDeclineReason("");
      await load();
    } catch {
      setActionError(dict.queueActionFailed);
    } finally {
      setBusy(false);
    }
  }

  async function bulk(bulk: "approve-clean" | "approve-all" | "decline-all", reason?: string | null) {
    setBusy(true);
    setResult(null);
    setActionError(null);
    setApproveAllArmed(false);
    try {
      const res = await hostFetch(`/api/events/${eventId}/approvals`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bulk, reason: reason ?? null }),
      });
      // `data.approved ?? 0` dressed a malformed 200 up as
      // "Approved 0 · declined 0." and cleared the selection.
      // Only the real four-count shape is a result; anything
      // else names the failure and keeps queue + selection.
      const outcome = res.ok
        ? parseBulkOutcome(await res.json().catch(() => null))
        : null;
      if (!outcome) {
        setActionError(dict.queueActionFailed);
        return;
      }
      setResult(
        dict.queueBulkDone
          .replace("{approved}", String(outcome.approved))
          .replace("{declined}", String(outcome.declined)),
      );
      setSelected(new Set());
      await load();
    } catch {
      setActionError(dict.queueActionFailed);
    } finally {
      setBusy(false);
    }
  }

  async function approveSelected() {
    setBusy(true);
    setResult(null);
    setActionError(null);
    try {
      const ids = [...selected].filter((id) => {
        const row = requests.find((r) => r.id === id);
        return row !== undefined && !row.flags.hard;
      });
      const outcome = await approveSelectedRequests(ids, async (id) => {
        const res = await hostFetch(`/api/events/${eventId}/approvals`, eventId, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requestId: id, approve: true }),
        });
        if (!res.ok) return false;
        return parseDecideOutcome(
          await res.json().catch(() => null), id, true,
        );
      });
      if (outcome.approved > 0) {
        setResult(
          dict.queueBulkDone
            .replace("{approved}", String(outcome.approved))
            .replace("{declined}", "0"),
        );
      }
      if (outcome.failedIds.length > 0) setActionError(dict.queueActionFailed);
      // Failed rows stay selected so one tap retries exactly them.
      setSelected(new Set(outcome.failedIds));
      await load();
    } finally {
      setBusy(false);
    }
  }

  const cleanCount = requests.filter((r) => !r.flags.hard && !r.flags.soft).length;
  const softCount = requests.filter((r) => !r.flags.hard && r.flags.soft).length;
  const blockedCount = requests.filter((r) => r.flags.hard).length;
  const tables = Array.from(new Set(requests.map((r) => r.tableLabel))).sort();
  const visible = requests.filter((r) => {
    if (tableFilter !== "all" && r.tableLabel !== tableFilter) return false;
    if (filter === "clean") return !r.flags.hard && !r.flags.soft;
    if (filter === "soft") return !r.flags.hard && r.flags.soft;
    if (filter === "blocked") return r.flags.hard;
    return true;
  });

  // Design40 S2: no seat requests, no section — an empty serif card
  // under the guest list is a ghost. A failed load or a just-finished
  // bulk result still speaks (never silence dressed as empty).
  const idleEmpty = !requests.length && !loadFailed && !result && !actionError;
  if (idleEmpty) return null;
  return (
    <section
      id="seat-requests"
      className="mt-6 border-t pt-4"
      style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
    >
      {/* No bare counter: Needs-you already counts these people
          with their unit; the rows below are the list itself. */}
      <h2 className="text-base font-bold">{dict.queueTitle}</h2>
      {result && <StateNotice tone="success" className="mt-2">{result}</StateNotice>}
      {actionError && (
        <StateNotice tone="danger" className="mt-2">{actionError}</StateNotice>
      )}
      {loadFailed && (
        <LoadFailedNotice onRetry={() => void load()} retryBusy={loadBusy} />
      )}
      {requests.length === 0 ? (
        // A failed load already spoke above; only a real empty
        // queue (or a just-finished result) says "empty".
        !loadFailed && (
          <p className="mt-2 text-sm chrome-ink-2">{dict.queueEmpty}</p>
        )
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => bulk("approve-clean")}
              disabled={busy || cleanCount === 0}
              className="btn-primary rounded-full px-4 py-2 text-sm font-bold"
            >
              {dict.queueApproveClean.replace("{count}", String(cleanCount))}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!approveAllArmed) {
                  setApproveAllArmed(true);
                  return;
                }
                bulk("approve-all");
              }}
              disabled={busy || requests.length - blockedCount === 0}
              className="btn-secondary rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"
              style={{
                borderColor: approveAllArmed ? "var(--chrome-danger-hairline)" : `${theme.gold}88`,
                color: approveAllArmed ? "var(--chrome-danger)" : undefined,
              }}
            >
              {approveAllArmed
                ? dict.queueApproveAllWarn
                    .replace("{count}", String(requests.length - blockedCount))
                    .replace("{soft}", String(softCount))
                : dict.queueApproveAll.replace("{count}", String(requests.length - blockedCount))}
            </button>
            {selected.size > 0 && (
              <button
                type="button"
                onClick={approveSelected}
                disabled={busy}
                className="btn-secondary rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"
                style={{ borderColor: `${theme.gold}88` }}
              >
                {dict.queueApproveSelected.replace("{count}", String(selected.size))}
              </button>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {(
              [
                ["all", dict.queueFilterAll],
                ["clean", dict.queueFilterClean],
                ["soft", dict.queueFilterSoft],
                ["blocked", dict.queueFilterBlocked],
              ] as [FlagFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                aria-pressed={filter === key}
                className="btn-secondary rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={{
                  borderColor: filter === key ? theme.gold : `${theme.gold}44`,
                  background: filter === key ? `${theme.gold}22` : undefined,
                }}
              >
                {label}
              </button>
            ))}
            <select
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value)}
              className="btn-secondary rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
              aria-label={dict.queueFilterTableLabel}
            >
              <option value="all">{dict.queueFilterAll}</option>
              {tables.map((t) => (
                <option key={t} value={t}>
                  {dict.queueFilterTable.replace("{table}", t)}
                </option>
              ))}
            </select>
          </div>
          <ul className="mt-3 space-y-2">
            {visible.map((r) => {
              const blocked = r.flags.hard;
              return (
                <li
                  key={r.id}
                  className="rounded-xl border p-3"
                  style={{ borderColor: `${theme.gold}44` }}
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={selected.has(r.id)}
                      disabled={blocked}
                      onChange={(e) =>
                        setSelected((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(r.id);
                          else next.delete(r.id);
                          return next;
                        })
                      }
                      aria-label={r.guestName}
                      className="mt-1 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {r.guestName} ·{" "}
                        {dict.queuePartySize.replace("{count}", String(r.partySize))}
                      </p>
                      <p className="text-sm chrome-ink-2">
                        {dict.waitingSeat
                          .replace("{table}", r.tableLabel)
                          .replace("{seat}", r.seatLabel)}
                      </p>
                      <p className="text-xs chrome-ink-3">
                        {dict.queueRequested.replace(
                          "{date}",
                          formatEventDateTime(new Date(r.createdAt), lang),
                        )}
                      </p>
                      {r.flags.soft && !blocked && (
                        <p className="mt-1 text-xs font-semibold" style={{ color: "var(--chrome-accent-strong)" }}>
                          {dict.queueFlagSoft}
                        </p>
                      )}
                      {blocked && (
                        <p className="mt-1 text-xs font-semibold" style={{ color: "var(--chrome-danger)" }}>
                          {dict.queueFlagHard}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col gap-1">
                      <button
                        type="button"
                        onClick={() => decide(r.id, true)}
                        disabled={busy || blocked}
                        className="btn-secondary rounded-full border px-3 py-1.5 text-xs font-bold disabled:opacity-40"
                        style={{ borderColor: `${theme.gold}88` }}
                      >
                        {dict.queueApprove}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (declineFor === r.id) {
                            decide(r.id, false, declineReason || null);
                          } else {
                            setDeclineFor(r.id);
                            setDeclineReason("");
                          }
                        }}
                        disabled={busy}
                        className="btn-secondary rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                        style={{ borderColor: "var(--chrome-danger-hairline)", color: "var(--chrome-danger)" }}
                      >
                        {dict.queueDecline}
                      </button>
                    </div>
                  </div>
                  {declineFor === r.id && (
                    <div className="mt-2">
                      <label
                        htmlFor={`queue-decline-reason-${r.id}`}
                        className="block text-xs chrome-ink-2"
                      >
                        {dict.queueDeclineReason}
                      </label>
                      <input
                        id={`queue-decline-reason-${r.id}`}
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                        placeholder={dict.queueDeclineReasonPlaceholder}
                        maxLength={200}
                        className="mt-1 min-h-11 w-full rounded-xl border px-3 py-2 text-sm"
                        style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {visible.length === 0 && (
            // Requests exist — only this filter matches none.
            // queueEmpty here would claim nobody is waiting.
            <p className="mt-2 text-sm chrome-ink-2">{dict.queueFilterEmpty}</p>
          )}
          {blockedCount > 0 && (
            <p className="mt-2 text-xs chrome-ink-3">{dict.queueHardBlockedNote}</p>
          )}
        </>
      )}
    </section>
  );
}
