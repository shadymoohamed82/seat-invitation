"use client";

/**
 * Agent approvals panel (flag on only — the page 404s while off).
 * Each card shows the exact change in plain words; approving
 * sends back the binding hash that was displayed, so the server
 * can prove the decision fits that input and nothing else. All
 * authority is server-side; this component only renders what the
 * owner-scoped API returns. Nothing is sent anywhere from here.
 *
 * Failure honesty (the room's contract): a first load that
 * fails is the load-failed notice with an in-place Try again,
 * never "nothing waiting"; a refresh that fails after requests
 * are on screen keeps them visible, names the failure, and
 * offers the same retry — known requests are never cleared
 * into an empty claim, and stale is never shown as fresh. A
 * refused/failed decision is its own line (agentApprovalsError)
 * beside the refreshed list, distinct from a load failure.
 */
import { useCallback, useEffect, useState } from "react";
import type { Dict, Lang } from "@/lib/i18n-core";
import { csrfHeaders } from "@/lib/host-client";
import { ErrorNotice } from "@/components/ui";
import {
  approvalDecisionOutcome, approvalIsExpired, venueCountsLine,
} from "./agent-panel-view";

type Summary =
  | { kind: "events.rename"; eventId: string; eventName: string | null; newName: string }
  | { kind: "invitation.design-propose" | "seating.propose";
      eventId: string; eventName: string | null;
      label: { en: string; ar: string } }
  | { kind: "venue.layout-propose"; eventId: string;
      eventName: string | null; label: { en: string; ar: string };
      tables: number | null; seats: number | null }
  | { kind: "unknown"; toolName: string };

interface PendingApproval {
  taskId: string;
  toolName: string;
  expiresAt: string | null;
  expired: boolean;
  bindingHash: string;
  summary: Summary;
}

async function api(path: string, init?: RequestInit): Promise<Response> {
  return fetch(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...csrfHeaders(),
      ...(init?.headers ?? {}),
    },
  });
}

