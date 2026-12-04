"use client";

/**
 * Host access (dashboard) — the host link, and regenerating it
 * (v1.2 — P0-3, secret-link auth).
 *
 * The link is shown here with Copy, and the plain-language warning
 * that anyone with it can manage the event. Regenerating creates a
 * new secret and ends the old link immediately — the new link is
 * shown here too (v2.5, A15: it is retrievable, not shown once).
 * Only the hash is ever stored.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton, ErrorNotice } from "@/components/ui";
import { getHostSecret, saveHostSecret, withHost, hostFetch } from "@/lib/host-client"
import type { Event, VenueTheme } from "@/lib/types";

export default function HostAccessPanel({
  event,
  theme,
  isDemo = false,
  deputyName = null,
}: {
  event: Event;
  theme: VenueTheme;
  /**
   * True only for the hosted demo event (passed from the server page).
   * The reset button renders only then — never on a real event.
   */
  isDemo?: boolean;
  /** The named deputy, when one exists (host-only payload). */
  deputyName?: string | null;
}) {
  const { dict } = useLang();
  const [newLink, setNewLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Demo explore (v2.2): taking a host link for the demo needs no
  // current secret — it only puts a real secret in this tab, which is
  // what the "Reset demo" button needs.
  const [claiming, setClaiming] = useState(false);
  // Regenerating ends the old link — a destructive action, so the
  // button asks twice inline (no native confirm dialog) before it runs.
  const [arming, setArming] = useState(false);
  // v2.6 (P0-1): the named deputy — their own revocable secret.
  // Only the HOST secret can name or revoke a deputy, never the
  // deputy's own. The deputy link is shown once, like the host link.
  const [deputyInput, setDeputyInput] = useState("");
  const [deputyLink, setDeputyLink] = useState<string | null>(null);
  const [deputyBusy, setDeputyBusy] = useState(false);
  const [deputyArmed, setDeputyArmed] = useState(false);
  const [deputySaved, setDeputySaved] = useState<string | null>(deputyName);

  async function nameDeputy() {
    if (!deputyInput.trim() || deputyBusy) return;
    setDeputyBusy(true);
    setError(null);
    try {
      const res = await hostFetch(`/api/events/${event.id}/deputy`, event.id, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: deputyInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : dict.errorWhy);
        return;
      }
      setDeputySaved(data.deputyName);
      setDeputyLink(`${origin}/events/${event.id}?host=${encodeURIComponent(data.deputySecret)}`);
      setDeputyInput("");
    } catch {
      setError(dict.errorWhy);
    } finally {
      setDeputyBusy(false);
    }
  }

  async function revokeDeputy() {
    if (!deputyArmed) {
      setDeputyArmed(true);
      return;
    }
    setDeputyArmed(false);
    setDeputyBusy(true);
    setError(null);
    try {
      const res = await hostFetch(`/api/events/${event.id}/deputy`, event.id, {
        method: "DELETE",
      });
      if (!res.ok) {
        setError(dict.errorWhy);
        return;
      }
      setDeputySaved(null);
      setDeputyLink(null);
      setError(null);
    } catch {
      setError(dict.errorWhy);
    } finally {
      setDeputyBusy(false);
    }
  }

  // Same two-tap pattern for the demo reset: it deletes every guest
  // and booking on the demo event, so the first tap only arms it.
  const [resetArming, setResetArming] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  // The working host link carries this tab's secret. Without it the
  // URL only opens the gate — showing it as "the host link" would be
  // a lie, so when there is no secret in this tab we say so instead.
  const secret = getHostSecret(event.id);
  const currentLink = secret
    ? `${origin}/events/${event.id}?host=${secret}`
    : null;

  // Demo explore (v2.2): take a host link for the demo. The server's
  // demo branch regenerates without a current secret (explore mode
  // already grants everything), and the new link is shown above
  // through the shared newLink UI. Once saved, the Reset demo button
  // below appears.
  async function claimDemoLink() {
    setClaiming(true);
    setError(null);
    try {
      const res = await fetch(`/api/events/${event.id}/host-secret`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(dict.errorWhy);
        return;
      }
      saveHostSecret(event.id, data.hostSecret);
      setNewLink(data.hostLink);
    } catch {
      setError(dict.errorWhy);
    } finally {
      setClaiming(false);
    }
  }

  async function regenerate() {
    if (!arming) {
      setArming(true);
      return;
    }
    setArming(false);
    setBusy(true);
    setError(null);
    try {
      const res = await hostFetch(`/api/events/${event.id}/host-secret`, event.id, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(dict.errorWhy);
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

  // Demo reset (Phase 2): restores the demo event to its pristine
  // empty hall. The host secret rides in the POST body (never in the
  // URL — the reset endpoint is not a host-API route, so withHost
  // does not apply). On success the page reloads so the host sees
  // the empty hall immediately.
  async function resetDemo() {
    if (!resetArming) {
      setResetArming(true);
      return;
    }
    setResetArming(false);
    setBusy(true);
    setError(null);
    setResetDone(false);
    try {
      const res = await fetch(`/api/demo/reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hostSecret: secret }),
      });
      if (!res.ok) {
        setError(dict.errorWhy);
        return;
      }
      setResetDone(true);
      window.location.reload();
    } catch {
      setError(dict.errorWhy);
    } finally {
      setBusy(false);
    }
  }

  // v1.5 (P0-2): the card below uses the venue's surface, not fixed
  // white — ivory text on white was unreadable on Summit Hall.
  return (
    <section
      className="mt-6 rounded-2xl border p-4"
      style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.hostAccess}</h2>
      {/* v2.6 (P2-5): the mental model in one glance — the LINK can
          be re-opened any time; the SECRET inside it must never be
          forwarded. The secret itself is never shown on this page. */}
      <p className="mt-1 text-sm">
        <span className="font-semibold">{dict.linkReopenable}</span>
        <span className="opacity-70"> · {dict.hostAccessWhat}</span>
      </p>
      <p className="mt-1 text-sm">
        <span className="font-semibold">{dict.secretNotForward}</span>
        <span className="opacity-70"> · {dict.secretNotForwardWhy}</span>
      </p>
      {newLink ? (
        <div className="mt-3">
          <p className="text-sm font-semibold">{dict.hostLinkRegenerated}</p>
          {/* v1.5 (P0-2): was a fixed light-cream box (bg-[#FAF6EF])
              with ivory text on the dark Summit theme. The page
              background is the inset now. */}
          <div className="mt-2 flex items-center gap-2 rounded-xl border px-3 py-2" style={{ background: theme.bg, borderColor: `${theme.gold}44` }}>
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
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${arming ? "btn-danger-armed" : ""}`}
            style={arming ? undefined : { borderColor: `${theme.gold}88` }}
          >
            {busy
              ? dict.loading
              : arming
                ? dict.hostLinkRegenerateConfirm
                : dict.regenerateHostLink}
          </button>
        </div>
      ) : (
        // v2.2: on the demo in explore mode, say so plainly instead of
        // the generic host-link text — no link is needed to explore.
        <p className="mt-3 text-sm opacity-70">
          {isDemo ? dict.demoExploreNote : dict.hostGateWhy}
        </p>
      )}
      {/* v2.6 (P0-1): the deputy — one named person with their own
          link. Revoking them changes nothing for the host. */}
      <div
        className="mt-4 border-t pt-4"
        style={{ borderColor: `${theme.gold}44` }}
      >
        <h3 className="font-serif text-xl font-semibold">{dict.deputyTitle}</h3>
        <p className="mt-1 text-sm opacity-70">{dict.deputySecretWhy}</p>
        {deputySaved ? (
          <div className="mt-3">
            <p className="text-sm">
              <span className="font-semibold">{deputySaved}</span>
            </p>
            {deputyLink && (
              <div className="mt-2">
                <p className="text-sm font-semibold">{dict.deputySet}</p>
                <div className="mt-2 flex items-center gap-2 rounded-xl border px-3 py-2" style={{ background: theme.bg, borderColor: `${theme.gold}44` }}>
                  <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
                    {deputyLink}
                  </code>
                  <CopyButton text={deputyLink} label={dict.copyLink} />
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={revokeDeputy}
              disabled={deputyBusy}
              className={`mt-3 rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${deputyArmed ? "btn-danger-armed" : ""}`}
              style={deputyArmed ? undefined : { borderColor: `${theme.gold}88` }}
            >
              {deputyBusy
                ? dict.loading
                : deputyArmed
                  ? dict.deputyRevokeConfirm
                  : dict.deputyRevoke}
            </button>
          </div>
        ) : (
          <div className="mt-3">
            <p className="text-sm opacity-70">{dict.deputyNone}</p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <input
                value={deputyInput}
                onChange={(e) => setDeputyInput(e.target.value)}
                placeholder={dict.deputyNamePlaceholder}
                maxLength={120}
                className="w-full rounded-xl border bg-white px-3 py-2.5 text-sm sm:min-w-0 sm:flex-1"
                style={{ borderColor: `${theme.gold}66` }}
              />
              <button
                type="button"
                onClick={nameDeputy}
                disabled={deputyBusy || !deputyInput.trim()}
                className="self-start rounded-full border px-4 py-2.5 text-sm font-semibold disabled:opacity-50 sm:self-auto"
                style={{ borderColor: `${theme.gold}88` }}
              >
                {deputyBusy ? dict.loading : dict.deputySave}
              </button>
            </div>
            {/* v2.23 (F7): a disabled Name deputy must say why. */}
            {!deputyBusy && !deputyInput.trim() && (
              <p className="mt-2 text-sm opacity-70">{dict.enterDeputyNameFirst}</p>
            )}
          </div>
        )}
      </div>
      {/* Demo explore (v2.2): no secret in this tab — offer to take a
          host link. It grants nothing explore mode doesn't already
          give; it only puts a real secret in the tab, which the
          Reset demo button below needs. */}
      {isDemo && !secret && !newLink && (
        <div
          className="mt-4 border-t pt-4"
          style={{ borderColor: `${theme.gold}44` }}
        >
          <p className="text-sm opacity-70">{dict.demoClaimWhat}</p>
          <button
            type="button"
            onClick={claimDemoLink}
            disabled={claiming}
            className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"
            style={{ borderColor: `${theme.gold}88` }}
          >
            {claiming ? dict.loading : dict.demoClaim}
          </button>
        </div>
      )}
      {/* Demo reset — demo event only, and only when this tab holds the
          host secret (otherwise the endpoint would answer 401 anyway). */}
      {isDemo && secret && (
        <div
          className="mt-4 border-t pt-4"
          style={{ borderColor: `${theme.gold}44` }}
        >
          <h3 className="font-serif text-xl font-semibold">{dict.demoReset}</h3>
          <p className="mt-1 text-sm opacity-70">{dict.demoResetWhat}</p>
          <button
            type="button"
            onClick={resetDemo}
            disabled={busy}
            className={`mt-3 rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${resetArming ? "btn-danger-armed" : ""}`}
            style={resetArming ? undefined : { borderColor: `${theme.gold}88` }}
          >
            {busy
              ? dict.loading
              : resetArming
                ? dict.demoResetConfirm
                : dict.demoReset}
          </button>
          {resetDone && (
            <p className="mt-2 text-sm font-semibold">{dict.demoResetDone}</p>
          )}
        </div>
      )}
      {error && (
        <div className="mt-3">
          <ErrorNotice title={dict.errorTitle} reason={error} action={dict.errorNext} onDismiss={() => setError(null)} />
        </div>
      )}
    </section>
  );
}
