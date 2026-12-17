import Link from "next/link";
import { DEMO_EVENT_ID, listVisibleEvents } from "@/features/events";
import { listVenues } from "@/features/seating";
import { SansDigits, ThemeToggle } from "@/components/ui";
import { LanguageToggle } from "@/components/LanguageProvider";
import ArchMark from "@/components/design/ArchMark";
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
import { ArrowRight, BadgeCheck, CalendarHeart, Check, CircleHelp, Eye, Layers, LayoutDashboard, Link2, RotateCcw, ScanLine, ShieldCheck, Sparkles, X } from "lucide-react";

export const dynamic = "force-dynamic";

/**
 * Leap landing (Shady 2026-12-17: the exterior did not change).
 * Screens imagined before code — desktop: slim top bar, then a
 * split first screen. Left: what this is in one plain sentence,
 * the whole-occasion arc, the ONE gold next step. Right: the
 * real live sample invitation in its arch frame (proof beside
 * the words, ReachX lesson studied never copied), explained in
 * one line, tryable as guest or organiser. Phone: promise, gold
 * step, sample, then three big plain doors (organising / guest /
 * door team), the four occasion worlds, an honest assistant
 * band (it proposes, the organiser approves — nothing applies
 * itself, nothing is sent for you), organiser home, how
 * starting works, more occasions, season edition last.
 * Waheed: emotion first (the invitation itself), one distinct
 * element (the arch-framed sample), accent ~10% (gold step +
 * arc numerals), choice diet (three doors, then four worlds).
 * Local bilingual copy, one language rendered (dicts at cap).
 */
