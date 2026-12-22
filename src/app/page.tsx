import Link from "next/link";
import { unstable_cache } from "next/cache";
import { DEMO_EVENT_ID, listVisibleEvents } from "@/features/events";
import { listVenues } from "@/features/seating";
import { SansDigits, ThemeToggle } from "@/components/ui";
import { LanguageToggle } from "@/components/LanguageProvider";
import ArchMark from "@/components/design/ArchMark";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { alternatesFor } from "@/lib/shared/seo";
import { localizedHref } from "@/lib/shared/public-lang";
import { HALL_IDENTITIES } from "@/lib/shared/hall-identity";
import { SeatMascot } from "@/components/mascot";
import { Armchair, ArrowRight, CalendarHeart, CircleHelp, Eye, LayoutDashboard, Link2, ScanLine, ShieldCheck, Users, UtensilsCrossed } from "lucide-react";

// Transform5: no force-dynamic. The landing stays dynamic via
// the language cookie + per-request CSP nonce (root layout),
// honestly — static/ISR would need the layout split + hash-CSP
// decision in docs/adr-public-pages-static-csp.md, and faking it
// with force-static would serve English to Arabic visitors. What
// this slice does remove is the per-stranger database cost: the
// demo card below is a cached minimal projection.

/** Only what the demo artefact renders — nothing else is cached. */
type DemoCard = {
  id: string;
  name: string;
  date: string;
  venue: {
    id: string;
    name: string;
    theme: {
      bg: string;
      ink: string;
      goldDeep: string;
      burgundy: string;
      muted: string;
    };
  } | null;
} | null;

/**
 * Demo-card data, cached 300 s (Transform5). The demo resets
 * daily, so five minutes of bounded staleness can only ever show
 * yesterday's sample date briefly after a reset — never a real
 * organizer's data: listVisibleEvents(null) is demo-only in SQL
 * (ATLAS W2-04), and the projection keeps guest counts, venue
 * layouts and photos out of the cache entirely. Tag allows a
 * future demo-reset hook to revalidateTag("landing-demo").
 */
const loadDemoCard = unstable_cache(
  async (): Promise<DemoCard> => {
    const [events, venues] = await Promise.all([
      listVisibleEvents(null),
      listVenues(),
    ]);
    const demo = events.find((e) => e.id === DEMO_EVENT_ID);
    if (!demo) return null;
    const venue =
      venues.find((v) => v.id === demo.venueId) ??
      venues.find((v) => v.id === "grand-hall");
    return {
      id: demo.id,
      name: demo.name,
      date: demo.date,
      venue: venue
        ? {
            id: venue.id,
            name: venue.name,
            theme: {
              bg: venue.theme.bg,
              ink: venue.theme.ink,
              goldDeep: venue.theme.goldDeep,
              burgundy: venue.theme.burgundy,
              muted: venue.theme.muted,
            },
          }
        : null,
    };
  },
  ["landing-demo"],
  { revalidate: 300, tags: ["landing-demo"] },
);

/**
 * Rethink slice 2 — landing clarity (Shady approved 2026-12-20).
 * Five seconds: the headline IS the offer — a beautiful invitation
 * guests open from one link, and when needed the guests, hall,
 * seats and door for the whole night, from one account. Top bar =
 * identity + sign-in + theme + language only. Guest (lost link)
 * and door staff (tonight, on the organizer's credential) are
 * explained quiet footer utilities, never public entrances. Two
 * doors named by person — I'm celebrating / I'm organizing for
 * others — each in its own palette (wedding ivory vs organizer
 * chrome), one gold step in the hero. "Solutions" label deleted;
 * worlds linked by name. Public AR = warm plain Egyptian; formal
 * register lives only inside the invitation artefact. Waheed:
 * emotion first (the artefact), one distinct element, one next
 * step, choice diet (top bar 4 items), gold ~10% only.
 */
