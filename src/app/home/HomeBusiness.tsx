import Link from "next/link";
import { formatEventDate, type Dict, type Lang } from "@/lib/i18n";
import {
  calendarStrip,
  clientsRollup,
  repeatCandidates,
  type BusinessEvent,
} from "@/lib/shared/focus-order";
import HomeAssetRow from "./HomeAssetRow";

/**
 * Design42 S5 — the organizer's business assets as disclosure
 * rows under the occasions: calendar, clients, team, repeat.
 * Each row carries its next true thing by name (next night,
 * first client, last finished event); the full lists open only
 * when wanted. The scroll-spy nav chips that duplicated these
 * rows are deleted (HomeBusinessNav orphaned — coordinator
 * delete sequence). Anchors #calendar #clients #team #repeat
 * keep landing on their rows.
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
  const nextNight = calendar[0]?.items[0];

  return (
    <div data-home-business>
      <HomeAssetRow id="calendar" asset="calendar" title={dict.homeCalendarTitle}
        fact={nextNight
          ? <><bdi>{nextNight.name}</bdi>{" · "}<bdi>{formatEventDate(new Date(nextNight.date), lang)}</bdi></>
          : dict.homeCalendarEmpty}>
        <p className="chrome-ink-2 text-sm leading-relaxed">{dict.homeCalendarWhat}</p>
        {calendar.length === 0 ? (
          <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{dict.homeCalendarEmpty}</p>
        ) : (
          calendar.map((month) => (
            <div key={month.monthKey} className="mt-4">
              <h3 className="eyebrow eyebrow-gold"><bdi>{monthName(month.monthKey)}</bdi></h3>
              <ul className="mt-1 divide-y" style={{ borderColor: "var(--gold-hairline)" }}>
                {month.items.map((event) => (
                  <li key={event.id}>
                    <Link href={`/events/${event.id}`} className="flex min-h-11 items-center gap-4 py-2">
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
            <a href="#events" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
              {dict.homeCalendarMore.replace("{count}", String(calendarMore))}
            </a>
          </p>
        )}
      </HomeAssetRow>

      <HomeAssetRow id="clients" asset="clients" title={dict.homeClientsTitle}
        fact={clients[0] ? <bdi>{clients[0].label}</bdi> : dict.homeClientsEmpty}>
        <p className="chrome-ink-2 text-sm leading-relaxed">{dict.homeClientsWhat}</p>
        {clients.length === 0 ? (
          <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{dict.homeClientsEmpty}</p>
        ) : (
          <ul className="mt-1 divide-y" style={{ borderColor: "var(--gold-hairline)" }}>
            {clients.map((client) => (
              <li key={client.label} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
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
      </HomeAssetRow>

      <HomeAssetRow id="team" asset="team" title={dict.homeTeamTitle}>
        <p className="chrome-ink-2 text-sm leading-relaxed">{dict.homeTeamWhat}</p>
        {teamEnabled ? (
          <Link
            href="/team"
            className="chrome-btn-secondary mt-3 inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-bold"
          >
            {dict.homeTeamOpen}
          </Link>
        ) : (
          <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{dict.homeTeamOff}</p>
        )}
      </HomeAssetRow>

      <HomeAssetRow id="repeat" asset="repeat" title={dict.homeRepeatTitle}
        fact={repeat[0] ? <bdi>{repeat[0].name}</bdi> : dict.homeRepeatEmpty}>
        <p className="chrome-ink-2 text-sm leading-relaxed">{dict.homeRepeatWhat}</p>
        {repeat.length === 0 ? (
          <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{dict.homeRepeatEmpty}</p>
        ) : (
          <ul className="mt-1 divide-y" style={{ borderColor: "var(--gold-hairline)" }}>
            {repeat.map((event) => (
              <li key={event.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1">
                <span className="min-w-0 text-sm">
                  <span className="block truncate font-bold"><bdi>{event.name}</bdi></span>
                  <span className="chrome-ink-2 block">
                    <bdi>{formatEventDate(new Date(event.date), lang)}</bdi>
                    {event.clientLabel ? <> · <bdi>{event.clientLabel}</bdi></> : null}
                  </span>
                </span>
                <Link
                  href={`/events/${event.id}/duplicate`}
                  className="inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4"
                >
                  {dict.duplicateEvent}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {repeatMore > 0 && (
          <p className="chrome-ink-2 mt-3 text-sm">
            <a href="#events" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
              {dict.homeRepeatMore.replace("{count}", String(repeatMore))}
            </a>
          </p>
        )}
      </HomeAssetRow>
    </div>
  );
}