export default function ApprovalsPanel(
  { dict, lang, refreshKey = 0, hideTitle = false }:
  { dict: Dict; lang: Lang; refreshKey?: number; hideTitle?: boolean },
) {
  const [approvals, setApprovals] = useState<PendingApproval[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Decision refused/failed (list itself may be fresh) vs the
  // list load failing (known list retained, labelled stale).
  const [error, setError] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api("/api/agent/approvals");
      if (!res.ok) { setLoadError(true); return; }
      const data = (await res.json().catch(() => null)) as
        { approvals?: unknown } | null;
      // Malformed 200 keeps the known list + stale retry; it is
      // never "nothing waiting" and never a render crash.
      if (!Array.isArray(data?.approvals) ||
          !data.approvals.every((a) => !!a && typeof a === "object" &&
            typeof (a as PendingApproval).taskId === "string" &&
            typeof (a as PendingApproval).bindingHash === "string" &&
            !!(a as PendingApproval).summary &&
            typeof (a as PendingApproval).summary === "object")) {
        setLoadError(true);
        return;
      }
      setLoadError(false);
      setApprovals(data.approvals as PendingApproval[]);
    } catch {
      // Network failure reads as a load failure with the known
      // list kept — never cleared, never stuck loading.
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);
  // Reloads when a proposal was just prepared above, so the new
  // request is waiting here without a page refresh.
  useEffect(() => { void load(); }, [load, refreshKey]);

  async function decide(item: PendingApproval, decision: "approve" | "reject") {
    setBusyId(item.taskId);
    setError(false);
    setNotice(null);
    try {
      const res = await api(`/api/agent/approvals/${item.taskId}`, {
        method: "POST",
        body: JSON.stringify({ decision, bindingHash: item.bindingHash }),
      });
      // Refused (expired, already decided, changed): refresh so
      // the stale card clears instead of erroring forever; the
      // decision error stays its own line beside the list (and
      // if that refresh also fails, the retained list is
      // labelled stale with its own retry).
      if (!res.ok) { await load(); setError(true); return; }
      const data = (await res.json().catch(() => null)) as
        { task?: { status?: string } } | null;
      const outcome = approvalDecisionOutcome(
        decision, data?.task?.status);
      await load();
      if (outcome === "error") { setError(true); return; }
      setNotice(outcome === "done"
        ? dict.agentApprovalsDone
        : dict.agentApprovalsRejected);
    } catch {
      setError(true);
    } finally {
      setBusyId(null);
    }
  }

  const summaryText = (item: PendingApproval): string => {
    const s = item.summary;
    if (s.kind === "unknown") return dict.agentApprovalsUnknown;
    if (s.kind !== "events.rename") {
      const label = lang === "ar" ? s.label.ar : s.label.en;
      return s.eventName ? `${s.eventName} — ${label}` : label;
    }
    return s.eventName
      ? dict.agentApprovalsRename
          .replace("{event}", s.eventName)
          .replace("{name}", s.newName)
      : dict.agentApprovalsRenamePlain.replace("{name}", s.newName);
  };

  const expiryText = (item: PendingApproval): string | null => {
    if (approvalIsExpired(item, Date.now())) {
      return dict.agentApprovalsExpired;
    }
    if (!item.expiresAt) return null;
    const time = new Intl.DateTimeFormat(
      lang === "ar" ? "ar-EG" : "en-GB",
      { hour: "2-digit", minute: "2-digit" },
    ).format(new Date(item.expiresAt));
    return dict.agentApprovalsExpires.replace("{time}", time);
  };

  return (
    <section id="agent-approvals" className="scroll-mt-24" aria-labelledby={hideTitle ? undefined : "agent-approvals-title"}>
      {!hideTitle && (
        <h2 id="agent-approvals-title" className="text-lg font-bold">
          {dict.agentApprovalsTitle}
        </h2>
      )}
      <div className="mt-4 space-y-4">
      {error && (
        <p className="text-sm font-semibold" role="alert">
          {dict.agentApprovalsError}
        </p>
      )}
      {loadError && (
        <ErrorNotice
          title={approvals === null
            ? dict.loadFailedTitle : dict.error}
          reason={dict.loadFailedWhy}
          onRetry={() => void load()} retryBusy={loading}
        />
      )}
      {notice && (
        <p className="text-sm font-semibold" role="status">{notice}</p>
      )}
      {approvals === null && !loadError && (
        <p className="text-sm chrome-ink-2" role="status">
          {dict.loading}
        </p>
      )}
      {approvals !== null && approvals.length === 0
        && !error && !loadError && (
        <p className="text-sm leading-relaxed chrome-ink-2">
          {dict.agentApprovalsEmpty}
        </p>
      )}
      {(approvals ?? []).map((item) => {
        const canApprove = !approvalIsExpired(item, Date.now())
          && item.summary.kind !== "unknown";
        const expiry = expiryText(item);
        return (
          <section key={item.taskId} className="chrome-card p-5">
            <p className="text-base font-semibold leading-relaxed">
              <bdi>{summaryText(item)}</bdi>
            </p>
            {item.summary.kind === "venue.layout-propose" && (() => {
              const counts = venueCountsLine(
                lang, item.summary.tables, item.summary.seats);
              return counts ? (
                <p className="mt-1 text-sm font-semibold">{counts}</p>
              ) : null;
            })()}
            {expiry && (
              <p className="mt-1 text-sm chrome-ink-2">{expiry}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-3">
              {canApprove && (
                <button
                  type="button"
                  disabled={busyId !== null}
                  className="btn-gold min-h-11 rounded-full px-5 py-3 text-sm font-bold"
                  onClick={() => void decide(item, "approve")}
                >
                  {dict.agentApprovalsApprove}
                </button>
              )}
              <button
                type="button"
                disabled={busyId !== null}
                className="chrome-btn-secondary min-h-11 rounded-full px-5 py-3 text-sm font-bold"
                onClick={() => void decide(item, "reject")}
              >
                {dict.agentApprovalsReject}
              </button>
            </div>
          </section>
        );
      })}
      </div>
    </section>
  );
}
