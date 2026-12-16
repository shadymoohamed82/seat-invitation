import type { CSSProperties } from "react";
import Link from "next/link";
import { DEMO_EVENT_ID, listVisibleEvents } from "@/features/events";
import { listVenues } from "@/features/seating";
import { SansDigits } from "@/components/ui";
import HostHeader from "@/components/HostHeader";
import { cookies } from "next/headers";
import { demoEventName, formatEventTime, getDict, LANG_COOKIE, parseLang, venueName } from "@/lib/i18n";
import PersonaCards from "@/components/PersonaCards";
import OccasionsDoor from "@/components/OccasionsDoor";
import SelfServeJourney from "@/components/SelfServeJourney";
import { OrganizerBand, OrganizerNav } from "@/components/OrganizerFrontDoor";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import Reveal from "@/components/design/Reveal";
import ChristmasEdition from "@/components/design/ChristmasEdition";
import { SeatMascot } from "@/components/mascot";
import { CircleHelp, Eye, Home as HomeIcon, LayoutDashboard, Link2, ScanLine, ShieldCheck } from "lucide-react";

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
    <main className="ds-hero core-motion mx-auto max-w-5xl px-5 pb-24 pt-6 sm:px-8">
      {/* v1.5 (P1-4): the subline is the decided positioning, word
          for word — the headline alone ("The invitation that seats
          itself.") does not say what the product does. */}
      {/* Slice I: organizer entry prominent in the nav — the gold
          action is the organizer home, core four beside it. It was
          a quiet footer link under the demo. */}
      {/* Clarity3 slice A hierarchy: masthead first (where am I,
          emotion), then ONE organized nav bar whose single gold
          CTA is organizer home; persona doors quiet beside it. */}
      <HostHeader display eyebrow={dict.brand} title={dict.tagline} subline={dict.taglineSub} />
      <OrganizerNav dict={dict} />
      <div className="relative">
        <div className="ds-hero-panel ds-grain core-hero-in" aria-hidden="true"><PersonaPhoto persona="hero" priority sizes="(max-width: 1024px) 100vw, 1024px" /></div>
        {/* Slice F: the little teddy welcomes from the hero's edge — companion,
            never centre stage; the headline stays the one distinct
            element and the doors stay the one next step. */}
        <figure className="pointer-events-none absolute bottom-2 end-3 z-10 flex items-end gap-2 sm:bottom-4 sm:end-6">
          <figcaption className="mb-3 hidden max-w-[11rem] rounded-2xl rounded-ee-sm bg-black/55 px-3 py-2 text-xs font-semibold leading-snug text-ivory backdrop-blur-sm sm:block">
            {dict.mascotWelcome}
          </figcaption>
          <SeatMascot state="welcome" size={92} label={dict.mascotLabel} />
        </figure>
      </div>

      {/* Slice B design depth: the product, working, inside the
          hero — invitation -> hall -> card with the demo's real
          name/date, one next step into the live sample. Emotion
          (the arch above) then proof (this strip), then choice
          (the doors). No new words: existing journey labels. */}
      {demo && demoDate && (
        <section aria-label={dict.landingLiveDemo} className="hero-working">
          <div className="hero-working-head">
            <p className="eyebrow eyebrow-gold">{dict.landingLiveDemo}</p>
            <p className="chrome-ink-2 text-sm">{dict.landingLiveDemoWhat}</p>
          </div>
          <div className="hero-working-beats">
            <div className="hero-beat">
              <div className="hero-beat-stage">
                <span className="hero-beat-invite">
                  <span className="hero-beat-name font-script">
                    <SansDigits text={demoEventName(demo.id, demo.name, lang)} />
                  </span>
                  <span className="hero-beat-date">
                    <bdi>{monthYear}</bdi>
                  </span>
                </span>
              </div>
              <p className="hero-beat-label">{dict.homeJourneyInvite}</p>
            </div>
            <div className="hero-beat">
              <div className="hero-beat-stage">
                <span className="hero-beat-seats" aria-hidden="true">
                  {["free","taken","","free","taken","free","taken","free","","taken","free","",
                    "free","","taken","free","taken","free"].map((s, i) => (
                    <i key={i} className={s || undefined} />
                  ))}
                </span>
              </div>
              <p className="hero-beat-label">{dict.homeJourneyHall}</p>
            </div>
            <div className="hero-beat">
              <div className="hero-beat-stage">
                <span className="hero-beat-card" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z" fill="currentColor" />
                  </svg>
                  <i /><i className="short" />
                </span>
              </div>
              <p className="hero-beat-label">{dict.homeJourneyCard}</p>
            </div>
          </div>
          <div className="hero-working-cta flex flex-wrap justify-center gap-3">
            {/* Demoted: proof, not a rival primary — quiet labelled
                secondaries; the nav gold stays the one next step.
                Mkt-B: each label lands where it says. "Try it as a
                guest" opens the guest invitation itself (it used to
                land on the organizer dashboard, so the promised
                guest experience was one more hunt away); the
                organizer's side of the same sample stays one tap
                away under its own honest label. */}
            <Link href={`/invite/general/${demo.id}`} data-demo-guest-cta className="landing-secondary-cta">
              <Eye className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>{dict.heroTryDemo}</span>
            </Link>
            <Link href={`/events/${demo.id}`} data-demo-organizer-cta className="landing-secondary-cta">
              <LayoutDashboard className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>{dict.demoTryOrganizer}</span>
            </Link>
          </div>
        </section>
      )}

      {/* Wave 3 Slice 4 (audit T5): persona doors FIRST — the demo
          invitation below is proof, not the whole front door. */}
      <PersonaCards dict={dict} />

      {/* Slice I (Shady 2026-12-15): the organizer world front
          and centre under the core doors — clients, calendar,
          halls, team, repeat nights, one tap into the account
          home. Then how starting works, then the quiet
          occasions collapsed: henna and friends stay available,
          they no longer compete with the core four. */}
      <Reveal><OrganizerBand dict={dict} cta="quiet" /></Reveal>

      {/* Christmas Edition campaign band — after the organizer
          world, before self-serve: the season invites, the
          organizer stays front-centre. */}
      <Reveal><ChristmasEdition dict={dict} /></Reveal>

      {/* Slice B: self-serve clarity — start free as a draft,
          choose, edit yourself, open when ready, edit anytime
          on the same link; link lifetime + organizer value.
          No price/lock copy on this public door. */}
      <Reveal><SelfServeJourney dict={dict} /></Reveal>

      <OccasionsDoor dict={dict} />

      {/* R2-4 (H5 fix): the demo is a labelled live-demo artefact
          in the demo hall's OWN identity — colours read from the
          venue registry record for the demo's venue (Grand Hall
          cream/ink/burgundy), never hardcoded black. First
          impression = the product inside. The frame label says
          plainly that this is a live demo. */}
      {demo && demoDate && demoVenue && (
        <Reveal><section aria-label={dict.landingLiveDemo} data-live-demo-artefact className="mx-auto mt-28 max-w-2xl sm:mt-36">
          <div className="text-center">
            <p className="eyebrow eyebrow-gold">{dict.landingLiveDemo}</p>
            <p className="chrome-ink-2 mt-2 text-sm leading-relaxed">{dict.landingLiveDemoWhat}</p>
          </div>
          <div
            className="invitation-paper mt-6 border px-5 py-14 text-center sm:px-12"
            style={{
              background: demoVenue.theme.bg,
              color: demoVenue.theme.ink,
              borderColor: demoVenue.theme.goldDeep,
            }}
          >
            <p className="eyebrow" style={{ color: demoVenue.theme.burgundy }}>
              {dict.cordiallyInvited}
            </p>
            <p className="font-script mt-6 break-words text-5xl leading-tight sm:text-6xl [overflow-wrap:anywhere]">
              <SansDigits text={demoEventName(demo.id, demo.name, lang)} />
            </p>
            <div className="divider-diamond mx-auto mt-8 max-w-xs">
              <span className="text-xs" style={{ color: demoVenue.theme.goldDeep }}>◆</span>
            </div>
            <div className="mt-8 flex items-center justify-center gap-4">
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
            <p className="mx-auto mt-8 max-w-sm text-sm leading-relaxed" style={{ color: demoVenue.theme.muted }}>
              {dict.heroDemoWhat}
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                href={`/invite/general/${demo.id}`}
                data-demo-guest-cta
                className="inline-block rounded-full px-7 py-3.5 text-sm font-bold tracking-wide"
                style={{ background: demoVenue.theme.ink, color: demoVenue.theme.bg }}
              >
                {dict.heroTryDemo}
              </Link>
            </div>
          </div>
        </section></Reveal>
      )}

      {/* R2-4: journey strip only — four beats, no how-it-works
          card prose competing with the doors and the demo. */}
      <Reveal><section aria-label={dict.homeGuideTitle} className="hairline-rule mx-auto mt-20 max-w-3xl pt-8 sm:mt-24">
        <div
          className="night-progress" style={{ "--night-gold": "var(--chrome-accent-solid)", "--night-track": "var(--chrome-line)" } as CSSProperties}
          aria-hidden="true"
        >
          <i className="on" /><i className="on" /><i className="on" /><i className="on" />
        </div>
        <ol className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[dict.homeJourneyInvite, dict.homeJourneyHall, dict.homeJourneyConfirm, dict.homeJourneyCard].map((label, i) => (
            <li key={label} className="flex items-center gap-2 text-sm font-semibold">
              <span
                aria-hidden="true"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold"
                style={{ borderColor: "var(--chrome-line-strong)", color: "var(--chrome-accent-strong)" }}
              >
                {i + 1}
              </span>
              <span>{label}</span>
            </li>
          ))}
        </ol>
      </section></Reveal>

      {/* R2-4: quiet footer links only. The recovery form left
          the landing for /invite/recover; a lost guest, a host
          and the door team each get one calm door. No public
          events list, no price/lock copy. */}
      <footer className="hairline-rule mx-auto mt-16 max-w-3xl pt-8">
        <nav className="flex flex-wrap gap-x-2 gap-y-1 text-sm">
          <Link href="/invite/recover" className="landing-footer-link">
            <Link2 className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{dict.landingLostLink}</span>
          </Link>
          <Link href="/home" className="landing-footer-link">
            <HomeIcon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{dict.landingHostSignIn}</span>
          </Link>
          <Link href="/door" className="landing-footer-link">
            <ScanLine className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{dict.landingDoorTeam}</span>
          </Link>
          <Link href="/help" className="landing-footer-link">
            <CircleHelp className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{dict.trustFooterHelp}</span>
          </Link>
          <Link href="/privacy" className="landing-footer-link">
            <ShieldCheck className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{dict.trustFooterPrivacy}</span>
          </Link>
        </nav>
      </footer>
    </main>
  );
}
