"use client";

/**
 * Guests who have not replied yet (dashboard) — with Remind, honestly.
 *
 * WHAT REMIND ACTUALLY DOES (v1.2 — the audit asked, and the answer
 * was: nothing is sent): the old button only stamped `reminder_sent_at`
 * in the database and relabelled itself "Reminder noted" — no message
 * ever left the product. That is now stated on the section itself, and
 * the button does the honest thing: it opens WhatsApp with a ready
 * reminder message (guest's name, event, date, venue, their personal
 * link) and the host sends it. The timestamp is still recorded, so the
 * dashboard knows a reminder was prepared — the label after the click
 * says "Reminder ready", not "sent".
 */
import { useState } from "react";
import WriteWithAiSheet, { type AiSheetGuest } from "@/components/ai/WriteWithAiSheet";
import { useLang } from "@/components/LanguageProvider";
import { SansDigits } from "@/components/ui";
import SampleBadge from "@/components/SampleBadge";
import { formatEventDate, formatEventTime } from "@/lib/i18n-client";
import type { Event, GuestView, Venue, VenueTheme } from "@/lib/types";

export default function NonResponders({
  event,
  venue,
  nonResponders,
  guestCount,
  reminded,
  onApprove,
  onRemind,
  theme,
  /** Direction 3, stage 1 (D-AI7): deputies never see the button. */
  canUseAi = true,
}: {
  event: Event;
  /** Kept in the props (the dashboard passes it) — the v2.5
      reminder text carries date + time instead of the venue.
      Phase 3 (M2–M4 guard): null/undefined for a no-hall event. */
  venue: Venue | null | undefined;
  nonResponders: GuestView[];
  /** Total guests on the event — tells a real empty state from "no
      guests at all" (v1.5 P1-2). */
  guestCount: number;
  reminded: Set<string>;
  onApprove: (guestId: string) => void;
  onRemind: (guestId: string) => void;
  theme: VenueTheme;
  canUseAi?: boolean;
}) {
  const { dict, lang } = useLang();
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const dateText = formatEventDate(new Date(event.date), lang);
  // v1.5 (P1-5): the list used to silently show only the first 20 —
  // the host now sees how many there are and can show them all.
  const [showAll, setShowAll] = useState(false);
  // Direction 3, stage 1: per-guest remind composer (a NEW sheet —
  // no typed reminder composer existed before this round).
  const [aiGuest, setAiGuest] = useState<AiSheetGuest | null>(null);
  const shown = showAll ? nonResponders : nonResponders.slice(0, 20);

  function remindUrl(guest: GuestView): string {
    const link = `${origin}/invite/${guest.token}`;
    const date = new Date(event.date);
    // v2.5 (A14): the reminder is in the guest's language, carries
    // the date AND the time, and has no stray dash — and it dials
    // the guest's phone when the host has one.
    // v2.8 (§e.2): same three-line shape as the invite — greet by
    // name first, event + date in one line, link last
    // (dict.reminderMessage). Manual send only, as above.
    const message = dict.reminderMessage
      .replace("{name}", guest.name)
      .replace("{event}", event.name)
      .replace("{date}", dateText)
      .replace("{time}", formatEventTime(date, lang))
      .replace("{link}", link);
    const digits = (guest.phone ?? "").replace(/\D/g, "");
    return digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
  }

  // v1.5 (P0-2): the card below uses the venue's surface, not fixed
  // white — ivory text on white was unreadable on Summit Hall.
  return (
    <section
      id="non-responders"
      className="card-admin mt-6 p-4"
    >
      {/* v2.4 (item 7): the count rides in a sans span — in the serif
          heading, "Still waiting (0)" read as "Still waiting (o)". */}
      <h2 className="font-serif text-2xl font-semibold">
        {dict.stillWaiting}{" "}
        <span className="font-sans tabular-nums">({nonResponders.length})</span>
      </h2>
      <p className="mt-1 text-sm opacity-70">{dict.remindWhat}</p>
      {nonResponders.length === 0 ? (
        <p className="mt-2 text-sm opacity-70">
          {guestCount === 0 ? dict.noGuestsWaiting : dict.allReplied}
        </p>
      ) : (
        <>
        <ul className="mt-3 space-y-2">
          {shown.map((g) => (
            <li
              key={g.id}
              className="flex items-center justify-between gap-3 rounded-xl bg-black/5 p-3 text-sm"
            >
              <span>
                <strong>{g.name}</strong>
                {/* Living Demo (D-LD2): a sample awaiting a reply is
                    still a sample row — labelled like every other. */}
                {g.isSample && <SampleBadge />}
                {/* v1.5 (P0-2): the chip below was bg-amber-100 — a light
                    amber chip with ivory text on the dark Summit theme. */}
                {g.source === "general" && !g.approved && (
                  <span className="ms-2 rounded-full border px-2 py-0.5 text-xs" style={{ background: `${theme.gold}33`, borderColor: `${theme.gold}66` }}>
                    {dict.fromGeneralLink}
                  </span>
                )}
              </span>
              <span className="flex gap-2">
                {g.source === "general" && !g.approved && (
                  <button
                    type="button"
                    onClick={() => onApprove(g.id)}
                    className="rounded-full px-3 py-1.5 text-xs font-bold"
                    style={{ background: theme.gold, color: "#2A1D13" }}
                  >
                    {dict.approve}
                  </button>
                )}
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
                  href={remindUrl(g)}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => onRemind(g.id)}
                  className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                  style={{ borderColor: `${theme.gold}88` }}
                >
                  {reminded.has(g.id) ? dict.remindOpened : dict.remind}
                </a>
              </span>
            </li>
          ))}
        </ul>
        {nonResponders.length > 20 && (
          <div className="mt-3 flex items-center justify-between gap-3 text-sm">
            <p className="opacity-70">
              {dict.showingOf
                .replace("{shown}", String(shown.length))
                .replace("{total}", String(nonResponders.length))}
            </p>
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: `${theme.gold}88` }}
            >
              {showAll ? dict.showLess : dict.showAll}
            </button>
          </div>
        )}
        </>
      )}
      <WriteWithAiSheet
        open={aiGuest !== null}
        onClose={() => setAiGuest(null)}
        eventId={event.id}
        facts={{ name: event.name, date: event.date, venueName: venue?.name ?? null }}
        defaultKind="reminder"
        guest={aiGuest}
        settingsHref={`/events/${event.id}/settings`}
        onWhatsAppOpened={(guestId) => {
          onRemind(guestId);
          setAiGuest(null);
        }}
      />
    </section>
  );
}
