"use client";

/**
 * Operator erasure queue + support break-glass (market-gaps2
 * slice B). Holds NO authority: rendered only inside the
 * operator page after the server is_operator check, and every
 * call re-checks operator + CSRF + fresh step-up + reason on
 * the server. Erasure execution additionally needs the typed
 * ERASE confirm here and a prior approval there. Counts and
 * the requester's email only — no guest data exists on this
 * surface. Nothing is sent automatically.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice } from "@/components/ui";
import { noticeForCode } from "@/lib/error-ui";
import { csrfHeaders } from "@/lib/host-client";
import type { OperatorErasureQueueItem } from "@/features/account-data";
import type { SupportGrant } from "@/features/access";

interface Notice { title: string; reason?: string; action?: string }

export default function OperatorErasureSupport({
  initialQueue, initialGrants,
}: {
  initialQueue: OperatorErasureQueueItem[];
  initialGrants: SupportGrant[];
}) {
  const { dict } = useLang();
  const [queue, setQueue] = useState(initialQueue);
  const [grants, setGrants] = useState(initialGrants);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState("");
  const [eventId, setEventId] = useState("");
  const [minutes, setMinutes] = useState("30");
  const [summary, setSummary] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function call(
    url: string, body?: unknown,
  ): Promise<Record<string, unknown> | null> {
    setBusy(true); setNotice(null); setDone(null);
    try {
      const res = await fetch(url, {
        method: body === undefined ? "GET" : "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (!res.ok) {
        setNotice(noticeForCode(dict, String(data.code ?? ""), res.status));
        return null;
      }
      return data;
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    const q = await call("/api/operator/erasure");
    if (q && Array.isArray(q.queue)) {
      setQueue(q.queue as OperatorErasureQueueItem[]);
    } else if (q) setNotice(noticeForCode(dict, "", 0));
    const g = await call("/api/operator/support-access");
    if (g && Array.isArray(g.grants)) {
      setGrants(g.grants as SupportGrant[]);
    } else if (g) setNotice(noticeForCode(dict, "", 0));
  }

  async function act(id: string, action: "approve" | "reject" | "execute") {
    const data = await call(`/api/operator/erasure/${encodeURIComponent(id)}`, {
      action, reason, ...(action === "execute" ? { confirm } : {}),
    });
    if (data && typeof data.status === "string") {
      setDone(dict.operatorActionDone);
      setConfirm("");
      await refresh();
    } else if (data) setNotice(noticeForCode(dict, "", 0));
  }

  async function grant() {
    const data = await call("/api/operator/support-access", {
      eventId: eventId.trim(), reason,
      minutes: Number(minutes) || undefined,
    });
    if (data && data.grant && typeof data.grant === "object") {
      setDone(dict.operatorActionDone);
      await refresh();
    } else if (data) setNotice(noticeForCode(dict, "", 0));
  }

  async function use(id: string) {
    const data = await call(`/api/operator/support-access/${encodeURIComponent(id)}`);
    if (data && data.counts && typeof data.counts === "object") {
      setSummary(JSON.stringify(data.counts));
    } else if (data) setNotice(noticeForCode(dict, "", 0));
  }

  async function revoke(id: string) {
    const data = await call(
      `/api/operator/support-access/${encodeURIComponent(id)}`, { reason });
    if (data && data.grant && typeof data.grant === "object") {
      setDone(dict.operatorActionDone);
      setSummary(null);
      await refresh();
    } else if (data) setNotice(noticeForCode(dict, "", 0));
  }

  const inputCls = "mt-1 w-full rounded-xl border px-3 py-2 text-sm";
  const inputStyle = { borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))", background: "transparent" };
  const btnCls = "rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50";

  return (
    <>
      <section id="operator-erasure" className="mt-8 rounded-2xl border p-5"
        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }} aria-label={dict.operatorErasureTitle}>
        <h2 className="chrome-title text-2xl">{dict.operatorErasureTitle}</h2>
        <p className="mt-1 text-sm chrome-ink-2">{dict.operatorErasureBody}</p>
        <label className="mt-4 block text-sm">
          {dict.operatorReasonLabel}
          <input className={inputCls} style={inputStyle} value={reason}
            onChange={(e) => setReason(e.target.value)} />
        </label>
        {queue.length === 0 ? (
          <p className="mt-4 text-sm chrome-ink-2">{dict.operatorErasureEmpty}</p>
        ) : queue.map((item) => (
          <article key={item.id} className="mt-4 rounded-xl border p-4"
            style={{ borderColor: "var(--brand-gold)33" }}>
            <p className="text-sm font-bold">{item.accountEmail}</p>
            <p className="text-sm chrome-ink-2">
              {item.status} · {dict.operatorOverviewEvents}: {item.preview.counts.events}
              {" · "}{dict.operatorOverviewGuests}: {item.preview.counts.guests}
              {" · "}{dict.operatorOverviewSessions}: {item.preview.counts.sessions}
            </p>
            {item.preview.blockers.length > 0 && (
              <p className="text-sm">
                {dict.operatorErasureBlockers}:{" "}
                {item.preview.blockers.map((b) => `${b.code} (${b.count})`).join(", ")}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {item.status === "pending" && (
                <>
                  <button type="button" className={btnCls} disabled={busy}
                    onClick={() => act(item.id, "approve")}>
                    {dict.operatorErasureApprove}
                  </button>
                  <button type="button" className={btnCls} disabled={busy}
                    onClick={() => act(item.id, "reject")}>
                    {dict.operatorErasureReject}
                  </button>
                </>
              )}
              {item.status === "approved" && (
                <>
                  <label className="text-sm">
                    {dict.operatorErasureConfirmLabel} <code>ERASE</code>
                    <input className={inputCls} style={inputStyle} value={confirm}
                      onChange={(e) => setConfirm(e.target.value)} />
                  </label>
                  <button type="button" className={btnCls}
                    disabled={busy || confirm !== "ERASE"}
                    onClick={() => act(item.id, "execute")}>
                    {dict.operatorErasureExecute}
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </section>

      <section id="operator-support" className="mt-8 rounded-2xl border p-5"
        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }} aria-label={dict.operatorSupportTitle}>
        <h2 className="chrome-title text-2xl">{dict.operatorSupportTitle}</h2>
        <p className="mt-1 text-sm chrome-ink-2">{dict.operatorSupportBody}</p>
        <label className="mt-4 block text-sm">
          {dict.operatorSupportEventLabel}
          <input className={inputCls} style={inputStyle} value={eventId}
            onChange={(e) => setEventId(e.target.value)} />
        </label>
        <label className="mt-3 block text-sm">
          {dict.operatorSupportMinutesLabel}
          <input className={inputCls} style={inputStyle} value={minutes}
            inputMode="numeric" onChange={(e) => setMinutes(e.target.value)} />
        </label>
        <button type="button" className={`${btnCls} mt-4`} disabled={busy}
          onClick={grant}>
          {dict.operatorSupportGrantButton}
        </button>
        {grants.length === 0 ? (
          <p className="mt-4 text-sm chrome-ink-2">{dict.operatorSupportEmpty}</p>
        ) : grants.map((g) => (
          <article key={g.id} className="mt-4 rounded-xl border p-4"
            style={{ borderColor: "var(--brand-gold)33" }}>
            <p className="text-sm">
              {g.eventId} · {g.state} · {dict.operatorColExpires}: {g.expiresAt}
            </p>
            {g.state === "active" && (
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={btnCls} disabled={busy}
                  onClick={() => use(g.id)}>
                  {dict.operatorSupportUseButton}
                </button>
                <button type="button" className={btnCls} disabled={busy}
                  onClick={() => revoke(g.id)}>
                  {dict.operatorRevokeButton}
                </button>
              </div>
            )}
          </article>
        ))}
        {summary && <p className="mt-3 text-sm">{summary}</p>}
      </section>

      {notice ? <div className="mt-6"><ErrorNotice {...notice} /></div> : null}
      {done && <p className="mt-4 text-sm" role="status">{done}</p>}
    </>
  );
}