const COPY = {
  en: {
    eyebrow: "Weddings and engagements in Egypt",
    promise: "A beautiful invitation your guests open from one link.",
    subline:
      "Build it with your names and share the link yourself. And when you need them: the guests, the hall, the seats and the door — only what your night needs.",
    makeYours: "Start yours — see it with your names",
    sampleCaption: "A sample — not a real event; nothing you try is recorded.",
    sealInitials: "L · O",
    organizerJourney: [
      ["Guests & replies", "Every reply beside a name"],
      ["Hall & seats", "Your hall, seat by seat"],
      ["Meals", "Counts the kitchen can trust"],
      ["Door & team", "QR entry code or name list — your team on it"],
    ],
    venueLine: "For halls: your space as a stylised twin",
    pricing: "Pricing",
    pricingTeaser: "Build and look around free",
    artefactLine: "Tap the seal — reply in seconds.",
    howTitle: "How it works",
    howBeats: ["Build it with your names", "Share one link yourself — nothing is ever sent for you", "Watch the replies arrive"],
    entrancesTitle: "Which one sounds like you?",
    invitations: "I'm celebrating",
    invitationsWhat:
      "Weddings, engagements, birthdays and graduations — your names and photos, one link for everyone. Confirmation only is a complete way to do it.",
    invitationsStep: "See the invitations",
    organizing: "I'm organizing for others",
    organizingWhat:
      "Companies, conferences and halls — one occasion, managed end to end under your account, each part only if you switch it on.",
    organizingStep: "Start organizing",
    guestUtility: "Got an invitation link and lost it?",
    doorUtility: "Working the door tonight? Open the door link your organizer sent you",
  },
  ar: {
    eyebrow: "أفراح وخطوبة في مصر",
    promise: "دعوة جميلة ضيوفك يفتحوها من لينك واحد.",
    subline:
      "ابنِها بأسمائكم وشارك اللينك بنفسك. ولو احتجت: الضيوف والقاعة والمقاعد والباب — اللي ليلتك محتاجاه بس.",
    makeYours: "ابدأ دعوتك — شوفها بأسمائكم",
    sampleCaption: "نموذج تجريبي — مش مناسبة حقيقية، ومفيش حاجة بتتسجّل.",
    sealInitials: "ل · ع",
    organizerJourney: [
      ["الضيوف والردود", "كل رد جنب اسم صاحبه"],
      ["القاعة والمقاعد", "قاعتك، مقعد مقعد"],
      ["الوجبات", "أعداد المطبخ يثق فيها"],
      ["الباب والفريق", "رمز دخول أو قائمة أسماء — وفريقك عليه"],
    ],
    venueLine: "للقاعات: مكانك كنموذج مصغّر مرسوم",
    pricing: "الأسعار",
    pricingTeaser: "ابنِ واتفرّج مجانًا",
    artefactLine: "دوس على الختم — ورد في ثوانٍ.",
    howTitle: "ماشية إزاي",
    howBeats: ["ابنِها بأسمائكم", "شارك لينك واحد بنفسك — ومفيش حاجة بتتبعت مكانك أبدًا", "شوف الردود وهي بتوصل"],
    entrancesTitle: "إنت مين فيهم؟",
    invitations: "أنا بحتفل",
    invitationsWhat:
      "أفراح وخطوبة وأعياد ميلاد وتخرج — أسمائكم وصوركم، ولينك واحد للكل. والتأكيد بس طريقة كاملة تمامًا.",
    invitationsStep: "شوف الدعوات",
    organizing: "أنا بنظّم لغيري",
    organizingWhat:
      "شركات ومؤتمرات وقاعات — مناسبة واحدة تتدبّر من أولها لآخرها تحت حسابك، وكل جزء بس لو شغّلته.",
    organizingStep: "ابدأ التنظيم",
    guestUtility: "وصلك لينك دعوة وضاع منك؟",
    doorUtility: "شغال على الباب الليلة؟ افتح لينك الباب اللي المنظّم بعتهولك",
  },
} as const;

