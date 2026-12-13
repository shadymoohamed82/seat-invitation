import type { CSSProperties } from "react";
import Link from "next/link";
import { DEMO_EVENT_ID, listVisibleEvents } from "@/features/events";
import { listVenues } from "@/features/seating";
import { SansDigits } from "@/components/ui";
import HostHeader from "@/components/HostHeader";
import { cookies } from "next/headers";
import { demoEventName, formatEventTime, getDict, LANG_COOKIE, parseLang, venueName } from "@/lib/i18n";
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
  // R2-4: artefact identity = the demo venue's registry record;
  // Grand Hall is the demo's hall, so it is the honest fallback.
  const demoVenue =
    (demo?.venueId ? venues.get(demo.venueId) : undefined) ??
    venues.get("grand-hall");

  return (
    <main className="rise mx-auto max-w-3xl px-4 pb-16 pt-8">
      {/* v1.5 (P1-4): the subline is the decided positioning, word
          for word — the headline alone ("The invitation that seats
          itself.") does not say what the product does. */}
      <HostHeader eyebrow={dict.brand} title={dict.tagline} subline={dict.taglineSub} />

      {/* Wave 3 Slice 4 (audit T5): persona doors FIRST — the demo
          invitation below is proof, not the whole front door. */}
      <PersonaCards dict={dict} />

      {/* R2-4 (H5 fix): the demo is a labelled live-demo artefact
          in the demo hall's OWN identity — colours read from the
          venue registry record for the demo's venue (Grand Hall
          cream/ink/burgundy), never hardcoded black. First
          impression = the product inside. The frame label says
          plainly that this is a live demo. */}
      {demo && demoDate && demoVenue && (
        <section aria-label={dict.landingLiveDemo} data-live-demo-artefact className="rise mt-10">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="eyebrow eyebrow-gold">{dict.landingLiveDemo}</p>
            <p className="text-sm opacity-70">{dict.landingLiveDemoWhat}</p>
          </div>
          <div
            className="mt-3 overflow-hidden rounded-3xl border py-6 text-center shadow-md"
            style={{
              background: demoVenue.theme.bg,
              color: demoVenue.theme.ink,
              borderColor: demoVenue.theme.goldDeep,
            }}
          >
            <p className="eyebrow" style={{ color: demoVenue.theme.burgundy }}>
              {dict.cordiallyInvited}
            </p>
            <p className="font-script mt-4 break-words px-4 text-5xl leading-tight [overflow-wrap:anywhere]">
              <SansDigits text={demoEventName(demo.id, demo.name, lang)} />
            </p>
            <div className="divider-diamond mx-auto mt-6 max-w-xs">
              <span className="text-xs" style={{ color: demoVenue.theme.goldDeep }}>◆</span>
            </div>
            <div className="mt-6 flex items-center justify-center gap-3 px-4">
              <span className="text-5xl font-bold leading-none" style={{ color: demoVenue.theme.burgundy }}>
                {dayNumeral}
              </span>
              <span className="text-start text-[11px] font-semibold uppercase leading-relaxed tracking-wide" style={{ color: demoVenue.theme.muted }}>
                <span className="block"><bdi>{monthYear}</bdi></span>
                <span className="block">
                  <bdi>{weekday}</bdi> — <span dir="ltr">{timeStr}</span>
                </span>
                <span className="block"><bdi>{venueName(demoVenue, lang)}</bdi></span>
              </span>
            </div>
            <p className="mx-auto mt-6 max-w-sm px-4 text-sm leading-relaxed" style={{ color: demoVenue.theme.muted }}>
              {dict.heroDemoWhat}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-3 px-4">
              <Link
                href={`/events/${demo.id}`}
                className="inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
                style={{ background: demoVenue.theme.ink, color: demoVenue.theme.bg }}
              >
                {dict.heroTryDemo}
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* R2-4: journey strip only — four beats, no how-it-works
          card prose competing with the doors and the demo. */}
      <section aria-label={dict.homeGuideTitle} className="mt-10">
        <div
          className="night-progress"
          aria-hidden="true"
          style={{ "--night-gold": "#C9A227", "--night-track": "#C9A22744" } as CSSProperties}
        >
          <i className="on" /><i className="on" /><i className="on" /><i className="on" />
        </div>
        <ol className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[dict.homeJourneyInvite, dict.homeJourneyHall, dict.homeJourneyConfirm, dict.homeJourneyCard].map((label, i) => (
            <li key={label} className="flex items-center gap-2 text-sm font-semibold">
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

      {/* R2-4: quiet footer links only. The recovery form left
          the landing for /invite/recover; a lost guest, a host
          and the door team each get one calm door. No public
          events list, no price/lock copy. */}
      <footer className="mt-12 border-t pt-6" style={{ borderColor: "#C9A22744" }}>
        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Link href="/invite/recover" className="font-semibold underline">
            {dict.landingLostLink}
          </Link>
          <Link href="/home" className="font-semibold underline">
            {dict.landingHostSignIn}
          </Link>
          <Link href="/door" className="font-semibold underline">
            {dict.landingDoorTeam}
          </Link>
        </nav>
      </footer>
    </main>
  );
}
