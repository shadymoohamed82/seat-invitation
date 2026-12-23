"use client";

/**
 * Invitation links (v1.2 — the P0-1 fix).
 *
 * BEFORE: the "Private per guest" and "One general link" buttons only
 * switched a mode flag — the click changed nothing visible, and the
 * actual links lived on a separate Guests page the host had to find.
 * A host who pressed the button and saw nothing concluded it was
 * broken. He was right.
 *
 * NOW: each mode shows its links RIGHT HERE, under the buttons, with
 * one line saying what to do next:
 * - Private: every guest's own link — name, Copy, and a WhatsApp send
 *   (opens WhatsApp with a ready message; the host sends it). The
 *   first 8 guests show inline; the rest live on the Guests page.
 * - General: the one link, Copy, the open/close switch and the seat
 *   cap — all inline, as before, now with the explainer line.
 */
import { whatsappDigits } from "@/lib/shared/input-normalize";
import Link from "next/link";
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
  /** Phase 3 (M5): false for a seatless event — the seat-cap field
      hides (there are no seats to cap). Defaults true so existing
      renderers keep the seated behaviour. */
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
  /** HN1: record the host's WhatsApp tap (never sends anything). */
  onInviteSent?: (guestId: string) => void;
  hasSeating?: boolean;
}) {
  const { dict, lang } = useLang();
  // Badge pop is change-only: first paint (and any re-render
  // with the same count) stays still; a new waiting guest pops.
  const prevWaiting = useRef(waitingCount);
  const [badgeChanged, setBadgeChanged] = useState(false);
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

  // v2.5 (A14): the invite text is in the guest's language AND
  // carries the date — the old one was English even in Arabic and
  // had no date. The wa.me link dials the guest's phone when the
  // host has one (from import or manual entry); without a number it
  // opens WhatsApp's picker, as before.
  // v2.8 (§e.2): the shape is three short lines — greet by name
  // first, event + date in one line, link last (dict.inviteMessage).
  // Manual send only: WhatsApp opens with the text prefilled and
  // the host edits + sends it from their own number.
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

  const modeButton = (mode: "private" | "general", label: string) => (
    <button
      type="button"
      onClick={() => onPatchSettings({ linkMode: mode })}
      disabled={busy}
      className="rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50"
      style={{
        background: event.linkMode === mode ? theme.gold : "transparent",
        color: event.linkMode === mode ? "var(--ink-on-gold)" : "var(--chrome-ink)",
        border: `1px solid ${theme.gold}88`,
      }}
    >
      {label}
    </button>
  );

  // v1.5 (P0-2): the card below uses the venue's surface, not fixed
  // white — ivory text on white was unreadable on Summit Hall.
  return (
    <section
      id="links"
      className="card-admin mt-6 p-4"
    >
      <h2 className="font-serif text-2xl font-semibold">
        {dict.invitationLinks}
        {/* v2.6 (P2-1): the waiting-count badge — a spreading link's
            queue is visible here before it becomes a problem. */}
        {waitingCount > 0 && (
          <span
            data-changed={badgeChanged || undefined}
            className="motion-count-badge ms-2 rounded-full px-2.5 py-0.5 font-sans text-[11px] font-bold"
            style={{ background: theme.gold, color: "var(--ink-on-gold)" }}
          >
            {dict.waitingCount.replace("{count}", String(waitingCount))}
          </span>
        )}
      </h2>
      {resends.length > 0 && (
        <div className="mt-3">
          <p className="text-sm font-semibold">{dict.resendsTitle}</p>
          <ul className="mt-1 space-y-1 text-sm chrome-ink-2">
            {resends.slice(0, 5).map((r) => (
              <li key={`${r.guestId}-${r.requestedAt}`}>
                {r.guestName} · <span dir="ltr">{r.method}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {modeButton("private", dict.privatePerGuest)}
        {modeButton("general", dict.generalLink)}
      </div>

      {event.linkMode === "private" ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm chrome-ink-2">{dict.privateLinksWhat}</p>
          {guests.length === 0 ? (
            <p className="text-sm chrome-ink-2">{dict.noGuestsLinks}</p>
          ) : (
            <ul className="space-y-2">
              {shown.map((g) => {
                const link = buildShareLink("guest-private", origin, { token: g.token ?? "" });
                // Living Demo (D-LD2/D-LD6): a sample row is
                // labelled, and it surfaces NO invite link — no
                // link text, no Copy, no WhatsApp send. Visitors
                // join through the general link as themselves.
                if (g.isSample) {
                  return (
                    <li key={g.id} className="rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-3 text-sm">
                      <strong className="block truncate">{g.name}</strong>
                      <SampleBadge />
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
                      heading={<strong className="mb-1 block truncate text-sm">{g.name}</strong>}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-sm">
            <Link href={`/events/${event.id}/guests`} className="underline">
              {dict.manageGuests}
              {guests.length > shown.length
                ? ` — ${guests.length} ${lang === "ar" ? "دعوة" : guests.length === 1 ? "invitation" : "invitations"}`
                : ""}
            </Link>
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <p className="text-sm chrome-ink-2">{dict.generalLinkWhat}</p>
          <ShareLinkSheet
            role="general"
            url={generalLink}
            theme={theme}
            whatsappHref={generalWhatsAppHref()}
          />
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={event.generalOpen}
                onChange={(e) => onPatchSettings({ generalOpen: e.target.checked })}
              />
              {event.generalOpen ? dict.generalLinkOpen : dict.generalLinkClosed}
            </label>
            {/* Phase 3 (M5): the seat cap is meaningless without
                seats — it hides on a seatless event instead of
                offering a cap on nothing. */}
            {hasSeating && (
              <label className="flex items-center gap-2 text-sm">
                {dict.seatCap}
                {/* Text + numeric keypad, not type="number": a native
                    number input swallows Arabic-Indic digits into ""
                    (silently clearing the cap) and accepts decimals.
                    Commit on blur/Enter; an unreadable value reverts
                    instead of patching a guess. Empty = no cap. */}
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
                      if (event.seatCap !== null) onPatchSettings({ seatCap: null });
                      return;
                    }
                    const parsed = parseCountInput(raw);
                    if (parsed === null || parsed > 1000) {
                      e.target.value = event.seatCap === null ? "" : String(event.seatCap);
                      return;
                    }
                    if (parsed !== event.seatCap) onPatchSettings({ seatCap: parsed });
                    e.target.value = String(parsed);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  className="w-20 rounded-lg border px-2 py-1"
                  style={{ borderColor: `${theme.gold}66` }}
                />
              </label>
            )}
          </div>
          <p className="text-sm">
            <Link href={`/events/${event.id}/guests`} className="underline">
              {dict.manageGuests}
            </Link>
          </p>
          {/* v2.12 (Wave 3, Worker C): the open count, honestly —
              one count per browser, not per person (see the beacon
              route). It lives here, next to the link it counts. */}
          <p className="text-sm">
            <span className="font-semibold">
              {dict.generalLinkOpens.replace("{n}", String(event.generalLinkOpens))}
            </span>
            <span className="chrome-ink-2"> — {dict.generalLinkOpensWhat}</span>
          </p>
        </div>
      )}
    </section>
  );
}
