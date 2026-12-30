"use client";
import Link from "next/link";

/**
 * Host gate — the screen a visitor sees when they open a dashboard
 * URL without a valid host secret (v1.2 — P0-3, secret-link auth).
 *
 * Two ways in, both explained in plain language:
 * 1. Paste the management link (or just the secret) — it is checked against
 *    the stored hash; a wrong one says so, plainly.
 * 2. When the event has NO management link yet (events created before v1.2),
 *    create one here. The new link is also kept in the Host access
 *    panel on the dashboard — it is not shown once and lost (v2.5,
 *    A15).
 *
 * The gate never says "access denied" and stops there: it always says
 * what to do next. And it never reveals whether a secret exists beyond
 * the one fact the button needs (hasHostSecret).
 */
import { useState } from "react";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, CopyButton, ErrorNotice, PendingSpinner } from "@/components/ui";
import { extractHostSecret } from "@/lib/sanitize";
import { saveHostSecret } from "@/lib/host-client";

export default function HostGate({
  eventId,
  hasHostSecret,
  eventName,
  onUnlock,
  invalidLink,
}: {
  eventId: string;
  hasHostSecret: boolean;
  eventName: string;
  /** Called with the verified secret once the host is in. */
  onUnlock: (secret: string) => void;
  /**
   * v2.5 (B): the host arrived WITH a link (?host= in the URL or a
   * saved secret) and it was rejected — say so on the gate itself
   * ("This management link doesn't work") instead of silently showing the
   * generic "paste your link" gate. False when no link was supplied
   * at all (then the gate just asks for one).
   */
  invalidLink?: boolean;
}) {
  const { dict } = useLang();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  // L-01: which action is busy — the three buttons share one `busy`
  // flag, but each names its own verb while it runs (signing in /
  // recovering / creating), so the pending label is specific, never
  // bare "Loading". Cleared in every finally below.
  const [busyAction, setBusyAction] = useState<"open" | "recover" | "create" | null>(null);
  // v2.5 (B): a wrong management link says so PLAINLY — the error's title
  // is "This management link doesn't work", not "Something went wrong".
  const [error, setError] = useState<{ title: string; reason: string; action?: string } | null>(
    invalidLink
      ? { title: dict.invalidHostLinkTitle, reason: dict.invalidHostLinkWhy }
      : null,
  );
  const [createdLink, setCreatedLink] = useState<{
    hostLink: string;
    hostSecret: string;
  } | null>(null);
  // v2.6 (P0-1): the lost-link way back in — a recovery code
  // provisions a FRESH host secret (the old link dies). No secret
  // is needed to call it; a wrong code is refused with no hint.
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveredLink, setRecoveredLink] = useState<{
    hostLink: string;
    hostSecret: string;
  } | null>(null);

  async function recover() {
    if (!recoveryCode.trim() || busy) return;
    setBusy(true);
    setBusyAction("recover");
    setError(null);
    try {
      const res = await fetch(`/api/events/${eventId}/recover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recoveryCode: recoveryCode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError({
          title: dict.recoveryCodeWrong,
          reason: dict.recoveryCodeWhy,
        });
        return;
      }
      if (typeof data.hostLink !== "string" || !data.hostLink ||
          typeof data.hostSecret !== "string" || !data.hostSecret) {
        setError({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
        return;
      }
      setRecoveredLink({ hostLink: data.hostLink, hostSecret: data.hostSecret });
    } catch {
      // v2.23 (F8): a failed request gets a WHAT NEXT, not just a title.
      setError({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  }

  async function openDashboard() {
    const secret = extractHostSecret(input);
    if (!secret) {
      setError({ title: dict.invalidHostLinkTitle, reason: dict.invalidHostLinkWhy });
      return;
    }
    setBusy(true);
    setBusyAction("open");
    setError(null);
    try {
      const res = await fetch(
        `/api/events/${eventId}?host=${encodeURIComponent(secret)}`,
        { cache: "no-store" },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.host !== true) {
        setError({ title: dict.invalidHostLinkTitle, reason: dict.invalidHostLinkWhy });
        return;
      }
      saveHostSecret(eventId, secret);
      onUnlock(secret);
    } catch {
      // v2.23 (F8): a failed request gets a WHAT NEXT, not just a title.
      setError({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  }

  async function createLink() {
    setBusy(true);
    setBusyAction("create");
    setError(null);
    try {
      const res = await fetch(`/api/events/${eventId}/host-secret`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Security A: proof of ownership — the recovery code when
        // entered; a signed-in owner session also proves it.
        body: JSON.stringify(
          recoveryCode.trim() ? { recoveryCode: recoveryCode.trim() } : {},
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || typeof data.hostLink !== "string" || !data.hostLink ||
          typeof data.hostSecret !== "string" || !data.hostSecret) {
        setError({
          title: dict.errorTitle,
          reason: res.status === 403 ? dict.hostGateProofNeeded : dict.errorWhy,
        });
        return;
      }
      setCreatedLink({ hostLink: data.hostLink, hostSecret: data.hostSecret });
    } catch {
      // v2.23 (F8): a failed request gets a WHAT NEXT, not just a title.
      setError({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  }

  return (
    <main className="room-interior mx-auto max-w-xl px-4 ai-icon-safe-area pt-16">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow eyebrow-gold">
            {dict.hostAccess}
          </p>
          <h1 className="chrome-title mt-2 text-4xl">{dict.hostGateTitle}</h1>
          <p className="mt-2 text-sm chrome-ink-2">
            {eventName} — {dict.hostGateWhy}
          </p>
          <p className="mt-3"><Link href="/home" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">{dict.navOrganizerHome}</Link></p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {createdLink ? (
        <div className="mt-6 rounded-2xl border bg-[var(--chrome-surface)] p-5" style={{ borderColor: "var(--chrome-accent-solid)" }}>
          <h2 className="chrome-title text-xl">{dict.hostLink}</h2>
          <p className="mt-1 text-sm chrome-ink-2">{dict.hostGateCreated}</p>
          <p className="mt-2 text-sm chrome-ink-2">{dict.hostAccessWhat}</p>
          <div className="mt-3 flex items-center gap-2 rounded-xl border bg-[var(--chrome-bg)] px-3 py-2">
            <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
              {createdLink.hostLink}
            </code>
            <CopyButton text={createdLink.hostLink} label={dict.copyLink} />
          </div>
          <button
            type="button"
            onClick={() => {
              saveHostSecret(eventId, createdLink.hostSecret);
              onUnlock(createdLink.hostSecret);
            }}
            className="btn-gold mt-4 w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide"
          >
            {dict.hostGateButton}
          </button>
        </div>
      ) : (
        <>
        {/* Account first (settled 2026-12-14): sign-in is the way
            in; the old management link is labelled recovery in a
            disclosure below, never the headline instruction. */}
        <section className="chrome-card mt-6 p-5" data-host-gate-signin>
          <h2 className="chrome-title text-xl">{dict.accountSignIn}</h2>
          <p className="mt-1 text-sm leading-relaxed chrome-ink-2">{dict.hostGateSignInWhat}</p>
          <Link href="/home"
            className="btn-gold mt-4 inline-flex min-h-11 items-center rounded-full px-6 py-3 text-sm font-bold">
            {dict.accountSignIn}
          </Link>
        </section>
        <details className="mt-4 rounded-2xl border p-5" data-host-gate-legacy
          style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }} open={invalidLink || undefined}>
          <summary className="min-h-11 cursor-pointer text-sm font-bold">{dict.hostGateLegacyTitle}</summary>
          <p className="mt-2 text-sm leading-relaxed chrome-ink-2">{dict.hostGateLegacyWhat}</p>
        <div className="mt-4 space-y-4">
          <label className="block">
            <span className="eyebrow chrome-ink-2">{dict.hostLink}</span>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={dict.hostGatePlaceholder} autoComplete="off" spellCheck={false} aria-invalid={error ? true : undefined}
              dir="ltr"
              className="mt-2 w-full rounded-xl border bg-[var(--chrome-surface)] px-4 py-3 text-sm"
              style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
            />
          </label>
          {/* v2.2: a visitor without the link must know WHERE it comes
              from — it lives in the Host access panel on the
              dashboard, so they ask the person who created the event
              (v2.5, A15: the "shown once" sentence is gone). Only
              when a link exists. */}
          {hasHostSecret && (
            <p className="text-sm chrome-ink-2">{dict.hostGateWhereFrom}</p>
          )}
          {error && (
            <ErrorNotice
              title={error.title}
              reason={error.reason}
              action={error.action ?? dict.hostGateWhy}
              onDismiss={() => setError(null)}
            />
          )}
          <button
            type="button"
            onClick={openDashboard}
            disabled={busy || !input.trim()}
            aria-busy={busyAction === "open"}
            className={`btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide ${busyAction === "open" ? "btn-shimmer" : "disabled:opacity-50"}`}
          >
            {busyAction === "open" ? (
              <span className="inline-flex items-center justify-center gap-2">
                <PendingSpinner />
                {dict.pendingSigningIn}
              </span>
            ) : (
              dict.hostGateButton
            )}
          </button>
          {!busy && !input.trim() && (
            <p className="text-center text-sm chrome-ink-2">{dict.enterHostLinkFirst}</p>
          )}
          {/* v2.6 (P0-1): lost the management link? The recovery code
              from creation gets you back in — no Shady needed. */}
          <div className="border-t pt-4">
            <p className="text-sm font-bold">{dict.recoveryTitle}</p>
            <p className="mt-1 text-sm chrome-ink-2">{dict.recoveryCodeWhy}</p>
            {recoveredLink ? (
              <div className="mt-3">
                <p className="text-sm font-semibold">{dict.recoveryNewLink}</p>
                <div className="mt-2 flex items-center gap-2 rounded-xl border bg-[var(--chrome-bg)] px-3 py-2">
                  <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
                    {recoveredLink.hostLink}
                  </code>
                  <CopyButton text={recoveredLink.hostLink} label={dict.copyLink} />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    saveHostSecret(eventId, recoveredLink.hostSecret);
                    onUnlock(recoveredLink.hostSecret);
                  }}
                  className="btn-gold mt-3 w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide"
                >
                  {dict.hostGateButton}
                </button>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                  placeholder={dict.recoveryCodeLabel}
                  dir="ltr"
                  autoComplete="off"
                  className="min-w-0 flex-1 rounded-xl border bg-[var(--chrome-surface)] px-4 py-3 text-center font-mono text-sm tracking-[0.15em]"
                  style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                />
                <button
                  type="button"
                  onClick={recover}
                  disabled={busy || !recoveryCode.trim()}
                  aria-busy={busyAction === "recover"}
                  className={`pill-action rounded-full border px-4 py-3 text-sm font-semibold ${busyAction === "recover" ? "btn-shimmer" : "disabled:opacity-50"}`}
                  style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                >
                  {busyAction === "recover" ? (
                    <span className="inline-flex items-center gap-2">
                      <PendingSpinner />
                      {dict.pendingRecoveringLink}
                    </span>
                  ) : (
                    dict.recoveryUse
                  )}
                </button>
              </div>
            )}
          </div>
          {!hasHostSecret && (
            <div className="border-t pt-4 text-center">
              <p className="text-sm chrome-ink-2">{dict.hostGateNoLink}</p>
              <button
                type="button"
                onClick={createLink}
                disabled={busy}
                aria-busy={busyAction === "create"}
                className={`pill-action mt-2 rounded-full border px-5 py-2.5 text-sm font-semibold ${busyAction === "create" ? "btn-shimmer" : "disabled:opacity-50"}`}
                style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
              >
                {busyAction === "create" ? (
                  <span className="inline-flex items-center gap-2">
                    <PendingSpinner />
                    {dict.pendingCreatingLink}
                  </span>
                ) : (
                  dict.hostGateCreate
                )}
              </button>
            </div>
          )}
        </div>
        </details>
        </>
      )}
    </main>
  );
}
