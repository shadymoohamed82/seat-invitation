"use client";

/**
 * Operator recovery (design3 slice 2): the break-glass surface
 * for POST /api/operator/events/[id]/host-secret-recovery, which
 * shipped in design2 without a UI. This component holds NO
 * authority — it renders only inside OperatorClient, which the
 * server page renders only after the is_operator check, and the
 * server re-checks operator + CSRF + fresh step-up + reason on
 * every call (the core re-checks the flag inside its CAS
 * transaction). Deny by default here too: the action stays
 * disabled until an event id, a typed reason and the out-of-band
 * verification box are all present, then needs an explicit
 * confirm step.
 *
 * The one-time result (host link + recovery code) lives only in
 * this component's state: never in storage, the URL, the console
 * or history; it starts masked, copy works without revealing,
 * and Clear wipes it. The raw host secret is never rendered on
 * its own — the link already carries it, one copy is enough.
 * Nothing is sent automatically; the operator hands both values
 * to the verified host by hand.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton, ErrorNotice } from "@/components/ui";
import { noticeForCode } from "@/lib/error-ui";
import { csrfHeaders } from "@/lib/host-client";

interface Notice { title: string; reason?: string; action?: string }
interface RecoveryResult { hostLink: string; recoveryCode: string }

const MASK = "••••••••••••••••";

export default function OperatorRecovery() {
  const { dict } = useLang();
  const [eventId, setEventId] = useState("");
  const [reason, setReason] = useState("");
  const [verified, setVerified] = useState(false);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [result, setResult] = useState<RecoveryResult | null>(null);
  const [revealed, setRevealed] = useState(false);

  // Same floor the core enforces (cleanReason: trimmed, >= 3);
  // the server remains the judge — this only avoids a dead call.
  const ready =
    eventId.trim().length > 0 && reason.trim().length >= 3 && verified;

  function disarm() {
    setArmed(false);
  }

  function clearResult() {
    setResult(null);
    setRevealed(false);
    setEventId("");
    setReason("");
    setVerified(false);
    setArmed(false);
  }

  async function recover() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/operator/events/${encodeURIComponent(eventId.trim())}/host-secret-recovery`,
        {
          method: "POST",
          headers: { ...csrfHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ reason: reason.trim().slice(0, 500) }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        // 409 here has one meaning — the event still has a way
        // back in — so it gets its own words, not the generic
        // conflict notice. Every other code renders by code.
        setNotice(
          data.code === "HOST_SECRET_CONFLICT"
            ? {
                title: dict.operatorRecoveryConflictTitle,
                reason: dict.operatorRecoveryConflictWhy,
                action: dict.operatorRecoveryConflictNext,
              }
            : noticeForCode(dict, String(data.code ?? ""), res.status),
        );
        setArmed(false);
        return;
      }
      if (typeof data.hostLink !== "string" || typeof data.recoveryCode !== "string") {
        setNotice(noticeForCode(dict, "", res.status));
        setArmed(false);
        return;
      }
      setResult({ hostLink: data.hostLink, recoveryCode: data.recoveryCode });
      setRevealed(false);
      setArmed(false);
    } catch {
      setNotice(noticeForCode(dict, "", 0));
      setArmed(false);
    } finally {
      setBusy(false);
    }
  }

  const card = "mt-6 rounded-2xl border p-5";
  const cardStyle = { borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" };
  const label = "block text-sm font-semibold";
  const field = "mt-1 w-full rounded-xl border px-3 py-2.5 text-base";
  const goldBtn = "btn-primary rounded-full px-5 py-2.5 text-sm font-bold";
  const plainBtn = "btn-secondary rounded-full border px-3 py-1.5 text-xs font-bold disabled:opacity-50";

  return (
    <section className={card} style={cardStyle} aria-label={dict.operatorRecoveryTitle}>
      <h2 className="chrome-title text-2xl">{dict.operatorRecoveryTitle}</h2>
      <p className="mt-1 text-sm chrome-ink-2">{dict.operatorRecoveryBody}</p>
      <p className="mt-2 text-sm chrome-ink-2">{dict.operatorRecoveryStepUpHint}</p>

      {notice ? <ErrorNotice {...notice} /> : null}

      {result ? (
        <div className="mt-5" role="status">
          <h3 className="text-base font-bold">{dict.operatorRecoveryDoneTitle}</h3>
          <p className="mt-1 text-sm chrome-ink-2">{dict.operatorRecoveryDoneBody}</p>
          <div className="mt-4">
            <p className={label}>{dict.operatorRecoveryLinkLabel}</p>
            <p className="mt-1 break-all font-mono text-sm" dir="ltr">
              {revealed ? result.hostLink : MASK}
            </p>
            <div className="mt-2">
              <CopyButton text={result.hostLink} label={dict.copyLink} />
            </div>
          </div>
          <div className="mt-4">
            <p className={label}>{dict.operatorRecoveryCodeLabel}</p>
            <p className="mt-1 break-all font-mono text-xl font-bold" dir="ltr">
              {revealed ? result.recoveryCode : MASK}
            </p>
            <div className="mt-2">
              <CopyButton text={result.recoveryCode} label={dict.copyCode} />
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" className={plainBtn}
              onClick={() => setRevealed((v) => !v)}>
              {revealed ? dict.operatorRecoveryHideButton : dict.operatorRecoveryRevealButton}
            </button>
            <button type="button" className={goldBtn} onClick={clearResult}>
              {dict.operatorRecoveryClearButton}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-4 grid gap-4">
            <div>
              <label className={label} htmlFor="op-recovery-event">
                {dict.operatorActivationEventLabel}
              </label>
              <input id="op-recovery-event" className={field} value={eventId}
                autoComplete="off" spellCheck={false} dir="ltr"
                onChange={(e) => { setEventId(e.target.value); disarm(); }} />
            </div>
            <div>
              <label className={label} htmlFor="op-recovery-reason">
                {dict.operatorReasonLabel}
              </label>
              <textarea id="op-recovery-reason" className={field} value={reason}
                rows={2} maxLength={500}
                onChange={(e) => { setReason(e.target.value); disarm(); }} />
            </div>
            <label className="flex items-start gap-2.5 text-sm font-semibold">
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0"
                checked={verified}
                onChange={(e) => { setVerified(e.target.checked); disarm(); }} />
              <span>{dict.operatorRecoveryVerifiedLabel}</span>
            </label>
          </div>

          {armed ? (
            <div className="mt-5 rounded-xl border p-4" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
              role="alertdialog" aria-label={dict.operatorRecoveryConfirmTitle}>
              <p className="text-sm font-bold">{dict.operatorRecoveryConfirmTitle}</p>
              <p className="mt-1 text-sm chrome-ink-2">{dict.operatorRecoveryConfirmBody}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={goldBtn} disabled={!ready || busy}
                  onClick={recover}>
                  {dict.operatorRecoveryConfirmButton}
                </button>
                <button type="button" className={plainBtn} disabled={busy}
                  onClick={disarm}>
                  {dict.cancel}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className={`${goldBtn} mt-4`} disabled={!ready || busy}
              onClick={() => setArmed(true)}>
              {dict.operatorRecoveryButton}
            </button>
          )}
        </>
      )}
    </section>
  );
}
