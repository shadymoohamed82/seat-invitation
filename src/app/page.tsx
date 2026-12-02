import Link from "next/link";
import { listEvents } from "@/lib/events";
import { DEMO_EVENT_ID } from "@/lib/demo";
import { listVenues } from "@/lib/venues";
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, SansDigits } from "@/components/ui";
import { cookies } from "next/headers";
import { formatEventDateTime, formatGuestCount, getDict, LANG_COOKIE, parseLang, venueName } from "@/lib/i18n";
import { eventState } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Home() {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const events = listEvents();
  const venues = new Map(listVenues().map((v) => [v.id, v]));
  // The demo is the front door (v2.2): the explore entry shows only
  // when the demo event actually exists.
  const demo = events.find((e) => e.id === DEMO_EVENT_ID);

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
          {/* v1.5 (P1-4): the subline is the decided positioning, word
              for word — the headline alone ("The invitation that seats
              itself.") does not say what the product does. */}
          <p className="mt-2 max-w-md text-sm leading-relaxed opacity-70">
            {dict.taglineSub}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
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

      {/* How it works (v2.2): a first-time host must see, at a glance,
          what the product is and what to do first — the tagline alone
          does not say it. The demo entry is the front door: the demo
          dashboard opens without a host link. */}
      <section
        className="mt-8 rounded-2xl border bg-white/60 p-5"
        style={{ borderColor: "#C9A22744" }}
      >
        <h2 className="font-serif text-2xl font-semibold">{dict.homeGuideTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed opacity-70">{dict.homeGuideIntro}</p>
        <ol className="mt-4 space-y-2 text-sm">
          {[
            dict.homeGuideStep1,
            dict.homeGuideStep2,
            dict.homeGuideStep3,
            dict.homeGuideStep4,
            dict.homeGuideStep5,
          ].map((step, i) => (
            <li key={i} className="flex items-baseline gap-2">
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold"
                style={{ borderColor: "#C9A22788", color: "#8A6D1B" }}
              >
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        {demo && (
          <div className="mt-5 border-t pt-4" style={{ borderColor: "#C9A22733" }}>
            <Link
              href={`/events/${demo.id}`}
              className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
            >
              {dict.exploreDemo}
            </Link>
            <p className="mt-2 text-sm opacity-70">{dict.exploreDemoWhat}</p>
          </div>
        )}
      </section>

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
              // Visible state (v1.4), derived from the date: a finished
              // event offers Duplicate, not another live push.
              const state = eventState(event);
              return (
                <li
                  key={event.id}
                  className="overflow-hidden rounded-2xl border bg-white/60 shadow-sm"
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
                  <Link href={`/events/${event.id}`} className="card-hover block">
                    <div className="p-4">
                      <p className="flex flex-wrap items-center gap-2 break-words font-serif text-2xl font-semibold">
                        {/* v2.5 (A11): min-w-0 + anywhere — the span is a
                            flex item; without min-w-0 it refuses to shrink
                            below its longest word, so a spaceless name
                            stretches the card (and the page) instead of
                            breaking. */}
                        <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                          <SansDigits text={event.name} />
                        </span>
                        <span
                          className="rounded-full border px-2.5 py-0.5 font-sans text-[11px] font-bold tracking-wide"
                          style={{
                            borderColor: state === "finished" ? "#6B543F88" : "#C9A22788",
                            color: state === "finished" ? "#6B543F" : "#8A6D1B",
                          }}
                        >
                          {state === "finished" ? dict.finished : dict.upcoming}
                        </span>
                      </p>
                      {/* Date + time stay together on one line
                          (v1.2 — P1-7): the date used to wrap mid-phrase
                          on a phone card. The line may still wrap
                          between the venue name and the date. */}
                      <p className="mt-1 text-sm opacity-70">
                        {venue ? `${venueName(venue, lang)} · ` : ""}
                        <span className="whitespace-nowrap">
                          {formatEventDateTime(new Date(event.date), lang)}
                        </span>
                        {/* v1.5 (P1-7): the guest count — two events
                            with the same name and venue are now
                            tellable apart at a glance. */}
                        {` · ${formatGuestCount(event.guestCount, lang)}`}
                      </p>
                    </div>
                  </Link>
                  {/* v2.5 (A12): Duplicate on every event, not only
                      finished ones — the same gate the dashboard had. */}
                  <div className="border-t px-4 py-3" style={{ borderColor: "#C9A22733" }}>
                    <Link
                      href={`/events/${event.id}/duplicate`}
                      className="rounded-full border px-4 py-2 text-sm font-semibold"
                      style={{ borderColor: "#C9A22788" }}
                    >
                      {dict.duplicateEvent}
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
