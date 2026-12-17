import Link from "next/link";
import { DEMO_EVENT_ID, listVisibleEvents } from "@/features/events";
import { listVenues } from "@/features/seating";
import { SansDigits } from "@/components/ui";
import HostHeader from "@/components/HostHeader";
import { cookies } from "next/headers";
import { demoEventName, formatEventTime, getDict, LANG_COOKIE, parseLang, venueName } from "@/lib/i18n";
import PersonaCards from "@/components/PersonaCards";
import { alternatesFor } from "@/lib/shared/seo";
import { SOLUTIONS_CHROME } from "@/lib/shared/solutions";
import OccasionsDoor from "@/components/OccasionsDoor";
import SelfServeJourney from "@/components/SelfServeJourney";
import { OrganizerBand } from "@/components/OrganizerFrontDoor";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import Reveal from "@/components/design/Reveal";
import ChristmasEdition from "@/components/design/ChristmasEdition";
import { SeatMascot } from "@/components/mascot";
import { BadgeCheck, CircleHelp, Eye, Home as HomeIcon, Layers, LayoutDashboard, Link2, RotateCcw, ScanLine, ShieldCheck } from "lucide-react";

export const dynamic = "force-dynamic";

/**
 * Judged landing copy (Shady 2026-12-17: judge it ourselves —
 * first page strange, demo/use unclear, show we are everything).
 * Local-copy pattern (platform-map precedent; i18n dicts at cap):
 * one category line + the whole-occasion arc, so a stranger gets
 * WHAT this platform is in seconds without a feature wall.
 * Waheed: emotion (masthead/arch) first, one distinct element
 * (the arc), choice diet (five beats, each optional).
 */
const JUDGE_COPY = {
  en: {
    platform:
      "One place for the whole occasion — from the first invitation to the welcome at the door and the report after the night.",
    arc: ["Invitation & editor", "Guest replies", "Hall & seating", "Door welcome", "Organiser home & report"],
    optional: "Use the parts you need. Nothing is forced — a wedding can be invitation and replies only.",
    demoExplained:
      "This is a sample company dinner — not a real event, and nobody real is invited. Try it two ways: as a guest, open the invitation and reply; as the organiser, see the replies and the hall fill. Anything you try resets every day.",
  },
  ar: {
    platform:
      "مكان واحد للمناسبة كلها — من أول دعوة لاستقبال الضيوف على الباب والتقرير بعد الليلة.",
    arc: ["الدعوة والمحرر", "ردود الضيوف", "القاعة والمقاعد", "الاستقبال على الباب", "بيت المنظّم والتقرير"],
    optional: "استخدم اللي تحتاجه بس. مفيش حاجة مفروضة — الفرح ممكن يكون دعوة وردود بس.",
    demoExplained:
      "ده عشاء شركة تجريبي — مش مناسبة حقيقية، ومفيش حد حقيقي مدعو. جرّبه بطريقتين: كضيف، افتح الدعوة ورد؛ وكمنظّم، شوف الردود والقاعة وهي بتمتلئ. أي حاجة تجربها بتتصفّر كل يوم.",
  },
} as const;