// Worlds linked by name in the footer — the "Solutions" label
// died in slice 2; the pages stay as each world's depth.
const WORLDS = {
  en: [
    { href: "/solutions/weddings", label: "Weddings" },
    { href: "/solutions/companies", label: "Companies" },
    { href: "/solutions/conferences", label: "Conferences" },
    { href: "/solutions/venues", label: "Halls" },
  ],
  ar: [
    { href: "/solutions/weddings", label: "الأفراح" },
    { href: "/solutions/companies", label: "الشركات" },
    { href: "/solutions/conferences", label: "المؤتمرات" },
    { href: "/solutions/venues", label: "القاعات" },
  ],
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
  // ATLAS W2-04 scope lives inside loadDemoCard (demo only,
  // enforced in SQL) — the front door never loads other hosts'
  // events, and now pays no DB query per stranger either.
  const demo = await loadDemoCard();
  const demoVenue = demo?.venue ?? undefined;
  // The wedding sample leads whether or not the demo row loads:
  // it is a static sample, never hostage to the Meridian demo.
  const proofTheme = demoVenue?.theme ?? HALL_IDENTITIES[0].themeLight;

  return (
    <main className="ds-hero core-motion shape-shell pb-24 pt-5">
      {/* Top bar: identity + sign-in + theme + language only.
          Guest/door are footer utilities, not entrances. */}
      <header className="flex items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 font-bold">
          <ArchMark className="h-7 w-7 shrink-0" />
          <span className="truncate">{dict.brand}</span>
        </p>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Link
            href={localizedHref("/home", lang)}
            data-landing-signin
            className="inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-bold"
            style={{ borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}
          >
            {dict.landingHostSignIn}
          </Link>
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {/* One promise + one gold step | the working artefact. */}
      <section data-landing-hero className="shape-hero grid items-center lg:grid-cols-[1.05fr_0.95fr]">
        <div className="text-center lg:text-start">
          <p data-landing-eyebrow className="eyebrow">{copy.eyebrow}</p>
          <h1 className="display-promise mx-auto mt-3 max-w-xl lg:mx-0">{copy.promise}</h1>
          <p className="lede mx-auto mt-5 max-w-xl lg:mx-0">{copy.subline}</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <Link
              href={localizedHref("/studio", lang)}
              data-landing-primary
              className="btn-gold inline-flex min-h-[52px] items-center gap-2 rounded-full px-8 py-3.5 text-base font-bold"
            >
              <span>{copy.makeYours}</span>
              <ArrowRight className="door-arrow h-5 w-5 shrink-0" strokeWidth={2} aria-hidden="true" />
            </Link>
            <Link href="/templates/sample/wedding" data-demo-guest-cta className="landing-secondary-cta">
              <Eye className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>{dict.heroTryDemo}</span>
            </Link>
          </div>
        </div>

        {/* The one distinct element: the real live sample,
            framed in our arch, explained above its links,
            mascot keeping the seat warm beside it. */}
        <div data-hero-proof className="relative mx-auto w-full max-w-md lg:max-w-none">
          <section aria-label={dict.landingLiveDemo} data-live-demo-artefact>
              <div className="relative">
              {/* WCAG 2.5.3 (axe gate 2026-12-22): no aria-label
                  hiding the card's visible text from its name —
                  the intent rides as an sr-only prefix, the
                  visible invitation text stays in the name. */}
              <Link href="/templates/sample/wedding" data-proof-frame className="proof-frame core-hero-in relative block">
                <span className="sr-only">{dict.heroTryDemo}: </span>
                <div
                  className="invitation-paper relative overflow-hidden rounded-b-[14px] rounded-t-[999px] border px-5 pb-10 pt-12 text-center sm:px-10"
                  style={{ background: proofTheme.bg, color: proofTheme.ink, borderColor: proofTheme.goldDeep }}
                >
                  {/* Badge in flow, clear of the arch curve — an
                      absolute badge clipped at the arch edge. */}
                  <span data-sample-badge className="mx-auto block w-fit rounded-full border px-2.5 py-1 text-[11px] font-bold" style={{ borderColor: proofTheme.goldDeep, color: proofTheme.burgundy }}>
                    {dict.landingLiveDemo}
                  </span>
                  <p className="eyebrow mt-4" style={{ color: proofTheme.burgundy }}>{dict.cordiallyInvited}</p>
                  <p className="font-script mt-4 break-words text-4xl leading-tight sm:text-5xl [overflow-wrap:anywhere]">
                    <SansDigits text={dict.sampleNameWedding} />
                  </p>
                  {/* The seal: couple's initials, the one distinct
                      element — tapping anywhere opens the sample
                      exactly as a guest taps it. */}
                  <span data-hero-seal aria-hidden="true" className="mx-auto mt-6 flex h-16 w-16 items-center justify-center rounded-full border text-base font-bold shadow-sm" style={{ borderColor: proofTheme.goldDeep, color: proofTheme.burgundy, background: proofTheme.bg }}>
                    {copy.sealInitials}
                  </span>
                  <p className="mt-4 text-sm font-semibold" style={{ color: proofTheme.burgundy }}>{copy.artefactLine}</p>
                </div>
              </Link>
              <p data-sample-caption data-demo-explained className="chrome-ink-2 mx-auto mt-3 max-w-md text-center text-xs leading-relaxed">{copy.sampleCaption}</p>
                <figure className="pointer-events-none absolute -bottom-7 end-2 z-10 flex items-end gap-2">
                  <figcaption className="mb-3 hidden max-w-[11rem] rounded-2xl rounded-ee-sm bg-black/55 px-3 py-2 text-xs font-semibold leading-snug text-ivory backdrop-blur-sm sm:block">
                    {dict.mascotWelcome}
                  </figcaption>
                  <SeatMascot state="welcome" size={64} label={dict.mascotLabel} />
                </figure>
              </div>
          </section>
        </div>
      </section>

      {/* The two entrances — the whole public shape. Quiet
          cards; the hero keeps the one gold step. */}
      <section data-entrances aria-label={copy.entrancesTitle} className="shape-doors">
        <h2 className="section-title text-center">{copy.entrancesTitle}</h2>
        <div className="mt-7 grid gap-4 sm:grid-cols-2 sm:gap-5">
          <Link href={localizedHref("/studio", lang)} data-entrance="invitations" data-palette="wedding" className="chrome-card group block p-6 text-start sm:p-8" style={{ background: "var(--world-60)", color: "var(--world-30)", borderColor: "var(--world-soft)" }}>
            <CalendarHeart className="h-8 w-8" strokeWidth={1.6} aria-hidden="true" style={{ color: "var(--world-10)" }} />
            <span className="mt-4 block text-xl font-bold leading-snug">{copy.invitations}</span>
            <span className="mt-2 block text-sm leading-relaxed" style={{ color: "var(--world-muted)" }}>{copy.invitationsWhat}</span>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold" style={{ color: "var(--world-10)" }}>
              <span>{copy.invitationsStep}</span>
              <ArrowRight className="door-arrow h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </span>
          </Link>
          <div data-entrance="organizing" data-palette="organizer" className="chrome-card block p-6 text-start sm:p-8">
            <LayoutDashboard className="h-8 w-8" strokeWidth={1.6} aria-hidden="true" style={{ color: "var(--world-10)" }} />
            <span className="mt-4 block text-xl font-bold leading-snug">{copy.organizing}</span>
            <span className="chrome-ink-2 mt-2 block text-sm leading-relaxed">{copy.organizingWhat}</span>
            {/* Professional depth, connected: one occasion from
                replies to the door — not a feature grid. Each
                step is opt-in by data; off leaves no ghost. */}
            <ol data-organizer-journey className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4">
              {copy.organizerJourney.map(([title, what], i) => {
                const Icon = [Users, Armchair, UtensilsCrossed, ScanLine][i];
                return (
                  <li key={title} className="border-t pt-3" style={{ borderColor: "var(--chrome-line)" }}>
                    <Icon className="h-5 w-5" strokeWidth={1.7} aria-hidden="true" style={{ color: "var(--world-10)" }} />
                    <span className="mt-1.5 block text-sm font-bold leading-snug">{title}</span>
                    <span className="chrome-ink-2 mt-0.5 block text-xs leading-relaxed">{what}</span>
                  </li>
                );
              })}
            </ol>
            <span className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <Link href={localizedHref("/home", lang)} data-organizing-step className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold">
                <span>{copy.organizingStep}</span>
                <ArrowRight className="door-arrow h-4 w-4" strokeWidth={2} aria-hidden="true" />
              </Link>
              <Link href={localizedHref("/solutions/venues", lang)} className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
                {copy.venueLine}
              </Link>
              {demo && (
                <>
                  <Link href={`/events/${demo.id}`} data-organizer-proof className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
                    {dict.demoTryOrganizer}
                  </Link>
                  <Link href={`/invite/general/${demo.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
                    {dict.demoTryGuest}
                  </Link>
                </>
              )}
            </span>
          </div>
        </div>
      </section>

      {/* One idea, three beats — nothing-sent said once, proudly.
          Pricing teaser carries no amounts on the landing. */}
      <section data-how-beats aria-label={copy.howTitle} className="mx-auto mt-14 max-w-3xl text-center">
        <h2 className="section-title">{copy.howTitle}</h2>
        <ol className="mt-6 grid gap-4 text-start sm:grid-cols-3">
          {copy.howBeats.map((beat, i) => (
            <li key={beat} className="chrome-card p-5">
              <span className="eyebrow" dir="ltr" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
              <span className="mt-2 block text-sm font-semibold leading-relaxed">{beat}</span>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-sm">
          <Link href={localizedHref("/pricing", lang)} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
            {copy.pricingTeaser}
          </Link>
        </p>
      </section>

      <footer className="hairline-rule mx-auto mt-12 max-w-3xl pt-8">
        {/* Quiet utilities, explained by who/when: a guest who lost
            their link, door staff tonight on the organizer's link.
            Neither is a public entrance. */}
        <nav aria-label={dict.menuMore} className="flex flex-col gap-1 text-sm">
          <Link href="/invite/recover" data-utility-guest className="landing-footer-link">
            <Link2 className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{copy.guestUtility}</span>
          </Link>
          <Link href="/door" data-utility-door className="landing-footer-link">
            <ScanLine className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{copy.doorUtility}</span>
          </Link>
        </nav>
        <nav aria-label={copy.entrancesTitle} className="mt-4 flex flex-wrap gap-x-2 gap-y-1 text-sm">
          {WORLDS[lang].map((world) => (
            <Link key={world.href} href={localizedHref(world.href, lang)} className="landing-footer-link">
              <span>{world.label}</span>
            </Link>
          ))}
          <Link href={localizedHref("/pricing", lang)} className="landing-footer-link">
            <span>{copy.pricing}</span>
          </Link>
          <Link href={localizedHref("/help", lang)} className="landing-footer-link">
            <CircleHelp className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{dict.trustFooterHelp}</span>
          </Link>
          <Link href={localizedHref("/privacy", lang)} className="landing-footer-link">
            <ShieldCheck className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{dict.trustFooterPrivacy}</span>
          </Link>
        </nav>
      </footer>
    </main>
  );
}
