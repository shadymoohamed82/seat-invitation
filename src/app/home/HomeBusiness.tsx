import Link from "next/link";
import { formatEventDate, type Dict, type Lang } from "@/lib/i18n";
import {
  calendarStrip,
  clientsRollup,
  repeatCandidates,
  type BusinessEvent,
} from "@/lib/shared/focus-order";

/**
 * Slice I — the account home as the organizer's business home
 * (Shady 2026-12-15: "account home, clients, halls, calendar,
 * team, repeat nights — visible journey not buried").
 *
 * Before: "My events" — a list, with clients only as filter
 * chips inside it, halls below templates inside the division,
 * team a flag-gated button, repeat only on each card, and no
 * calendar at all. Now the business stands first, in the
 * order an organizer thinks: the calendar of coming nights,
 * the clients those nights belong to, the halls (anchor to
 * the existing My halls section), the team, and repeat
 * nights ready to duplicate. A business nav row jumps to
 * each section; the event division below keeps its contract
 * (search, Upcoming | Finished, templates, halls, finished).
 *
 * Honest by construction: every number is a rollup of the
 * account's own freshly loaded events and private client
 * labels (focus-order.ts) — no new query, no widened scope.
 * Team while its flag is off says so plainly and links
 * nowhere dead; while on, it opens /team. Nothing here
 * sends anything; duplicate reuses the existing form.
 */
