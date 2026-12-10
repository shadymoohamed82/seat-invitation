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
import Link from "next/link";
import { useState } from "react";
import WriteWithAiSheet, { type AiSheetGuest } from "@/components/ai/WriteWithAiSheet";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton } from "@/components/ui";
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
  /** Phase 3 (M5): false for a seatless event — the seat-cap field
      hides (there are no seats to cap). Defaults true so existing
      renderers keep the seated behaviour. */
  hasSeating = true,
  /** Direction 3, stage 1 (D-AI7): deputies never see the button. */
  canUseAi = true,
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
  hasSeating?: boolean;
  canUseAi?: boolean;
}) {
  const { dict, lang } = useLang();
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const generalLink = `${origin}/invite/general/${event.id}`;
  // Direction 3, stage 1: per-guest invite composer (new sheet).
  const [aiGuest, setAiGuest] = useState<AiSheetGuest | null>(null);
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
    const link = `${origin}/invite/${guest.token}`;
    const date = new Date(event.date);
    return dict.inviteMessage
      .replace("{name}", guest.name)
      .replace("{event}", event.name)
      .replace("{date}", formatEventDate(date, lang))
      .replace("{time}", formatEventTime(date, lang))
      .replace("{link}", link);
  }

  function whatsAppHref(guest: GuestView): string {
    const digits = (guest.phone ?? "").replace(/\D/g, "");
    const text = encodeURIComponent(inviteMessage(guest));
    return digits
      ? `https://wa.me/${digits}?text=${text}`
      : `https://wa.me/?text=${text}`;
  }

  const modeButton = (mode: "private" | "general", label: string) => (
    <button
      type="button"
      onClick={() => onPatchSettings({ linkMode: mode })}
      disabled={busy}
      className="rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50"
      style={{
        background: event.linkMode === mode ? theme.gold : "transparent",
        color: event.linkMode === mode ? "#2A1D13" : theme.ink,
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
            className="ms-2 rounded-full px-2.5 py-0.5 font-sans text-[11px] font-bold"
            style={{ background: theme.gold, color: "#2A1D13" }}
          >
            {dict.waitingCount.replace("{count}", String(waitingCount))}
          </span>
        )}
      </h2>
      {resends.length > 0 && (
        <div className="mt-3">
          <p className="text-sm font-semibold">{dict.resendsTitle}</p>
          <ul className="mt-1 space-y-1 text-sm opacity-80">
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
          <p className="text-sm opacity-70">{dict.privateLinksWhat}</p>
          {guests.length === 0 ? (
            <p className="text-sm opacity-70">{dict.noGuestsLinks}</p>
          ) : (
            <ul className="space-y-2">
              {shown.map((g) => {
                const link = `${origin}/invite/${g.token}`;
                return (
                  <li
                    key={g.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/5 p-3 text-sm"
                  >
                    <span className="min-w-0">
                      <strong className="block truncate">{g.name}</strong>
                      {/* Living Demo (D-LD2/D-LD6): a sample row is
                          labelled, and it surfaces NO invite link —
                          no link text, no Copy, no WhatsApp send.
                          Visitors join through the general link as
                          themselves. */}
                      {g.isSample ? (
                        <SampleBadge />
                      ) : (
                        <code className="block truncate text-xs opacity-60" dir="ltr">
                          {link}
                        </code>
                      )}
                    </span>
                    {!g.isSample && (
                      <span className="flex shrink-0 gap-2">
                        <CopyButton text={link} label={dict.copyLink} />
                        {canUseAi && g.token && (
                          <button
                            type="button"
                            onClick={() => setAiGuest({ id: g.id, name: g.name, phone: g.phone ?? null, token: g.token ?? "" })}
                            className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                            style={{ borderColor: `${theme.gold}88` }}
                          >
                            {dict.aiWriteOpenButton}
                          </button>
                        )}
                        <a
                          href={whatsAppHref(g)}
                          target="_blank"
                          rel="noreferrer"
                          className="bg-whatsapp-solid rounded-full px-3 py-1.5 text-xs font-bold"
                        >
                          {dict.sendWhatsApp}
                        </a>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-sm">
            <Link href={`/events/${event.id}/guests`} className="underline">
              {dict.manageGuests}
              {guests.length > shown.length ? ` (${guests.length})` : ""}
            </Link>
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <p className="text-sm opacity-70">{dict.generalLinkWhat}</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 break-all rounded-lg bg-black/5 p-2 text-xs" dir="ltr">
              {generalLink}
            </code>
            <CopyButton text={generalLink} label={dict.copyLink} />
          </div>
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
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={event.seatCap ?? ""}
                  placeholder="—"
                  onChange={(e) =>
                    onPatchSettings({
                      seatCap: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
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
            <span className="opacity-70"> — {dict.generalLinkOpensWhat}</span>
          </p>
        </div>
      )}
      <WriteWithAiSheet
        open={aiGuest !== null}
        onClose={() => setAiGuest(null)}
        eventId={event.id}
        facts={{ name: event.name, date: event.date }}
        defaultKind="invitation"
        guest={aiGuest}
        settingsHref={`/events/${event.id}/settings`}
        onWhatsAppOpened={() => setAiGuest(null)}
      />
    </section>
  );
}
