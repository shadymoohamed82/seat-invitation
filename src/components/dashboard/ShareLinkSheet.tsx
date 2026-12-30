"use client";

/**
 * ShareLinkSheet (R2-6, DESIGN §4.3) — the one share surface for
 * every link a human hands to another human: host, deputy,
 * guest-private, general, door.
 *
 * Each sheet says, in the host's language: who the link is for
 * (role label), what it opens, and who must never get it — then
 * Copy / QR / WhatsApp. Sharing is always the host's own tap:
 * WhatsApp is a plain wa.me link the host sends from their own
 * number; nothing is ever sent automatically.
 *
 * Secret links (host/deputy/guest token) display masked; Copy
 * still copies the full link, and Show link reveals it only on
 * an explicit tap. The QR encodes the full link, so it too
 * appears only on tap. Host/deputy sheets get no WhatsApp
 * button at the call site — a secret is never forwarded.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton } from "@/components/ui";
import { StateNotice } from "@/components/shared/room-state";
import {
  maskShareLink,
  shareLinkCopyKeys,
  shareLinkIsSecret,
  type ShareLinkRole,
} from "@/lib/shared/share-link";
import type { VenueTheme } from "@/lib/types";

export default function ShareLinkSheet({
  role,
  url,
  theme,
  whatsappHref,
  onWhatsApp,
  heading,
  children,
}: {
  role: ShareLinkRole;
  /** The full issued link. Display masks the credential. */
  url: string;
  theme?: VenueTheme;
  /** wa.me link, only for non-secret roles (guest/general/door). */
  whatsappHref?: string;
  /** Record the host's tap (never sends anything). */
  onWhatsApp?: () => void;
  /** Optional line above the role label (e.g. the guest's name). */
  heading?: ReactNode;
  /** Revoke/regenerate controls, where applicable. */
  children?: ReactNode;
}) {
  const { dict } = useLang();
  const keys = shareLinkCopyKeys(role);
  const secret = shareLinkIsSecret(role);
  const [revealed, setRevealed] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  // The QR is keyed to the link it encodes: a QR generated for a
  // previous link must never stand for the current one.
  const [qr, setQr] = useState<{ url: string; dataUrl: string } | null>(null);
  // A failed generation is not "no QR": it says so and offers retry
  // instead of the tap appearing to do nothing.
  const [qrFailed, setQrFailed] = useState(false);
  const [qrBusy, setQrBusy] = useState(false);
  const [qrAttempt, setQrAttempt] = useState(0);
  const qrUrl = qr && qr.url === url ? qr.dataUrl : null;

  // QR generated on the device, library loaded on demand (the
  // entry-card pattern) — only after the host asks to see it.
  useEffect(() => {
    if (!qrOpen || qrUrl) return;
    let cancelled = false;
    setQrBusy(true);
    setQrFailed(false);
    import("qrcode")
      .then((mod) =>
        mod.default.toDataURL(url, {
          errorCorrectionLevel: "M",
          margin: 2,
          width: 480,
          color: { dark: "#2A1D13", light: "#FFFFFF" },
        }),
      )
      .then((dataUrl) => {
        if (!cancelled) setQr({ url, dataUrl });
      })
      .catch(() => {
        if (!cancelled) setQrFailed(true);
      })
      .finally(() => {
        if (!cancelled) setQrBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [qrOpen, qrUrl, url, qrAttempt]);

  const shown = revealed ? url : maskShareLink(role, url);
  const borderColor = theme ? `${theme.gold}44` : undefined;

  return (
    <div
      className="rounded-2xl border p-3"
      style={{ borderColor }}
      data-share-role={role}
    >
      {heading}
      <p className="text-sm font-bold">{dict[keys.label]}</p>
      <p className="mt-0.5 text-sm chrome-ink-2">{dict[keys.opens]}</p>
      <p className="mt-0.5 text-sm font-semibold">{dict[keys.never]}</p>

      <div className="mt-2 flex items-center gap-2">
        <code
          className="min-w-0 flex-1 break-all rounded-lg bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] px-2 py-1.5 text-xs"
          dir="ltr"
        >
          {shown}
        </code>
        <CopyButton text={url} label={dict.copyLink} />
      </div>
      {secret && !revealed && (
        <p className="mt-1 text-xs chrome-ink-2">{dict.shareSecretHidden}</p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {secret && (
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            aria-pressed={revealed}
            className="chrome-btn-secondary px-3 py-1.5 text-xs font-semibold"
          >
            {revealed ? dict.shareHideLink : dict.shareReveal}
          </button>
        )}
        <button
          type="button"
          onClick={() => setQrOpen((v) => !v)}
          aria-expanded={qrOpen}
          className="chrome-btn-secondary px-3 py-1.5 text-xs font-semibold"
        >
          {qrOpen ? dict.shareHideQr : dict.shareShowQr}
        </button>
        {whatsappHref && (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noreferrer"
            onClick={onWhatsApp}
            className="bg-whatsapp-solid pill-action rounded-full px-3 py-1.5 text-xs font-bold"
          >
            {dict.sendWhatsApp}<span className="sr-only"> {dict.opensWhatsApp}</span>
          </a>
        )}
        {children}
      </div>

      {qrOpen && qrFailed && !qrUrl && (
        <StateNotice tone="danger" className="mt-3">
          {dict.errorWhy}{" "}
          <button
            type="button"
            onClick={() => setQrAttempt((n) => n + 1)}
            disabled={qrBusy}
            className="inline-flex min-h-11 items-center px-2 underline disabled:opacity-50"
          >
            {dict.tryAgain}
          </button>
        </StateNotice>
      )}

      {qrOpen && qrUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- data URL QR, generated on device
        <img
          src={qrUrl}
          alt={dict.shareQrAlt}
          width={192}
          height={192}
          className="mt-3 h-48 w-48 rounded-xl bg-white p-2"
        />
      )}
    </div>
  );
}
