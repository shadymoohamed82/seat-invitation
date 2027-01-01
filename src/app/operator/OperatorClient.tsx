"use client";

/**
 * Operator client (slice 4 + atlas W2-02): step-up, grant,
 * search, ledger with per-pass actions, audit. Every mutation
 * sends the typed reason and relies on the server's operator +
 * CSRF + step-up gates — this component holds no authority.
 * Copy is dict-only (EN/AR purity); errors render by code via
 * noticeForCode. Counts and account/event names only.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton, ErrorNotice } from "@/components/ui";
import { noticeForCode } from "@/lib/error-ui";
import { csrfHeaders } from "@/lib/host-client";
import type { AuditEntryView, OperatorActivationRequest, OperatorPassView } from "@/features/access";
import OperatorRecovery from "./OperatorRecovery";

interface Notice { title: string; reason?: string; action?: string }

const SOURCES = ["manual", "fiverr", "comp", "grandfathered", "demo", "provider"] as const;
const CAPS = [120, 300, 600] as const;

export default function OperatorClient({
  initialPasses, initialEntries, initialRequests, funnelEnabled,
}: {
  initialPasses: OperatorPassView[];
  initialEntries: AuditEntryView[];
  initialRequests: OperatorActivationRequest[];
  funnelEnabled: boolean;
}) {
  const { dict, lang } = useLang();
  const [passes, setPasses] = useState(initialPasses);
  const [entries, setEntries] = useState(initialEntries);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [steppedUp, setSteppedUp] = useState(false);
  const [target, setTarget] = useState("");
  const [cap, setCap] = useState<number>(120);
  const [source, setSource] = useState<string>("manual");
  const [sourceRef, setSourceRef] = useState("");
  const [reason, setReason] = useState("");
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ id: string; email: string; passCount: number; eventCount: number }[]>([]);
  const [moveTarget, setMoveTarget] = useState("");
  // Slice 6: manual activation — queue + one-time code issue.
  const [requests, setRequests] = useState(initialRequests);
  const [actAccount, setActAccount] = useState("");
  const [actEvent, setActEvent] = useState("");
  const [actChannel, setActChannel] = useState<string>("instapay");
  const [actPrice, setActPrice] = useState("");
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  // Refund/revoke end a customer's pass: first tap arms that exact
  // pass+action, second confirms — never one accidental tap.
  const [armedAction, setArmedAction] = useState<string | null>(null);

  const sourceLabel = (s: string) => ({
    manual: dict.operatorSourceManual, fiverr: dict.operatorSourceFiverr,
    comp: dict.operatorSourceComp, grandfathered: dict.operatorSourceGrandfathered,
    demo: dict.operatorSourceDemo, provider: dict.operatorSourceProvider,
  } as Record<string, string>)[s] ?? s;
  const statusLabel = (s: string) => ({
    available: dict.operatorStatusAvailable, active: dict.operatorStatusActive,
    consumed: dict.operatorStatusConsumed, expired: dict.operatorStatusExpired,
    refunded: dict.operatorStatusRefunded, revoked: dict.operatorStatusRevoked,
  } as Record<string, string>)[s] ?? s;

  const channelLabel = (c: string) => ({
    instapay: dict.activationChannelInstapay, "vodafone-cash": dict.activationChannelVodafoneCash, bank: dict.activationChannelBank,
    fiverr: dict.activationChannelFiverr, paypal: dict.activationChannelPaypal,
  } as Record<string, string>)[c] ?? c;
  const day = (iso: string | null) => iso
    ? new Date(iso).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB")
    : "—";

  async function call(url: string, body?: unknown): Promise<Record<string, unknown> | null> {
    setBusy(true); setNotice(null); setDone(null);
    try {
      const res = await fetch(url, {
        method: body === undefined ? "GET" : "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setNotice(noticeForCode(dict, String(data.code ?? ""), res.status));
        return null;
      }
      return data;
    } catch {
      setNotice(noticeForCode(dict, "", 0));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    const ledger = await call("/api/operator/ledger");
    if (ledger && Array.isArray(ledger.passes)) {
      setPasses(ledger.passes as OperatorPassView[]);
    } else if (ledger) setNotice(noticeForCode(dict, "", 0));
    const audit = await call("/api/operator/audit");
    if (audit && Array.isArray(audit.entries)) {
      setEntries(audit.entries as AuditEntryView[]);
    } else if (audit) setNotice(noticeForCode(dict, "", 0));
  }

  async function stepUp() {
    const data = await call("/api/operator/step-up", { method: "password", password });
    if (data && data.steppedUp === true) {
      setSteppedUp(true); setPassword(""); setDone(dict.operatorStepUpDone);
    } else if (data) setNotice(noticeForCode(dict, "", 0));
  }

  async function grant() {
    const data = await call("/api/operator/passes", {
      targetAccountId: target.trim(), guestCap: cap, source,
      sourceRef: sourceRef.trim() || undefined, reason: reason.trim(),
    });
    if (data && data.pass && typeof data.pass === "object") {
      await refresh(); setDone(dict.operatorPassGranted);
    } else if (data) setNotice(noticeForCode(dict, "", 0));
  }

  async function issueCode() {
    const pounds = Number(actPrice);
    const data = await call("/api/operator/activation-codes", {
      accountId: actAccount.trim(), eventId: actEvent.trim(), guestCap: cap,
      channel: actChannel,
      priceMinor: actPrice.trim() && Number.isFinite(pounds)
        ? Math.round(pounds * 100) : undefined,
      currency: "EGP", reason: reason.trim(),
    });
    if (data && typeof data.code !== "string") {
      // Never show "undefined" as an issued code or flip the row.
      setNotice(noticeForCode(dict, "", 0));
    } else if (data) {
      setIssuedCode(data.code as string);
      setRequests((rows) => rows.map((r) =>
        r.eventId === actEvent.trim() ? { ...r, status: "code_issued" } : r));
    }
  }

  async function search() {
    const data = await call(`/api/operator/search?q=${encodeURIComponent(query.trim())}`);
    if (data && Array.isArray(data.accounts)) {
      setFound(data.accounts as typeof found);
    } else if (data) setNotice(noticeForCode(dict, "", 0));
  }

  function actArmed(pass: OperatorPassView, action: string) {
    const key = `${pass.id}:${action}`;
    if (armedAction !== key) { setArmedAction(key); return; }
    setArmedAction(null);
    void act(pass, action);
  }

  async function act(pass: OperatorPassView, action: string) {
    const body: Record<string, unknown> = { action, reason: reason.trim() };
    if (action === "extend") {
      const base = pass.expiresAt ? new Date(pass.expiresAt).getTime() : Date.now();
      body.expiresAt = new Date(Math.max(base, Date.now()) + 365 * 24 * 3600 * 1000).toISOString();
    }
    if (action === "cap") body.guestCap = cap;
    if (action === "move") body.targetAccountId = moveTarget.trim();
    const data = await call(`/api/operator/passes/${pass.id}`, body);
    if (data && data.pass && typeof data.pass === "object") {
      await refresh(); setDone(dict.operatorActionDone);
    } else if (data) setNotice(noticeForCode(dict, "", 0));
  }

  const card = "mt-6 rounded-2xl border p-5";
  const cardStyle = { borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" };
  const label = "block text-sm font-semibold";
  const field = "mt-1 w-full rounded-xl border px-3 py-2.5 text-base";
  const goldBtn = "btn-secondary rounded-full px-5 py-2.5 text-sm font-bold";
  const primaryBtn = "btn-primary rounded-full px-5 py-2.5 text-sm font-bold";
  const plainBtn = "btn-secondary rounded-full border px-3 py-1.5 text-xs font-bold disabled:opacity-50";

  return (
    <div>
      {notice ? <div className="mt-6"><ErrorNotice {...notice} /></div> : null}
      {done ? <p role="status" className="mt-6 text-sm font-semibold">{done}</p> : null}

      <section className={card} style={cardStyle} aria-label={dict.operatorStepUpTitle}>
        <h2 className="chrome-title text-2xl">{dict.operatorStepUpTitle}</h2>
        <p className="mt-1 text-sm chrome-ink-2">{dict.operatorStepUpBody}</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <label className={label} htmlFor="op-password">{dict.operatorPasswordLabel}</label>
            <input id="op-password" type="password" autoComplete="current-password"
              className={field} value={password}
              onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button type="button" className={primaryBtn} disabled={busy || !password} onClick={stepUp}>
            {dict.operatorStepUpButton}
          </button>
        </div>
        {steppedUp ? <p className="mt-3 text-sm font-semibold">{dict.operatorStepUpDone}</p> : null}
      </section>

      <OperatorRecovery />

      {funnelEnabled ? (
      <section id="operator-activation" className={card} style={cardStyle} aria-label={dict.operatorActivationTitle}>
        <h2 className="chrome-title text-2xl">{dict.operatorActivationTitle}</h2>
        <p className="mt-1 text-sm chrome-ink-2">{dict.operatorActivationBody}</p>
        <h3 className="mt-5 text-sm font-bold uppercase tracking-widest">
          {dict.operatorActivationQueueTitle}
        </h3>
        {requests.length === 0 ? (
          <p className="mt-2 text-sm chrome-ink-2">{dict.operatorActivationQueueEmpty}</p>
        ) : (
          <ul className="mt-2 space-y-2 text-sm">
            {requests.map((r) => (
              <li key={r.requestId}>
                <button type="button" className="inline-flex min-h-11 items-center text-start underline"
                  onClick={() => { setActAccount(r.accountId); setActEvent(r.eventId); setActChannel(r.channel); }}>
                  <span dir="ltr">{r.accountEmail ?? r.accountId}</span>
                  {" · "}{r.eventName ?? r.eventId}{" · "}{channelLabel(r.channel)}
                  {" · "}{day(r.createdAt)}
                </button>
                {r.note ? <span className="chrome-ink-2"> — {r.note}</span> : null}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="op-act-account">{dict.operatorActivationAccountLabel}</label>
            <input id="op-act-account" className={field} value={actAccount}
              onChange={(e) => setActAccount(e.target.value)} dir="ltr" />
          </div>
          <div>
            <label className={label} htmlFor="op-act-event">{dict.operatorActivationEventLabel}</label>
            <input id="op-act-event" className={field} value={actEvent}
              onChange={(e) => setActEvent(e.target.value)} dir="ltr" />
          </div>
          <div>
            <label className={label} htmlFor="op-act-channel">{dict.operatorActivationChannelLabel}</label>
            <select id="op-act-channel" className={field} value={actChannel}
              onChange={(e) => setActChannel(e.target.value)}>
              {["instapay", "vodafone-cash", "bank", "fiverr", "paypal"].map((c) => (
                <option key={c} value={c}>{channelLabel(c)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="op-act-price">{dict.operatorActivationPriceLabel}</label>
            <input id="op-act-price" className={field} value={actPrice} inputMode="decimal"
              onChange={(e) => setActPrice(e.target.value)} dir="ltr" />
          </div>
        </div>
        <button type="button" className={`${goldBtn} mt-4`}
          disabled={busy || !actAccount.trim() || !actEvent.trim()} onClick={issueCode}>
          {dict.operatorActivationButton}
        </button>
        {issuedCode ? (
          <div className="mt-5" role="status">
            <p className="font-mono text-xl font-bold" dir="ltr">{issuedCode}</p>
            <p className="mt-1 text-sm chrome-ink-2">{dict.operatorActivationCodeOnce}</p>
            <div className="mt-2">
              <CopyButton text={issuedCode} label={dict.activationCodeLabel} />
            </div>
          </div>
        ) : null}
      </section>
      ) : null}

      <section className={card} style={cardStyle} aria-label={dict.operatorGrantTitle}>
        <h2 className="chrome-title text-2xl">{dict.operatorGrantTitle}</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="op-target">{dict.operatorTargetLabel}</label>
            <input id="op-target" className={field} value={target}
              onChange={(e) => setTarget(e.target.value)} dir="ltr" />
          </div>
          <div>
            <label className={label} htmlFor="op-cap">{dict.operatorCapLabel}</label>
            <select id="op-cap" className={field} value={cap}
              onChange={(e) => setCap(Number(e.target.value))}>
              {CAPS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="op-source">{dict.operatorSourceLabel}</label>
            <select id="op-source" className={field} value={source}
              onChange={(e) => setSource(e.target.value)}>
              {SOURCES.map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="op-ref">{dict.operatorSourceRefLabel}</label>
            <input id="op-ref" className={field} value={sourceRef}
              onChange={(e) => setSourceRef(e.target.value)} dir="ltr" />
          </div>
          <div className="sm:col-span-2">
            <label className={label} htmlFor="op-reason">{dict.operatorReasonLabel}</label>
            <input id="op-reason" className={field} value={reason}
              onChange={(e) => setReason(e.target.value)} />
          </div>
        </div>
        <button type="button" className={`${goldBtn} mt-4`} disabled={busy || !target.trim()}
          aria-busy={busy} onClick={grant}>
          {dict.operatorGrantButton}
        </button>
        {!busy && !target.trim() && (
          <p className="chrome-ink-2 mt-2 text-sm">{dict.operatorEnterTargetFirst}</p>
        )}
        <div className="mt-6 flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <label className={label} htmlFor="op-search">{dict.operatorSearchLabel}</label>
            <input id="op-search" className={field} value={query}
              onChange={(e) => setQuery(e.target.value)} />
          </div>
          <button type="button" className={plainBtn} disabled={busy || !query.trim()} onClick={search}>
            {dict.operatorSearchButton}
          </button>
        </div>
        {found.length ? (
          <ul className="mt-3 space-y-1 text-sm">
            {found.map((a) => (
              <li key={a.id}>
                <button type="button" className="inline-flex min-h-11 items-center underline" dir="ltr"
                  onClick={() => setTarget(a.id)}>{a.email}</button>
                {" · "}{dict.operatorSearchCounts
                  .replace("{passes}", String(a.passCount))
                  .replace("{events}", String(a.eventCount))}
              </li>
            ))}
          </ul>
        ) : null}
      </section>


      {/* Rebuild38: ledger + audit are reference, folded last —
          needs queues above are the operating surface. */}
      <details data-operator-reference className={card} style={cardStyle}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-base font-bold [&::-webkit-details-marker]:hidden">
          {dict.operatorLedgerTitle} · {dict.operatorAuditTitle}
          <span aria-hidden className="chrome-ink-2">⌄</span>
        </summary>
      <section className={card} style={cardStyle} aria-label={dict.operatorLedgerTitle}>
        <h2 className="chrome-title text-2xl">{dict.operatorLedgerTitle}</h2>
        <div className="mt-4">
          <label className={label} htmlFor="op-move">{dict.operatorMoveTargetLabel}</label>
          <input id="op-move" className={field} value={moveTarget}
            onChange={(e) => setMoveTarget(e.target.value)} dir="ltr" />
        </div>
        {passes.length === 0 ? (
          <p className="mt-4 text-sm chrome-ink-2">{dict.operatorEmptyLedger}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {passes.map((pass) => (
              <li key={pass.id} className="rounded-xl border p-3" style={{ borderColor: "var(--brand-gold)33" }}>
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                  <span className="break-all font-semibold" dir="ltr">{pass.accountEmail ?? "—"}</span>
                  <span>{dict.operatorColCap}: {pass.guestCap}</span>
                  <span>{statusLabel(pass.status)}</span>
                  <span>{sourceLabel(pass.source)}</span>
                  <span className="chrome-ink-2">{dict.operatorColGranted}: {day(pass.grantedAt)}</span>
                  <span className="chrome-ink-2">{dict.operatorColExpires}: {day(pass.expiresAt)}</span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <button type="button" className={plainBtn} disabled={busy}
                    aria-pressed={armedAction === `${pass.id}:refund`}
                    onClick={() => actArmed(pass, "refund")}>
                    {armedAction === `${pass.id}:refund` ? `${dict.operatorRefundButton}?` : dict.operatorRefundButton}
                  </button>
                  <button type="button" className={plainBtn} disabled={busy}
                    aria-pressed={armedAction === `${pass.id}:revoke`}
                    onClick={() => actArmed(pass, "revoke")}>
                    {armedAction === `${pass.id}:revoke` ? `${dict.operatorRevokeButton}?` : dict.operatorRevokeButton}
                  </button>
                  <button type="button" className={plainBtn} disabled={busy}
                    onClick={() => act(pass, "extend")}>{dict.operatorExtendButton}</button>
                  <button type="button" className={plainBtn} disabled={busy}
                    onClick={() => act(pass, "cap")}>{dict.operatorCapButton}</button>
                  <button type="button" className={plainBtn} disabled={busy || !moveTarget.trim()}
                    onClick={() => act(pass, "move")}>{dict.operatorMoveButton}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card} style={cardStyle} aria-label={dict.operatorAuditTitle}>
        <h2 className="chrome-title text-2xl">{dict.operatorAuditTitle}</h2>
        {entries.length === 0 ? (
          <p className="mt-4 text-sm chrome-ink-2">{dict.operatorEmptyAudit}</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead>
                <tr className="border-b" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
                  <th className="py-2 pe-3 text-start">{dict.operatorColWhen}</th>
                  <th className="py-2 pe-3 text-start">{dict.operatorColAction}</th>
                  <th className="py-2 text-start">{dict.operatorColReason}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className="border-b" style={{ borderColor: "var(--brand-gold)22" }}>
                    <td className="py-2.5 pe-3">{day(entry.createdAt)}</td>
                    <td className="break-all py-2.5 pe-3" dir="ltr">{entry.action}</td>
                    <td className="break-words py-2.5">{entry.reason ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </details>
    </div>
  );
}
