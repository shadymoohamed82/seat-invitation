"use client";

/**
 * Host gate — the screen a visitor sees when they open a dashboard
 * URL without a valid host secret (v1.2 — P0-3, secret-link auth).
 *
 * Two ways in, both explained in plain language:
 * 1. Paste the host link (or just the secret) — it is checked against
 *    the stored hash; a wrong one says so, plainly.
 * 2. When the event has NO host link yet (events created before v1.2),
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
import { ThemeToggle, CopyButton, ErrorNotice } from "@/components/ui";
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
   * ("This host link doesn't work") instead of silently showing the
   * generic "paste your link" gate. False when no link was supplied
   * at all (then the gate just asks for one).
   */
  invalidLink?: boolean;
}) {
  const { dict } = useLang();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  // v2.5 (B): a wrong host link says so PLAINLY — the error's title
  // is "This host link doesn't work", not "Something went wrong".
  const [error, setError] = useState<{ title: string; reason: string } | null>(
    invalidLink
      ? { title: dict.invalidHostLinkTitle, reason: dict.invalidHostLinkWhy }
      : null,
  );
  const [createdLink, setCreatedLink] = useState<{
    hostLink: string;
    hostSecret: string;
  } | null>(null);

  async function openDashboard() {
    const secret = extractHostSecret(input);
    if (!secret) {
      setError({ title: dict.invalidHostLinkTitle, reason: dict.invalidHostLinkWhy });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/events/${eventId}?host=${encodeURIComponent(secret)}`,
        { cache: "no-store" },
      );
      const data = await res.json();
      if (!res.ok || !data.host) {
        setError({ title: dict.invalidHostLinkTitle, reason: dict.invalidHostLinkWhy });
        return;
      }
      saveHostSecret(eventId, secret);
      onUnlock(secret);
    } catch {
      setError({ title: dict.errorTitle, reason: dict.errorWhy });
    } finally {
      setBusy(false);
    }
  }

  async function createLink() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/events/${eventId}/host-secret`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError({ title: dict.errorTitle, reason: dict.errorWhy });
        return;
      }
      setCreatedLink({ hostLink: data.hostLink, hostSecret: data.hostSecret });
    } catch {
      setError({ title: dict.errorTitle, reason: dict.errorWhy });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-16">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: "#C9A227" }}>
            {dict.hostAccess}
          </p>
          <h1 className="font-serif mt-2 text-4xl font-semibold">{dict.hostGateTitle}</h1>
          <p className="mt-2 text-sm opacity-70">
            {eventName} — {dict.hostGateWhy}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {createdLink ? (
        <div className="mt-6 rounded-2xl border bg-white p-5" style={{ borderColor: "#C9A227" }}>
          <h2 className="font-serif text-xl font-semibold">{dict.hostLink}</h2>
          <p className="mt-1 text-sm opacity-80">{dict.hostGateCreated}</p>
          <p className="mt-2 text-sm opacity-80">{dict.hostAccessWhat}</p>
          <div className="mt-3 flex items-center gap-2 rounded-xl border bg-[#FAF6EF] px-3 py-2">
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
        <div className="mt-6 space-y-4 rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
          <label className="block">
            <span className="eyebrow opacity-70">{dict.hostLink}</span>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={dict.hostGatePlaceholder}
              dir="ltr"
              className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-sm"
              style={{ borderColor: "#C9A22766" }}
            />
          </label>
          {/* v2.2: a visitor without the link must know WHERE it comes
              from — it lives in the Host access panel on the
              dashboard, so they ask the person who created the event
              (v2.5, A15: the "shown once" sentence is gone). Only
              when a link exists. */}
          {hasHostSecret && (
            <p className="text-sm opacity-70">{dict.hostGateWhereFrom}</p>
          )}
          {error && (
            <ErrorNotice
              title={error.title}
              reason={error.reason}
              action={dict.hostGateWhy}
              onDismiss={() => setError(null)}
            />
          )}
          <button
            type="button"
            onClick={openDashboard}
            disabled={busy || !input.trim()}
            className="btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide disabled:opacity-50"
          >
            {busy ? dict.loading : dict.hostGateButton}
          </button>
          {!busy && !input.trim() && (
            <p className="text-center text-sm opacity-70">{dict.enterHostLinkFirst}</p>
          )}
          {!hasHostSecret && (
            <div className="border-t pt-4 text-center">
              <p className="text-sm opacity-70">{dict.hostGateNoLink}</p>
              <button
                type="button"
                onClick={createLink}
                disabled={busy}
                className="mt-2 rounded-full border px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
                style={{ borderColor: "#C9A22788" }}
              >
                {dict.hostGateCreate}
              </button>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