// Agentic-c: the landing is the canonical home — self canonical
// in the served language plus reciprocal EN/AR hreflang. Title/
// description/OG stay inherited from the root layout.
export async function generateMetadata() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  return { alternates: alternatesFor("/", lang) };
}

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
      {/* Slice B dedupe hierarchy: masthead first (where am I,
          emotion), then the nav carrying ONLY the one gold CTA
          (organizer home). The core four are told once, as the
          persona doors below the arch — not repeated in the nav. */}
      {/* Comprehension (Shady 2026-12-17): WHAT first (masthead
          tagline + plain subline), then WHO (persona doors).
          No gold "My events" before a stranger knows what this
          is — returning organizers get one quiet labelled link
          here, and the band below carries the one gold primary. */}
      <HostHeader display eyebrow={dict.brand} title={dict.tagline} subline={dict.taglineSub} />
      {/* Judged: the tagline alone sells invitation+seat. The arc
          names the whole platform (editor/replies/hall/door/home)
          in one calm line — everything, without a clutter wall. */}
      <section data-platform-arc className="mx-auto mt-5 max-w-3xl text-center">
        <p className="lede mx-auto max-w-2xl">{JUDGE_COPY[lang].platform}</p>
        <ol className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-2 text-sm font-semibold">
          {JUDGE_COPY[lang].arc.map((beat, i) => (
            <li key={beat} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden="true" className="chrome-ink-2">→</span>}
              {/* UX-A: plain journey text — card pills read as
                  tappable navigation and went nowhere. */}
              <span className="px-1 py-1.5">{beat}</span>
            </li>
          ))}
        </ol>
        <p data-arc-optional className="chrome-ink-2 mx-auto mt-3 max-w-xl text-sm leading-relaxed">
          {JUDGE_COPY[lang].optional}
        </p>
      </section>
      {/* Judged: three plain doors reconciled at the top — the
          persona choice below is the organising door; a guest or
          door-team visitor no longer digs to the footer. Quiet
          wayfinding only; the one gold stays in the band below. */}
      <nav data-who-row aria-label={dict.menuMore} className="mt-5 flex flex-wrap justify-center gap-x-2 gap-y-1 text-sm">
        <Link href="/home" data-returning-organizer className="landing-footer-link">
          <HomeIcon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>{dict.organizerBandEyebrow} · {dict.navOrganizerHome}</span>
        </Link>
        <Link href="/invite/recover" className="landing-footer-link">
          <Link2 className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>{dict.landingLostLink}</span>
        </Link>
        <Link href="/door" className="landing-footer-link">
          <ScanLine className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>{dict.landingDoorTeam}</span>
        </Link>
      </nav>
      {/* Slim emotion strip, not a 26rem wall: the arch + teddy
          welcome, then the choice is already in reach. */}
      <div className="relative mt-6">
        <div className="ds-hero-panel ds-grain core-hero-in" data-hero-strip style={{ height: "9.5rem" }} aria-hidden="true"><PersonaPhoto persona="hero" priority sizes="(max-width: 1024px) 100vw, 1024px" /></div>
        <figure className="pointer-events-none absolute bottom-1 end-3 z-10 flex items-end gap-2 sm:end-6">
          <figcaption className="mb-3 hidden max-w-[11rem] rounded-2xl rounded-ee-sm bg-black/55 px-3 py-2 text-xs font-semibold leading-snug text-ivory backdrop-blur-sm sm:block">
            {dict.mascotWelcome}
          </figcaption>
          <SeatMascot state="welcome" size={64} label={dict.mascotLabel} />
        </figure>
      </div>

      {/* Persona doors, told once: each door its own world.
          The nav no longer repeats the core four above them and
          the quiet occasions below never re-sell a core door. */}
      <PersonaCards dict={dict} lang={lang} />

      {/* Slice B dedupe: ONE live-sample proof, AFTER the doors.
          The demo is a company dinner; a wedding stranger used to
          meet it before choosing their own world (pages audit:
          company demo before doors). Now emotion (arch) -> doors
          once -> this one proof. Both secondaries stay quiet and
          honest: guest opens the guest invitation, organizer
          opens the organizer view; the band below carries the one gold primary.
          SelfServeJourney below is the sole how-it-works. */}
      {demo && demoDate && demoVenue && (
        <section aria-label={dict.landingLiveDemo} data-live-demo-artefact className="mx-auto mt-12 max-w-2xl sm:mt-16">
          <div className="text-center">
            <p className="eyebrow eyebrow-gold">{dict.landingLiveDemo}</p>
            <p className="chrome-ink-2 mt-2 text-sm leading-relaxed">{dict.landingLiveDemoWhat}</p>
            <p data-demo-explained className="chrome-ink-2 mx-auto mt-2 max-w-xl text-sm leading-relaxed">{JUDGE_COPY[lang].demoExplained}</p>
          </div>
          {/* Studied marketing lesson, our identity: real work framed like
              artwork sells in seconds — here the frame is our
              arch + foil, and the artefact inside is the real
              live sample, never a staged screenshot. */}
          <div data-proof-frame className="proof-frame mt-6">
          <div
            className="invitation-paper border px-5 py-10 text-center sm:px-12 sm:py-12"
            style={{
              background: demoVenue.theme.bg,
              color: demoVenue.theme.ink,
              borderColor: demoVenue.theme.goldDeep,
            }}
          >
            <p className="eyebrow" style={{ color: demoVenue.theme.burgundy }}>
              {dict.cordiallyInvited}
            </p>
            <p className="font-script mt-5 break-words text-4xl leading-tight sm:text-5xl [overflow-wrap:anywhere]">
              <SansDigits text={demoEventName(demo.id, demo.name, lang)} />
            </p>
            <div className="divider-diamond mx-auto mt-7 max-w-xs">
              <span className="text-xs" style={{ color: demoVenue.theme.goldDeep }}>◆</span>
            </div>
            <div className="mt-7 flex items-center justify-center gap-4">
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
          </div>
          </div>
          <p className="chrome-ink-2 mx-auto mt-5 max-w-md text-center text-sm leading-relaxed">{dict.heroDemoWhat}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link href={`/invite/general/${demo.id}`} data-demo-guest-cta className="landing-secondary-cta">
              <Eye className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>{dict.heroTryDemo}</span>
            </Link>
            <Link href={`/events/${demo.id}`} data-demo-organizer-cta className="landing-secondary-cta">
              <LayoutDashboard className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>{dict.demoTryOrganizer}</span>
            </Link>
          </div>
          {/* Trust, honestly: three verifiable facts about this
              sample — no invented clients, praise, counts
              or scarcity. Proof we can show beats proof we claim. */}
          <ul data-proof-trust className="proof-trust">
            <li><ShieldCheck aria-hidden="true" strokeWidth={1.8} /><span>{dict.landingProofNoAccount}</span></li>
            <li><BadgeCheck aria-hidden="true" strokeWidth={1.8} /><span>{dict.landingProofSampleLabelled}</span></li>
            <li><RotateCcw aria-hidden="true" strokeWidth={1.8} /><span>{dict.landingProofResets}</span></li>
          </ul>
        </section>
      )}


      {/* Slice I (Shady 2026-12-15): the organizer world front
          and centre under the core doors — clients, calendar,
          halls, team, repeat nights, one tap into the account
          home. Then how starting works, then the quiet
          occasions collapsed: henna and friends stay available,
          they no longer compete with the core four. */}
      <Reveal><OrganizerBand dict={dict} /></Reveal>

      {/* Slice B: self-serve clarity — start free as a draft,
          choose, edit yourself, open when ready, edit anytime
          on the same link; link lifetime. Check6-C: organizer
          value told once by OrganizerBand above (halls/repeat/
          team tiles), so the journey drops its repeat here;
          /home keeps it (no band there). No price/lock copy. */}
      <Reveal><SelfServeJourney dict={dict} showOrganizer={false} showLifetime={false} /></Reveal>

      {/* Check7-C: Christmas is an edition of the one identity,
          not an interruption — it now closes the core story
          (proof -> doors -> organizer -> how to start) instead of
          splitting organizer value from how starting works. The
          season invites after the stranger already understands. */}
      <OccasionsDoor dict={dict} />

      {/* Judged: the season edition closes the page; it no longer
          sits between how-it-works and the occasions a stranger
          is still choosing between. */}
      <Reveal><ChristmasEdition dict={dict} /></Reveal>

      {/* R2-4: quiet footer links only. The recovery form left
          the landing for /invite/recover; a lost guest, a host
          and the door team each get one calm door. No public
          events list, no price/lock copy. */}
      <footer className="hairline-rule mx-auto mt-12 max-w-3xl pt-8">
        <nav aria-label={dict.menuMore} className="flex flex-wrap gap-x-2 gap-y-1 text-sm">
          <Link href="/help" className="landing-footer-link">
            <CircleHelp className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{dict.trustFooterHelp}</span>
          </Link>
          <Link href="/privacy" className="landing-footer-link">
            <ShieldCheck className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{dict.trustFooterPrivacy}</span>
          </Link>
          {/* Agentic3-c: quiet footer door to the solution
              worlds — discoverable for people and crawlers,
              never a second gold CTA on the landing. */}
          <Link href="/solutions" className="landing-footer-link">
            <Layers className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{SOLUTIONS_CHROME[lang].solutions}</span>
          </Link>
        </nav>
      </footer>
    </main>
  );
}
