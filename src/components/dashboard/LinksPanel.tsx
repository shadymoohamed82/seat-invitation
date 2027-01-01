"use client";

/**
 * Invitation share (Design40 S3 share-first). The occasion's
 * link mode is data — the persona-true default chosen at
 * creation (wedding: one link for everyone; controlled lists:
 * a private link per guest) — so this panel leads with THAT
 * mode's share action as the sticky gold primary, and the
 * other mode is one quiet switch line, never two equal gold
 * toggles. No parallel guests route: overflow and waiting
 * approvals go to the Guests room, one tap in the bar.
 * Sharing is always the host's own tap — WhatsApp opens with
 * the text ready, the host sends it; nothing sends itself.
 */
import { whatsappDigits } from "@/lib/shared/input-normalize";
import { useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import ShareLinkSheet from "./ShareLinkSheet";
import { buildShareLink } from "@/lib/shared/share-link";
import { parseCountInput } from "@/lib/shared/input-normalize";
import SampleBadge from "@/components/SampleBadge";
import { formatEventDate, formatEventTime } from "@/lib/i18n-client";
import type { Event, GuestView, VenueTheme } from "@/lib/types";

export default function LinksPanel({
  event,
  guests,
  waitingCount = 0,
  resends = [],
  theme,
  busy,
  onPatchSettings,
  onInviteSent,
  /** False for a seatless event — the seat-cap field hides
      (there are no seats to cap). */
  hasSeating = true,
}: {
  event: Event;
  guests: GuestView[];
  /** Guests who registered on the general link and wait for approval. */
  waitingCount?: number;
  /** Guests who asked for their link back (guest-initiated resend). */
  resends?: { guestId: string; guestName: string; method: string; requestedAt: string }[];
  theme: VenueTheme;
  busy: boolean;
  onPatchSettings: (patch: Partial<Event>) => void;
  /** Record the host's WhatsApp tap (never sends anything). */
  onInviteSent?: (guestId: string) => void;
  hasSeating?: boolean;
}) {
  const { dict, lang } = useLang();
  // The waiting line pops only when the count changes — first
  // paint (and any re-render with the same count) stays still.
  const prevWaiting = useRef(waitingCount);
  const [badgeChanged, setBadgeChanged] = useState(false);
  // A refused seat cap names its reason beside the field —
  // silently reverting the typed value taught nothing.
  const [capInvalid, setCapInvalid] = useState(false);
  useEffect(() => {
    if (prevWaiting.current !== waitingCount) {
      prevWaiting.current = waitingCount;
      setBadgeChanged(true);
      const t = setTimeout(() => setBadgeChanged(false), 400);
      return () => clearTimeout(t);
    }
  }, [waitingCount]);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const generalLink = buildShareLink("general", origin, { eventId: event.id, eventName: event.name });
  const shown = guests.slice(0, 8);
  const isGeneral = event.linkMode !== "private";

  // The invite text is in the guest's language and carries the
  // date; the wa.me link dials the guest's phone when the host
  // has one, else opens WhatsApp's picker. Manual send only.
  function inviteMessage(guest: GuestView): string {
    const link = buildShareLink("guest-private", origin, { token: guest.token ?? "" });
    const date = new Date(event.date);
    return (hasSeating ? dict.inviteMessage : dict.inviteMessageSeatless)
      .replace("{name}", guest.name)
      .replace("{event}", event.name)
      .replace("{date}", formatEventDate(date, lang))
      .replace("{time}", formatEventTime(date, lang))
      .replace("{link}", link);
  }

  function whatsAppHref(guest: GuestView): string {
    const digits = whatsappDigits(guest.phone) ?? "";
    const text = encodeURIComponent(inviteMessage(guest));
    return digits
      ? `https://wa.me/${digits}?text=${text}`
      : `https://wa.me/?text=${text}`;
  }

  function generalWhatsAppHref(): string {
    const date = new Date(event.date);
    const text = dict.shareGeneralMessage
      .replace("{event}", event.name)
      .replace("{date}", formatEventDate(date, lang))
      .replace("{time}", formatEventTime(date, lang))
      .replace("{link}", generalLink);
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  const quietSwitch = (
    <button
      type="button"
      disabled={busy}
      onClick={() => onPatchSettings({ linkMode: isGeneral ? "private" : "general" })}
      className="chrome-ink-2 mt-4 flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 disabled:opacity-50"
    >
      {isGeneral ? dict.shareSwitchPrivate : dict.shareSwitchGeneral}
    </button>
  );

  return (
    <>
      {/* The room's ONE gold action, sticky while the host
          scrolls the editor below. General: the real WhatsApp
          share. Private: down to each guest's own sheet. */}
      {/* A closed shared link is not shareable: no sticky WhatsApp,
          no copy sheet below — the host reopens it first, or guests
          only ever meet the closed screen (Recovery2 B). */}
      {(!isGeneral || event.generalOpen) && (
      <div data-share-sticky data-work-sticky className="sticky z-20 mt-4">
        {isGeneral ? (
          <a href={generalWhatsAppHref()} target="_blank" rel="noreferrer"
            className="btn-primary flex min-h-12 w-full items-center justify-center rounded-full px-5 py-3 text-sm font-bold tracking-wide">
            {dict.shareOneLink}<span className="sr-only"> {dict.opensWhatsApp}</span>
          </a>
        ) : (
          <a href="#links"
            className="btn-primary flex min-h-12 w-full items-center justify-center rounded-full px-5 py-3 text-sm font-bold tracking-wide">
            {dict.shareGuestLinks}
          </a>
        )}
      </div>
      )}

      <section id="links" aria-label={dict.invitationLinks} className="mt-4 scroll-mt-20">
        {waitingCount > 0 && (
          <p className="mb-3 text-sm">
            <a href="#place-guests" data-changed={badgeChanged || undefined}
              className="motion-count-badge inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
              {dict.shareWaitingLine.replace("{count}", String(waitingCount))}
            </a>
          </p>
        )}

        {isGeneral ? (
          <div className="space-y-3">
            <p className="text-sm chrome-ink-2">{dict.generalLinkWhat}</p>
            {event.generalOpen ? (
              /* Link + Copy + QR + who-it-is-for. WhatsApp lives
                 in the sticky gold above — never duplicated. */
              <ShareLinkSheet role="general" url={generalLink} theme={theme} />
            ) : (
              <p data-general-link-closed className="text-sm font-semibold">
                {dict.generalLinkClosed}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={event.generalOpen}
                  onChange={(e) => onPatchSettings({ generalOpen: e.target.checked })}
                />
                {event.generalOpen ? dict.generalLinkOpen : dict.generalLinkClosed}
              </label>
              {/* The seat cap is meaningless without seats — it
                  hides on a seatless event. */}
              {hasSeating && (
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  {dict.seatCap}
                  {/* Text + numeric keypad, not type="number": a
                      native number input swallows Arabic-Indic
                      digits into "" (silently clearing the cap).
                      Commit on blur/Enter; unreadable reverts. */}
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    key={event.seatCap ?? "none"}
                    defaultValue={event.seatCap ?? ""}
                    placeholder="—"
                    onBlur={(e) => {
                      const raw = e.target.value.trim();
                      if (raw === "") {
                        setCapInvalid(false);
                        if (event.seatCap !== null) onPatchSettings({ seatCap: null });
                        return;
                      }
                      const parsed = parseCountInput(raw);
                      if (parsed === null || parsed > 1000) {
                        setCapInvalid(true);
                        e.target.value = event.seatCap === null ? "" : String(event.seatCap);
                        return;
                      }
                      setCapInvalid(false);
                      if (parsed !== event.seatCap) onPatchSettings({ seatCap: parsed });
                      e.target.value = String(parsed);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    aria-invalid={capInvalid || undefined}
                    className="min-h-11 w-24 rounded-lg border px-2 py-1 text-base"
                    style={{ borderColor: `${theme.gold}66` }}
                  />
                </label>
              )}
            </div>
            {capInvalid && (
              <p role="alert" className="text-sm font-semibold" style={{ color: "var(--chrome-danger)" }}>
                {dict.seatCapInvalid}
              </p>
            )}
            {/* The open count, honestly — one count per browser,
                not per person. Next to the link it counts. */}
            <p className="text-sm">
              <span className="font-semibold">
                {dict.generalLinkOpens.replace("{n}", String(event.generalLinkOpens))}
              </span>
              <span className="chrome-ink-2"> — {dict.generalLinkOpensWhat}</span>
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm chrome-ink-2">{dict.privateLinksWhat}</p>
            {guests.length === 0 ? (
              <p className="text-sm chrome-ink-2">{dict.noGuestsLinks}</p>
            ) : (
              <ul className="space-y-2">
                {shown.map((g) => {
                  const link = buildShareLink("guest-private", origin, { token: g.token ?? "" });
                  // A sample row is labelled and surfaces NO invite
                  // link — no link text, no Copy, no WhatsApp. A
                  // guest with no token yet likewise has no link
                  // to copy: never a bare /invite/ sheet.
                  if (g.isSample || !g.token) {
                    return (
                      <li key={g.id} className="rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-3 text-sm">
                        <strong className="block truncate" title={g.name}>{g.name}</strong>
                        {g.isSample && <SampleBadge />}
                      </li>
                    );
                  }
                  return (
                    <li key={g.id}>
                      <ShareLinkSheet
                        role="guest-private"
                        url={link}
                        theme={theme}
                        whatsappHref={whatsAppHref(g)}
                        onWhatsApp={() => onInviteSent?.(g.id)}
                        heading={<strong className="mb-1 block truncate text-sm" title={g.name}>{g.name}</strong>}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
            {guests.length > shown.length && (
              <p className="text-sm">
                <a href="#place-guests" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                  {dict.shareMoreGuests.replace("{count}", String(guests.length - shown.length))}
                </a>
              </p>
            )}
          </div>
        )}

        {resends.length > 0 && (
          <div className="mt-4">
            <p className="text-sm font-semibold">{dict.resendsTitle}</p>
            <ul className="mt-1 space-y-1 text-sm chrome-ink-2">
              {resends.map((r) => (
                <li key={`${r.guestId}-${r.requestedAt}`}>
                  <bdi>{r.guestName}</bdi> · {r.method === "phone" ? dict.resendByPhone : dict.resendByEntryCode}
                </li>
              ))}
            </ul>
          </div>
        )}

        {quietSwitch}
      </section>
    </>
  );
}