export default function HomeBusiness({
  dict,
  lang,
  events,
  teamEnabled,
}: {
  dict: Dict;
  lang: Lang;
  events: BusinessEvent[];
  teamEnabled: boolean;
}) {
  const calendar = calendarStrip(events);
  // Honest truncation: the strip shows the soonest few; say how
  // many more exist instead of letting nights silently vanish.
  const calendarShown = calendar.reduce((n, m) => n + m.items.length, 0);
  const calendarMore = events.filter((e) => e.state !== "finished").length - calendarShown;
  const clients = clientsRollup(events);
  const repeat = repeatCandidates(events);
  const repeatMore = events.filter((e) => e.state === "finished").length - repeat.length;
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const monthName = (monthKey: string) =>
    new Date(`${monthKey}-15T12:00:00`).toLocaleDateString(locale, {
      month: "long",
      year: "numeric",
    });
  const dayNumeral = (date: string) =>
    new Date(date).toLocaleDateString(locale, { day: "numeric" });

  const nav: { href: string; label: string }[] = [
    { href: "#calendar", label: dict.homeCalendarTitle },
    { href: "#clients", label: dict.homeClientsTitle },
    { href: "#events", label: dict.homeTitle },
    { href: "#my-halls", label: dict.homeHallsTitle },
    { href: "#team", label: dict.homeTeamTitle },
    { href: "#repeat", label: dict.homeRepeatTitle },
  ];

  return (
    <div data-home-business>
      <nav
        aria-label={dict.homeBusinessNavLabel}
        className="mt-6 flex flex-wrap gap-2"
      >
        {nav.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="min-h-11 rounded-full border px-4 py-2 text-sm font-bold"
            style={{ borderColor: "var(--chrome-line-strong)" }}
          >
            {item.label}
          </a>
        ))}
      </nav>

      <section id="calendar" className="chrome-card mt-8 scroll-mt-8 p-5" aria-label={dict.homeCalendarTitle}>
        <h2 className="chrome-title text-2xl">{dict.homeCalendarTitle}</h2>
        <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">{dict.homeCalendarWhat}</p>
        {calendar.length === 0 ? (
          <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{dict.homeCalendarEmpty}</p>
        ) : (
          calendar.map((month) => (
            <div key={month.monthKey} className="mt-4">
              <h3 className="eyebrow eyebrow-gold"><bdi>{monthName(month.monthKey)}</bdi></h3>
              <ul className="mt-2 divide-y" style={{ borderColor: "var(--chrome-line)" }}>
                {month.items.map((event) => (
                  <li key={event.id}>
                    <Link href={`/events/${event.id}`} className="flex items-center gap-4 py-3">
                      <span
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-base font-bold"
                        style={{ borderColor: "var(--chrome-line-strong)", color: "var(--chrome-accent-strong)" }}
                      >
                        {dayNumeral(event.date)}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold"><bdi>{event.name}</bdi></span>
                        <span className="chrome-ink-2 block text-sm">
                          <bdi>{formatEventDate(new Date(event.date), lang)}</bdi>
                          {event.clientLabel ? <> · <bdi>{event.clientLabel}</bdi></> : null}
                          {event.state === "tonight" ? <> · {dict.homeChipTonight}</> : null}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
        {calendarMore > 0 && (
          <p className="chrome-ink-2 mt-3 text-sm">
            <a href="#events" className="font-semibold underline underline-offset-4">
              {dict.homeCalendarMore.replace("{count}", String(calendarMore))}
            </a>
          </p>
        )}
      </section>

      <section id="clients" className="chrome-card mt-6 scroll-mt-8 p-5" aria-label={dict.homeClientsTitle}>
        <h2 className="chrome-title text-2xl">{dict.homeClientsTitle}</h2>
        <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">{dict.homeClientsWhat}</p>
        {clients.length === 0 ? (
          <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{dict.homeClientsEmpty}</p>
        ) : (
          <ul className="mt-3 divide-y" style={{ borderColor: "var(--chrome-line)" }}>
            {clients.map((client) => (
              <li key={client.label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                <span className="text-sm font-bold"><bdi>{client.label}</bdi></span>
                <span className="chrome-ink-2 text-sm">
                  {dict.homeClientNights
                    .replace("{upcoming}", String(client.upcoming))
                    .replace("{finished}", String(client.finished))}
                  {client.nextDate && client.nextEventId ? (
                    <>
                      {" · "}
                      <Link href={`/events/${client.nextEventId}`} className="font-semibold underline underline-offset-4">
                        <bdi>{formatEventDate(new Date(client.nextDate), lang)}</bdi>
                      </Link>
                    </>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <section id="team" className="chrome-card scroll-mt-8 p-5" aria-label={dict.homeTeamTitle}>
          <h2 className="chrome-title text-2xl">{dict.homeTeamTitle}</h2>
          <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">{dict.homeTeamWhat}</p>
          {teamEnabled ? (
            <Link
              href="/team"
              className="btn-gold mt-4 inline-block rounded-full px-5 py-2.5 text-sm font-bold tracking-wide"
            >
              {dict.homeTeamOpen}
            </Link>
          ) : (
            <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{dict.homeTeamOff}</p>
          )}
        </section>

        <section id="repeat" className="chrome-card scroll-mt-8 p-5" aria-label={dict.homeRepeatTitle}>
          <h2 className="chrome-title text-2xl">{dict.homeRepeatTitle}</h2>
          <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">{dict.homeRepeatWhat}</p>
          {repeat.length === 0 ? (
            <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{dict.homeRepeatEmpty}</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {repeat.map((event) => (
                <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="min-w-0 text-sm">
                    <span className="block truncate font-bold"><bdi>{event.name}</bdi></span>
                    <span className="chrome-ink-2 block">
                      <bdi>{formatEventDate(new Date(event.date), lang)}</bdi>
                      {event.clientLabel ? <> · <bdi>{event.clientLabel}</bdi></> : null}
                    </span>
                  </span>
                  <Link
                    href={`/events/${event.id}/duplicate`}
                    className="text-sm font-bold underline underline-offset-4"
                  >
                    {dict.duplicateEvent}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {repeatMore > 0 && (
            <p className="chrome-ink-2 mt-3 text-sm">
              <a href="#events" className="font-semibold underline underline-offset-4">
                {dict.homeRepeatMore.replace("{count}", String(repeatMore))}
              </a>
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
