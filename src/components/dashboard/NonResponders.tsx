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
import { useLang } from "@/components/LanguageProvider";
import { venueName } from "@/lib/i18n";
import type { Event, GuestView, Venue, VenueTheme } from "@/lib/types";

export default function NonResponders({
  event,
  venue,
  nonResponders,
  reminded,
  onApprove,
  onRemind,
  theme,
}: {
  event: Event;
  venue: Venue;
  nonResponders: GuestView[];
  reminded: Set<string>;
  onApprove: (guestId: string) => void;
  onRemind: (guestId: string) => void;
  theme: VenueTheme;
}) {
  const { dict, lang } = useLang();
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const dateText = new Date(event.date).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  function remindUrl(guest: GuestView): string {
    const link = `${origin}/invite/${guest.token}`;
    const message = dict.remindMessage
      .replace("{name}", guest.name)
      .replace("{event}", event.name)
      .replace("{date}", dateText)
      .replace("{venue}", venueName(venue, lang))
      .replace("{link}", link);
    return `https://wa.me/?text=${encodeURIComponent(message)}`;
  }

  return (
    <section
      className="mt-6 rounded-2xl border bg-white/60 p-4"
      style={{ borderColor: `${theme.gold}44` }}
    >
      <h2 className="font-serif text-2xl font-semibold">
        {dict.stillWaiting} ({nonResponders.length})
      </h2>
      <p className="mt-1 text-sm opacity-70">{dict.remindWhat}</p>
      {nonResponders.length === 0 ? (
        <p className="mt-2 text-sm opacity-70">—</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {nonResponders.slice(0, 20).map((g) => (
            <li
              key={g.id}
              className="flex items-center justify-between gap-3 rounded-xl bg-black/5 p-3 text-sm"
            >
              <span>
                <strong>{g.name}</strong>
                {g.source === "general" && !g.approved && (
                  <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs">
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
      )}
    </section>
  );
}
