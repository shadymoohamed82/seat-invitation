import Link from "next/link";
import { listEvents } from "@/lib/events";
import { DEMO_EVENT_ID } from "@/lib/demo";
import { listVenues } from "@/lib/venues";
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, SansDigits } from "@/components/ui";
import { cookies } from "next/headers";
import { demoEventName, formatEventDateTime, formatGuestCount, getDict, LANG_COOKIE, parseLang, venueName } from "@/lib/i18n";
import ResendLink from "@/components/ResendLink";

export const dynamic = "force-dynamic";

export default async function Home() {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const events = await listEvents();
  const venues = new Map((await listVenues()).map((v) => [v.id, v]));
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

      {/* v2.6 (P1-8): the demo is the HERO — "try it yourself,
          book a seat" — not an entry in a list. A first-time buyer
          opens the demo, adds themself as a guest, and books a seat:
          the whole journey, in under a minute. */}
      {demo && (
        <section
          className="mt-8 rounded-3xl border-2 bg-[#FAF6EF] p-6 shadow-md"
          style={{ borderColor: "#C9A227" }}
        >
          <h2 className="font-serif text-3xl font-semibold">{dict.heroTryDemo}</h2>
          <p className="mt-2 text-sm leading-relaxed opacity-80">{dict.heroDemoWhat}</p>
          <p className="mt-3 font-serif text-2xl font-semibold">
            <SansDigits text={demoEventName(demo.id, demo.name, lang)} />
          </p>
          <p className="mt-1 text-sm opacity-70">
            {demo.venueId && venues.get(demo.venueId)
              ? `${venueName(venues.get(demo.venueId)!, lang)} · `
              : ""}
            <span className="whitespace-nowrap">
              {formatEventDateTime(new Date(demo.date), lang)}
            </span>
            {` · ${formatGuestCount(demo.guestCount, lang)}`}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href={`/events/${demo.id}`}
              className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
            >
              {dict.exploreDemo}
            </Link>
            <Link
              href={`/events/${demo.id}/guests`}
              className="inline-block rounded-full border px-5 py-3 text-sm font-semibold"
              style={{ borderColor: "#C9A22788" }}
            >
              {dict.handoverGoGuests}
            </Link>
          </div>
          <p className="mt-3 text-sm opacity-70">{dict.exploreDemoWhat}</p>
        </section>
      )}

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/events/new"
          className="btn-gold rounded-full px-5 py-3 text-sm font-bold tracking-wide"
        >
          {dict.newEvent}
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
      </section>

      {/* v2.6 (P1-8): no public events list. Real events are
          private by default — the demo above is the only event a
          visitor sees. Hosts reach their own events through their
          host link, and guests through their invitation link. */}
      <section className="mt-10">
        <ResendLink />
      </section>
    </main>
  );
}
