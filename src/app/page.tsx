import Link from "next/link";
import { listEvents } from "@/lib/events";
import { listVenues } from "@/lib/venues";
import { LanguageToggle } from "@/components/LanguageProvider";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang, venueName } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default async function Home() {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const events = listEvents();
  const venues = new Map(listVenues().map((v) => [v.id, v]));

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: "#C9A227" }}>
            {dict.brand}
          </p>
          <h1 className="font-serif mt-2 text-4xl font-semibold leading-tight">
            {dict.tagline}
          </h1>
        </div>
        <LanguageToggle />
      </header>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/events/new"
          className="btn-gold rounded-full px-5 py-3 text-sm font-bold tracking-wide"
        >
          + {dict.newEvent}
        </Link>
        <Link
          href="/checkin"
          className="rounded-full border px-5 py-3 text-sm font-semibold"
          style={{ borderColor: "#C9A22788" }}
        >
          {dict.checkIn}
        </Link>
      </div>

      <section className="mt-10">
        <h2 className="eyebrow opacity-70">{dict.events}</h2>
        {events.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed p-6 text-sm opacity-70">
            {dict.noEvents}
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {events.map((event) => {
              const venue = venues.get(event.venueId);
              return (
                <li key={event.id}>
                  <Link
                    href={`/events/${event.id}`}
                    className="block overflow-hidden rounded-2xl border bg-white/60 shadow-sm transition hover:shadow-md"
                    style={{ borderColor: "#C9A22744" }}
                  >
                    {/* Slim theme strip only — the venue name used to
                        appear here AND in the line below (v1.2 — P1-7);
                        the name now appears once, in the details. */}
                    {venue && (
                      <div
                        className="h-1.5"
                        style={{
                          background: `linear-gradient(90deg, ${venue.theme.gold} 0%, ${venue.theme.bg} 100%)`,
                        }}
                        aria-hidden
                      />
                    )}
                    <div className="p-4">
                      <p className="font-serif text-2xl font-semibold">
                        {event.name}
                      </p>
                      {/* Date + time stay together on one line
                          (v1.2 — P1-7): the date used to wrap mid-phrase
                          on a phone card. The line may still wrap
                          between the venue name and the date. */}
                      <p className="mt-1 text-sm opacity-70">
                        {venue ? `${venueName(venue, lang)} · ` : ""}
                        <span className="whitespace-nowrap">
                          {new Date(event.date).toLocaleDateString(undefined, {
                            weekday: "long",
                            year: "numeric",
                            month: "long",
                            day: "numeric",
                          })}{" "}
                          ·{" "}
                          {new Date(event.date).toLocaleTimeString(undefined, {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