const COPY = {
  en: {
    eyebrow: "Electronic invitations, halls and the door — one system",
    promise: "Your whole occasion, in one calm place.",
    platform:
      "For companies, organisers and hall owners: send an electronic invitation, run the occasion and the hall, and welcome guests at the door — then read the report after the night.",
    arc: ["Electronic invitation", "Templates you edit", "Hall & 3D view", "QR for your ushers", "Organiser home & report"],
    optional:
      "Each part has its job in one system, and you use only what you need. The QR is yours to give your ushers so they can verify guests — a wedding can be invitation and replies only, with no QR at all.",
    start: "Start your occasion",
    startHint: "Pick your occasion first — we set it up to suit it, and you can change any of it.",
    demoExplained:
      "A sample company dinner — not a real event, and nobody real is invited. Open it as a guest and reply, or as the organiser and watch the replies and the hall. Anything you try resets every day.",
    doorsTitle: "Who are you tonight?",
    doorOrganising: "I am organising an occasion",
    doorOrganisingWhat: "Choose your occasion and start — electronic invitation, templates, hall and door, as much as you need.",
    doorGuest: "I am a guest",
    doorGuestWhat: "Lost your invitation link? Find your way back to it here.",
    doorTeam: "I am on the door team",
    doorTeamWhat: "Welcoming guests tonight? Open the door list or scanner your organiser sent you.",
    doorsEarningTitle: "Two ways in — both fully yours",
    doorInvitations: "Invitations",
    doorInvitationsWhat:
      "A few masterpiece templates for weddings, engagements, birthdays and graduations — your names, your photos, section by section. One link for everyone, or a named invitation for each guest.",
    doorOrganizing: "Organizing",
    doorOrganizingWhat:
      "For organisers, companies and hall owners: occasions, guests, halls and seating, your team, and the report after the night — under your own account.",
    agentEyebrow: "Your assistant, under your hand",
    agentTitle: "It proposes. You approve.",
    agentWhat:
      "Ask the assistant to look at your occasion — who has not replied, how the hall is filling, what to change. It proposes each change plainly, and nothing moves until you approve the exact change. It never sends anything for you.",
    agentExampleLabel: "Example proposal",
    agentExample: "Seat the two guests who asked to sit together at the same table.",
    agentApprove: "Approve",
    agentDecline: "Not now",
    agentCaption: "An example of the shape — your proposals come from your own occasion, and each one waits for your word.",
  },
  ar: {
    eyebrow: "دعوات إلكترونية وقاعات وباب — نظام واحد",
    promise: "مناسبتك كلها، في مكان واحد هادي.",
    platform:
      "للشركات والمنظّمين وأصحاب القاعات: ابعت دعوة إلكترونية، وشغّل المناسبة والقاعة، واستقبل ضيوفك على الباب — وبعد الليلة اقرا التقرير.",
    arc: ["دعوة إلكترونية", "قوالب تعدّلها", "القاعة وعرض ثلاثي الأبعاد", "رمز QR للمنظّمين على الباب", "بيت المنظّم والتقرير"],
    optional:
      "كل جزء له وظيفته في نظام واحد، وانت بتستخدم اللي تحتاجه بس. رمز QR ده بتاعك تديه للمنظّمين اللي على الباب عشان يتأكدوا من الضيوف — والفرح ممكن يكون دعوة وردود بس، من غير QR خالص.",
    start: "ابدأ مناسبتك",
    startHint: "اختار مناسبتك الأول — بنظبطها على مقاسها، وتقدر تغيّر أي حاجة فيها.",
    demoExplained:
      "عشاء شركة تجريبي — مش مناسبة حقيقية، ومفيش حد حقيقي مدعو. افتحه كضيف ورد، أو كمنظّم وشوف الردود والقاعة. أي حاجة تجربها بتتصفّر كل يوم.",
    doorsTitle: "انت مين الليلة دي؟",
    doorOrganising: "أنا بنظّم مناسبة",
    doorOrganisingWhat: "اختار مناسبتك وابدأ — دعوة إلكترونية وقوالب وقاعة وباب، على قد ما تحتاج.",
    doorGuest: "أنا ضيف",
    doorGuestWhat: "مش لاقي رابط دعوتك؟ ارجع له من هنا.",
    doorTeam: "أنا من فريق الباب",
    doorTeamWhat: "بتستقبل الضيوف الليلة؟ افتح قائمة الباب أو الماسح اللي المنظّم بعتهولك.",
    doorsEarningTitle: "طريقين للدخول — والاتنين بتوعك بالكامل",
    doorInvitations: "الدعوات",
    doorInvitationsWhat:
      "قوالب تحف قليلة للأفراح والخطوبة وأعياد الميلاد والتخرج — أسمائكم، صوركم، قسم قسم. رابط واحد للكل، أو دعوة باسم كل ضيف.",
    doorOrganizing: "التنظيم",
    doorOrganizingWhat:
      "للمنظّمين والشركات وأصحاب القاعات: المناسبات والضيوف والقاعات والتسكين وفريقك، والتقرير بعد الليلة — تحت حسابك انت.",
    agentEyebrow: "مساعدك، تحت إيدك",
    agentTitle: "هو بيقترح، وانت اللي بتوافق.",
    agentWhat:
      "اطلب من المساعد يبص على مناسبتك — مين لسه ما ردّش، والقاعة بتمتلئ إزاي، وإيه اللي يتغيّر. بيقترح كل تغيير بوضوح، ومفيش حاجة بتتحرك غير لما توافق على التغيير نفسه. وعمره ما بيبعت حاجة مكانك.",
    agentExampleLabel: "مثال على اقتراح",
    agentExample: "اقعد الضيفين اللي طلبوا يقعدوا جنب بعض على نفس الترابيزة.",
    agentApprove: "موافق",
    agentDecline: "مش دلوقتي",
    agentCaption: "ده مثال على الشكل — اقتراحاتك بتيجي من مناسبتك انت، وكل اقتراح بيستنى كلمتك.",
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
  const copy = COPY[lang];
  // ATLAS W2-04: scoped anonymous list (demo only, enforced in
  // SQL) — the front door never loads other hosts' events.
  const events = await listVisibleEvents(null);
  const venues = new Map((await listVenues()).map((v) => [v.id, v]));
  const demo = events.find((e) => e.id === DEMO_EVENT_ID);
  const demoDate = demo ? new Date(demo.date) : null;
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const dayNumeral = demoDate ? demoDate.toLocaleDateString(locale, { day: "numeric" }) : "";
  const monthYear = demoDate ? demoDate.toLocaleDateString(locale, { month: "long", year: "numeric" }) : "";
  const weekday = demoDate ? demoDate.toLocaleDateString(locale, { weekday: "long" }) : "";
  const timeStr = demoDate ? formatEventTime(demoDate, lang) : "";
  const demoVenue = (demo?.venueId ? venues.get(demo.venueId) : undefined) ?? venues.get("grand-hall");


  return (
    <main className="ds-hero core-motion shape-shell pb-24 pt-5">
      {/* Slim top bar: where am I, language/theme, and the quiet
          returning-organiser door. No gold before a stranger
          knows what this is — the gold step is in the hero. */}
      <header className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-bold">
          <ArchMark className="h-7 w-7 shrink-0" />
          <span>{dict.brand}</span>
        </p>
        <div className="flex items-center gap-1 sm:gap-2">
          <Link href="/home" data-returning-organizer className="landing-footer-link">
            <span><span className="hidden sm:inline">{dict.organizerBandEyebrow} · </span>{dict.navOrganizerHome}</span>
          </Link>
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {/* Split hero: words + one gold next step | real proof. */}
      <section data-landing-hero className="shape-hero grid items-center lg:grid-cols-[1.05fr_0.95fr]">
        <div className="text-center lg:text-start">
          <p className="eyebrow eyebrow-gold">{copy.eyebrow}</p>
          <h1 className="display-promise mx-auto mt-4 max-w-xl lg:mx-0">{copy.promise}</h1>
          <section data-platform-arc>
            <p className="lede mx-auto mt-5 max-w-xl lg:mx-0">{copy.platform}</p>
            <ol className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm font-semibold lg:justify-start">
              {copy.arc.map((beat, i) => (
                <li key={beat} className="flex items-center gap-2">
                  <span aria-hidden="true" className="eyebrow-gold font-bold" dir="ltr">{String(i + 1).padStart(2, "0")}</span>
                  <span>{beat}</span>
                </li>
              ))}
            </ol>
            <p data-arc-optional className="chrome-ink-2 mx-auto mt-4 max-w-xl text-sm leading-relaxed lg:mx-0">
              {copy.optional}
            </p>
          </section>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <Link
              href="/templates"
              data-landing-primary
              className="btn-gold inline-flex min-h-[52px] items-center gap-2 rounded-full px-8 py-3.5 text-base font-bold"
            >
              <span>{copy.start}</span>
              <ArrowRight className="door-arrow h-5 w-5 shrink-0" strokeWidth={2} aria-hidden="true" />
            </Link>
            {demo && (
              <Link href={`/invite/general/${demo.id}`} data-demo-guest-cta className="landing-secondary-cta">
                <Eye className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>{dict.heroTryDemo}</span>
              </Link>
            )}
          </div>
          <p className="chrome-ink-2 mx-auto mt-3 max-w-md text-sm leading-relaxed lg:mx-0">{copy.startHint}</p>
        </div>

        {/* The distinct element: the real live sample, framed
            like artwork in our arch + foil, explained above its
            links, mascot keeping the seat warm beside it. */}
        <div data-hero-proof className="relative mx-auto w-full max-w-md lg:max-w-none">
          {demo && demoDate && demoVenue ? (
            <section aria-label={dict.landingLiveDemo} data-live-demo-artefact>
              <div className="text-center">
                <p className="eyebrow eyebrow-gold">{dict.landingLiveDemo}</p>
                <p data-demo-explained className="chrome-ink-2 mx-auto mt-2 max-w-md text-sm leading-relaxed">{copy.demoExplained}</p>
              </div>
              <div data-proof-frame className="proof-frame relative mt-5">
                <div
                  className="invitation-paper overflow-hidden rounded-b-[14px] rounded-t-[999px] border px-5 pb-12 pt-16 text-center sm:px-10"
                  style={{ background: demoVenue.theme.bg, color: demoVenue.theme.ink, borderColor: demoVenue.theme.goldDeep }}
                >
                  <p className="eyebrow" style={{ color: demoVenue.theme.burgundy }}>{dict.cordiallyInvited}</p>
                  <p className="font-script mt-4 break-words text-4xl leading-tight sm:text-5xl [overflow-wrap:anywhere]">
                    <SansDigits text={demoEventName(demo.id, demo.name, lang)} />
                  </p>
                  <div className="divider-diamond mx-auto mt-6 max-w-xs">
                    <span className="text-xs" style={{ color: demoVenue.theme.goldDeep }}>◆</span>
                  </div>
                  <div className="mt-6 flex items-center justify-center gap-4">
                    <span className="text-5xl font-bold leading-none" style={{ color: demoVenue.theme.burgundy }}>{dayNumeral}</span>
                    <span className="text-start text-[11px] font-semibold uppercase leading-relaxed tracking-wide" style={{ color: demoVenue.theme.muted }}>
                      <span className="block"><bdi>{monthYear}</bdi></span>
                      <span className="block"><bdi>{weekday}</bdi> — <span dir="ltr">{timeStr}</span></span>
                      <span className="block"><bdi>{venueName(demoVenue, lang)}</bdi></span>
                    </span>
                  </div>
                </div>
                <figure className="pointer-events-none absolute -bottom-7 end-2 z-10 flex items-end gap-2">
                  <figcaption className="mb-3 hidden max-w-[11rem] rounded-2xl rounded-ee-sm bg-black/55 px-3 py-2 text-xs font-semibold leading-snug text-ivory backdrop-blur-sm sm:block">
                    {dict.mascotWelcome}
                  </figcaption>
                  <SeatMascot state="welcome" size={64} label={dict.mascotLabel} />
                </figure>
              </div>
              <p className="chrome-ink-2 mx-auto mt-5 max-w-md text-center text-sm leading-relaxed">{dict.heroDemoWhat}</p>
              <div className="mt-3 text-center">
                <Link href={`/events/${demo.id}`} data-demo-organizer-cta className="landing-secondary-cta">
                  <LayoutDashboard className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <span>{dict.demoTryOrganizer}</span>
                </Link>
              </div>
              {/* Trust, honestly: three verifiable facts about this
                  sample — no invented clients, praise or scarcity. */}
              <ul data-proof-trust className="proof-trust">
                <li><ShieldCheck aria-hidden="true" strokeWidth={1.8} /><span>{dict.landingProofNoAccount}</span></li>
                <li><BadgeCheck aria-hidden="true" strokeWidth={1.8} /><span>{dict.landingProofSampleLabelled}</span></li>
                <li><RotateCcw aria-hidden="true" strokeWidth={1.8} /><span>{dict.landingProofResets}</span></li>
              </ul>
            </section>
          ) : (
            <div className="ds-hero-panel ds-grain core-hero-in" data-hero-strip style={{ height: "22rem" }} aria-hidden="true">
              <PersonaPhoto persona="hero" priority sizes="(max-width: 1024px) 100vw, 560px" />
            </div>
          )}
        </div>
      </section>

      {/* The two earning doors (Shady 2026-12-17 evening): the
          invitations niche and full organizing, side by side,
          neither a footnote to the other. Quiet cards — the
          hero keeps the one gold step. */}
      <section data-earning-doors aria-label={copy.doorsEarningTitle} className="shape-doors">
        <h2 className="section-title text-center">{copy.doorsEarningTitle}</h2>
        <div className="mt-7 grid gap-4 sm:grid-cols-2 sm:gap-5">
          <Link href="/templates" data-earning-door="invitations" className="chrome-card group block p-6 text-start sm:p-8">
            <CalendarHeart className="h-8 w-8" strokeWidth={1.6} aria-hidden="true" />
            <span className="mt-4 block text-xl font-bold leading-snug">{copy.doorInvitations}</span>
            <span className="chrome-ink-2 mt-2 block text-sm leading-relaxed">{copy.doorInvitationsWhat}</span>
            <ArrowRight className="door-arrow mt-4 h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </Link>
          <Link href="/home" data-earning-door="organizing" className="chrome-card group block p-6 text-start sm:p-8">
            <LayoutDashboard className="h-8 w-8" strokeWidth={1.6} aria-hidden="true" />
            <span className="mt-4 block text-xl font-bold leading-snug">{copy.doorOrganizing}</span>
            <span className="chrome-ink-2 mt-2 block text-sm leading-relaxed">{copy.doorOrganizingWhat}</span>
            <ArrowRight className="door-arrow mt-4 h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Three plain doors, big enough to tap without thinking. */}
      <section data-who-row aria-label={copy.doorsTitle} className="shape-doors">
        <h2 className="section-title text-center">{copy.doorsTitle}</h2>
        <div className="shape-doors-grid mt-7 grid gap-4 sm:grid-cols-3 sm:gap-5">
          <Link href="#plan" data-door-organising className="chrome-card group block p-6 text-start">
            <CalendarHeart className="h-8 w-8" strokeWidth={1.6} aria-hidden="true" />
            <span className="mt-4 block text-lg font-bold leading-snug">{copy.doorOrganising}</span>
            <span className="chrome-ink-2 mt-2 block text-sm leading-relaxed">{copy.doorOrganisingWhat}</span>
            <ArrowRight className="door-arrow mt-4 h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </Link>
          <Link href="/invite/recover" data-door-guest className="chrome-card group block p-6 text-start">
            <Link2 className="h-8 w-8" strokeWidth={1.6} aria-hidden="true" />
            <span className="mt-4 block text-lg font-bold leading-snug">{copy.doorGuest}</span>
            <span className="chrome-ink-2 mt-2 block text-sm leading-relaxed">{copy.doorGuestWhat}</span>
            <ArrowRight className="door-arrow mt-4 h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </Link>
          <Link href="/door" data-door-team className="chrome-card group block p-6 text-start">
            <ScanLine className="h-8 w-8" strokeWidth={1.6} aria-hidden="true" />
            <span className="mt-4 block text-lg font-bold leading-snug">{copy.doorTeam}</span>
            <span className="chrome-ink-2 mt-2 block text-sm leading-relaxed">{copy.doorTeamWhat}</span>
            <ArrowRight className="door-arrow mt-4 h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* The four occasion worlds, each its own door. */}
      <div id="plan" className="scroll-mt-6">
        <PersonaCards dict={dict} lang={lang} />
      </div>

      {/* Assistant, honestly: proposals with organiser approval.
          No fake external assistant, no automatic sending. */}
      <Reveal>
        <section data-agent-band aria-label={copy.agentTitle} className="chrome-card shape-agent mx-auto max-w-4xl">
          <div className="shape-agent-grid grid items-center gap-8 sm:grid-cols-[1.1fr_0.9fr]">
            <div className="text-center sm:text-start">
              <p className="eyebrow eyebrow-gold inline-flex items-center gap-2">
                <Sparkles className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                <span>{copy.agentEyebrow}</span>
              </p>
              <h2 className="section-title mt-3">{copy.agentTitle}</h2>
              <p className="lede mx-auto mt-3 sm:mx-0">{copy.agentWhat}</p>
            </div>
            <figure className="mx-auto w-full max-w-sm">
              <div className="rounded-3xl border p-5" style={{ borderColor: "var(--chrome-line-strong)", background: "var(--chrome-bg)" }}>
                <p className="eyebrow eyebrow-gold">{copy.agentExampleLabel}</p>
                <p className="mt-3 font-semibold leading-relaxed">{copy.agentExample}</p>
                <p className="mt-5 flex flex-wrap gap-2 text-sm font-bold" aria-hidden="true">
                  <span className="inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4" style={{ borderColor: "var(--chrome-line-strong)" }}>
                    <Check className="h-4 w-4" strokeWidth={2} />{copy.agentApprove}
                  </span>
                  <span className="chrome-ink-2 inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4" style={{ borderColor: "var(--chrome-line)" }}>
                    <X className="h-4 w-4" strokeWidth={2} />{copy.agentDecline}
                  </span>
                </p>
              </div>
              <figcaption className="chrome-ink-2 mt-3 text-center text-sm leading-relaxed">{copy.agentCaption}</figcaption>
            </figure>
          </div>
        </section>
      </Reveal>

      {/* Returning organisers: quiet now that the hero carries
          the one gold step. */}
      <Reveal><OrganizerBand dict={dict} /></Reveal>

      <Reveal><SelfServeJourney dict={dict} showOrganizer={false} showLifetime={false} /></Reveal>

      <OccasionsDoor dict={dict} />

      <Reveal><ChristmasEdition dict={dict} /></Reveal>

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
          <Link href="/solutions" className="landing-footer-link">
            <Layers className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{SOLUTIONS_CHROME[lang].solutions}</span>
          </Link>
        </nav>
      </footer>
    </main>
  );
}
