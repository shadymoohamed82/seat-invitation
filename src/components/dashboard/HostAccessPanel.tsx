"use client";

/**
 * Host access (dashboard) — the host link, and regenerating it
 * (v1.2 — P0-3, secret-link auth).
 *
 * The link is shown here with Copy, and the plain-language warning
 * that anyone with it can manage the event. Regenerating creates a
 * new secret and ends the old link immediately — the new link is
 * shown once and must be saved now. Only the hash is ever stored.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton, ErrorNotice } from "@/components/ui";
import { getHostSecret, saveHostSecret, withHost } from "@/lib/host-client";
import type { Event, VenueTheme } from "@/lib/types";

export default function HostAccessPanel({
  event,
  theme,
}: {
  event: Event;
  theme: VenueTheme;
}) {
  const { dict } = useLang();
  const [newLink, setNewLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Regenerating ends the old link — a destructive action, so the
  // button asks twice inline (no native confirm dialog) before it runs.
  const [arming, setArming] = useState(false);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  // The working host link carries this tab's secret. Without it the
  // URL only opens the gate — showing it as "the host link" would be
  // a lie, so when there is no secret in this tab we say so instead.
  const secret = getHostSecret(event.id);
  const currentLink = secret
    ? `${origin}/events/${event.id}?host=${secret}`
    : null;

  async function regenerate() {
    if (!arming) {
      setArming(true);
      return;
    }
    setArming(false);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(withHost(`/api/events/${event.id}/host-secret`, event.id), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? dict.errorWhy);
        return;
      }
      saveHostSecret(event.id, data.hostSecret);
      setNewLink(data.hostLink);
    } catch {
      setError(dict.errorWhy);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="mt-6 rounded-2xl border bg-white/60 p-4"
      style={{ borderColor: `${theme.gold}44` }}
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.hostAccess}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.hostAccessWhat}</p>
      {newLink ? (
        <div className="mt-3">
          <p className="text-sm font-semibold">{dict.hostLinkRegenerated}</p>
          <div className="mt-2 flex items-center gap-2 rounded-xl border bg-[#FAF6EF] px-3 py-2">
            <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
              {newLink}
            </code>
            <CopyButton text={newLink} label={dict.copyLink} />
          </div>
        </div>
      ) : currentLink ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm opacity-70">{dict.hostLink}:</span>
          <code className="break-all rounded-lg bg-black/5 p-2 text-xs" dir="ltr">
            {currentLink}
          </code>
          <CopyButton text={currentLink} label={dict.copyLink} />
          <button
            type="button"
            onClick={regenerate}
            disabled={busy}
            className="rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
            style={{
              borderColor: arming ? "#B3261E" : `${theme.gold}88`,
              color: arming ? "#B3261E" : undefined,
            }}
          >
            {busy
              ? dict.loading
              : arming
                ? dict.hostLinkRegenerateConfirm
                : dict.regenerateHostLink}
          </button>
        </div>
      ) : (
        <p className="mt-3 text-sm opacity-70">{dict.hostGateWhy}</p>
      )}
      {error && (
        <div className="mt-3">
          <ErrorNotice title={dict.errorTitle} reason={error} action={dict.errorNext} onDismiss={() => setError(null)} />
        </div>
      )}
    </section>
  );
}
