import type { CSSProperties } from "react";
import Link from "next/link";
import { DEMO_EVENT_ID, listVisibleEvents } from "@/features/events";
import { listVenues } from "@/features/seating";
import { SansDigits } from "@/components/ui";
import HostHeader from "@/components/HostHeader";
import { cookies } from "next/headers";
import { demoEventName, formatEventTime, getDict, LANG_COOKIE, parseLang, venueName } from "@/lib/i18n";
import ResendLink from "@/components/ResendLink";
import PersonaCards from "@/components/PersonaCards";

export const dynamic = "force-dynamic";

export default async function Home() {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  // ATLAS W2-04: scoped anonymous list (demo only, enforced in
  // SQL) — the front door never loads other hosts' events to
  // render the demo. The unscoped listing no longer exists.
  const events = await listVisibleEvents(null);
  const venues = new Map((await listVenues()).map((v) => [v.id, v]));
  // The demo is the front door (v2.2): the explore entry shows only
  // when the demo event actually exists.
  const demo = events.find((e) => e.id === DEMO_EVENT_ID);
  // Step 7 (integration round, F P1): the hero card's date, in the
  // invitation's own masthead shape — a giant numeral beside the
  // stacked month / weekday + time / venue (InviteScreen's block,
  // at card scale). Same locale rule as the invitation (ar-EG /
  // en-US); the numeral itself is locale-shaped.
  const demoDate = demo ? new Date(demo.date) : null;
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const dayNumeral = demoDate
    ? demoDate.toLocaleDateString(locale, { day: "numeric" })
    : "";
  const monthYear = demoDate
    ? demoDate.toLocaleDateString(locale, { month: "long", year: "numeric" })
    : "";
  const weekday = demoDate
    ? demoDate.toLocaleDateString(locale, { weekday: "long" })
    : "";
  const timeStr = demoDate ? formatEventTime(demoDate, lang) : "";
  const demoVenue = demo?.venueId ? venues.get(demo.venueId) : undefined;

  return (
    <main className="rise mx-auto max-w-3xl px-4 pb-16 pt-8">
      {/* v1.5 (P1-4): the subline is the decided positioning, word
          for word — the headline alone ("The invitation that seats
          itself.") does not say what the product does. */}
      <HostHeader eyebrow={dict.brand} title={dict.tagline} subline={dict.taglineSub} />

      {/* Wave 3 Slice 4 (audit T5): persona doors FIRST — the demo
          invitation below is proof, not the whole front door. */}
      <PersonaCards dict={dict} />

      {/* v2.6 (P1-8): the demo is the HERO — "try it yourself,
          book a seat" — not an entry in a list. A first-time buyer
          opens the demo, adds themself as a guest, and books a seat:
          the whole journey, in under a minute.
          Step 7 (F P1): the hero is now a miniature black invitation
          card — the seal, the script name, the big date numeral, the
          gold CTA — reusing InviteScreen's seal + night-curtain
          treatment at card scale. The card is ALWAYS the black
          invitation (Screen 1 v3: bg #171310, ivory ink, gold,
          burgundy curtain strips), whatever the page's light/dark
          setting — it shows the invitation the buyer is being sold,
          not the venue theme's light surface. The seal letter is
          the demo name's first letter, exactly as the guest-facing
          invitation draws it (InviteScreen uses event.name, so the
          seal reads "M" in both languages). */}
      {demo && demoDate && (
        <section
          className="night-curtain rise mt-8 overflow-hidden rounded-3xl py-6 text-center shadow-md"
          style={
            {
              background: "#171310",
              color: "#FAF6EF",
              "--night-curtain-a": "#6D1A2D",
              "--night-curtain-b": "#571423",
            } as CSSProperties
          }
        >
          <div
            className="night-seal-glow relative mx-auto flex h-16 w-16 items-center justify-center rounded-full font-serif text-3xl font-bold shadow-xl"
            style={{ background: "#171310", color: "#C9A227" }}
          >
            <svg
              className="absolute inset-0 h-full w-full"
              viewBox="0 0 80 80"
              aria-hidden
            >
              <circle
                cx="40"
                cy="40"
                r="38.5"
                fill="none"
                stroke="#C9A227"
                strokeWidth="2"
                pathLength={100}
                strokeDasharray={100}
                strokeDashoffset={100}
                className="night-seal-draw"
              />
            </svg>
            <span className="night-seal-letter">
              {demo.name.charAt(0).toUpperCase()}
            </span>
          </div>
          <p className="eyebrow mt-6" style={{ color: "#C9A227" }}>
            {dict.cordiallyInvited}
          </p>
          <p className="font-script mt-4 break-words text-5xl leading-tight [overflow-wrap:anywhere]">
            <SansDigits text={demoEventName(demo.id, demo.name, lang)} />
          </p>
          <div className="divider-diamond mx-auto mt-6 max-w-xs">
            <span className="text-xs" style={{ color: "#C9A227" }}>
              ◆
            </span>
          </div>
          <div className="mt-6 flex items-center justify-center gap-3">
            <span
              className="text-5xl font-bold leading-none"
              style={{ color: "#C9A227" }}
            >
              {dayNumeral}
            </span>
            <span className="text-start text-[11px] font-semibold uppercase leading-relaxed tracking-wide opacity-80">
              <span className="block">
                <bdi>{monthYear}</bdi>
              </span>
              <span className="block">
                <bdi>{weekday}</bdi> — <span dir="ltr">{timeStr}</span>
              </span>
              {demoVenue && (
                <span className="block">
                  <bdi>{venueName(demoVenue, lang)}</bdi>
                </span>
              )}
            </span>
          </div>
          <p className="mx-auto mt-6 max-w-sm text-sm leading-relaxed opacity-80">
            {dict.heroDemoWhat}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link
              href={`/events/${demo.id}`}
              className="night-cta-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
            >
              {dict.heroTryDemo}
            </Link>
            <Link
              href={`/events/${demo.id}/guests`}
              className="inline-block rounded-full border px-5 py-3 text-sm font-semibold"
              style={{ borderColor: "#C9A22788" }}
            >
              {dict.handoverGoGuests}
            </Link>
          </div>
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
          href="/door"
          className="rounded-full border px-5 py-3 text-sm font-semibold"
          style={{ borderColor: "#C9A22788" }}
        >
          {dict.checkIn}
        </Link>
      </div>

      {/* Step 7 (F P1): the "How it works" numbered list is gone —
          the guest journey told as 4 frames (invitation → hall →
          confirm → entry card) under the night-progress 4-segment
          motif, all four filled: the demo hero above IS the
          explanation, these frames name its beats. The old host
          steps (homeGuideStep1..5) were removed from the dictionary
          in the premium round (Step 9 dict cleanup). */}
      <section
        className="mt-8 rounded-2xl border bg-white/60 p-5"
        style={{ borderColor: "#C9A22744" }}
      >
        <h2 className="font-serif text-2xl font-semibold">{dict.homeGuideTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed opacity-70">{dict.homeGuideIntro}</p>
        <div
          className="night-progress mt-4"
          aria-hidden="true"
          style={
            {
              "--night-gold": "#C9A227",
              "--night-track": "#C9A22744",
            } as CSSProperties
          }
        >
          <i className="on" />
          <i className="on" />
          <i className="on" />
          <i className="on" />
        </div>
        <ol className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            dict.homeJourneyInvite,
            dict.homeJourneyHall,
            dict.homeJourneyConfirm,
            dict.homeJourneyCard,
          ].map((label, i) => (
            <li key={label} className="flex items-center gap-2 text-sm font-semibold">
              {/* Details Wave 1 (audit S4): the badge numeral is
                  decorative — the <ol> already numbers the step,
                  so screen readers heard "1. 1 Invitation". */}
              <span
                aria-hidden="true"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold"
                style={{ borderColor: "#C9A22788", color: "#8A6D1B" }}
              >
                {i + 1}
              </span>
              <span>{label}</span>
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
