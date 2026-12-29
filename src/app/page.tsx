import Link from "next/link";
import { unstable_cache } from "next/cache";
import { DEMO_EVENT_ID, listVisibleEvents } from "@/features/events";
import { listVenues } from "@/features/seating";
import { SansDigits, ThemeToggle } from "@/components/ui";
import { LanguageToggle } from "@/components/LanguageProvider";
import ArchMark from "@/components/design/ArchMark";
import TwoFaceArtefact from "@/components/design/TwoFaceArtefact";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { alternatesFor } from "@/lib/shared/seo";
import { localizedHref } from "@/lib/shared/public-lang";
import { HALL_IDENTITIES } from "@/lib/shared/hall-identity";
import { ArrowRight, CalendarHeart, CircleHelp, LayoutDashboard, Link2, ScanLine, ShieldCheck } from "lucide-react";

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
 * Design40 slices A+B — public-face reframe (plan §3.1–3.2,
 * Shady 2026-12-24: transform the look, clean over speed,
 * delete/merge before adding). The category error was triple-
 * locked (H1 + wedding artefact + studio CTA all said
 * "invitation"); now the eyebrow/H1/lede name celebrations AND
 * the people who run them, and the one artefact has two faces —
 * guest seal / organizer operations — switched in place
 * (TwoFaceArtefact). Deleted: theme toggle from the top bar
 * (footer now), in-flow mascot figure (the global assistant
 * stays; never two teddies), sample badge on the paper,
 * duplicate sample explanations (one caption under the
 * artefact), the 3-card "how it works" section (its
 * nothing-sent sentence survives once above the footer), the
 * organizer journey mini-grid (merged into the artefact's
 * organizer face), demo links in the doors (the artefact offers
 * both faces — one way per job), gold door/journey icons.
 * Gold first screen: CTA fill + seal ring/arch hairline +
 * eyebrow only (≤8% at 390px). One gold CTA; its words and
 * destination follow the artefact face because /studio is the
 * invitation studio only. Public AR = warm plain Egyptian
 * (eyebrow «مناسبات تُدار بهدوء» — reversible, Shady's ear);
 * formal register lives only inside the invitation artefact.
 * REC-1 P1-A: tagline/meta/OG now carry this same promise;
 * hero sub-line is emotion-first, feature list deleted.
 */
const COPY = {
  en: {
    eyebrow: "For celebrations and the people who run them",
    promise: "One night, from the invitation to the door.",
    subline:
      "Your guests feel the night from the first tap — and you hold it calmly, from the first reply to the last arrival. Only what your night needs.",
    ctaGuest: "Start your occasion",
    sampleLink: "See a sample night",
    faceGuest: "As a guest",
    faceOrganizer: "As organizer",
    switchLabel: "See the same night from both sides",
    caption: "A sample night — try both sides; nothing is recorded.",
    organizerOpen: "Open the sample organizer view",
    organizerTonight: "Replies 84 of 120 · Seats set · Door ready",
    organizerRows: [
      ["Guests & replies", "Every reply beside a name"],
      ["Hall & seats", "Your hall, seat by seat"],
      ["Door & team", "QR entry code or name list — your team on it"],
    ],
    sealInitials: "L · O",
    verdict: "Tonight, handled calmly",
    artefactLine: "Tap the seal",
    pricing: "Pricing",
    entrancesTitle: "Which one sounds like you?",
    invitations: "I'm celebrating",
    invitationsWhat:
      "Weddings, engagements, birthdays and graduations — your names and photos, one link for everyone. Confirmation only is a complete way to do it.",
    invitationsStep: "See the invitations",
    organizing: "I'm organizing for others",
    organizingWhat:
      "Companies, conferences and halls — one occasion, managed end to end under your account, each part only if you switch it on.",
    organizingReuse:
      "Your team, halls and settings come with you to every night.",
    organizingStep: "Start organizing",
    nothingSent:
      "You share the link yourself — nothing is ever sent for you.",
    guestUtility: "Got an invitation link and lost it?",
    doorUtility: "Working the door tonight? Open the door link your organizer sent you",
  },
  ar: {
    eyebrow: "مناسبات تُدار بهدوء",
    promise: "ليلة واحدة، من الدعوة لحد الباب.",
    subline:
      "ضيوفك يحسّوا بالليلة من أول دوسة — وإنت ماسكها بهدوء، من أول رد لآخر وصول. اللي ليلتك محتاجاه بس.",
    ctaGuest: "ابدأ مناسبتك",
    sampleLink: "شوف ليلة تجريبية",
    faceGuest: "كضيف",
    faceOrganizer: "كمنظّم",
    switchLabel: "شوف نفس الليلة من الناحيتين",
    caption: "ليلة تجريبية — جرّب الناحيتين، ومفيش حاجة بتتسجّل.",
    organizerOpen: "افتح نموذج المنظّم",
    organizerTonight: "الردود 84 من 120 · المقاعد جاهزة · الباب جاهز",
    organizerRows: [
      ["الضيوف والردود", "كل رد جنب اسم صاحبه"],
      ["القاعة والمقاعد", "قاعتك، مقعد مقعد"],
      ["الباب والفريق", "رمز دخول أو قائمة أسماء — وفريقك عليه"],
    ],
    sealInitials: "ل · ع",
    verdict: "الليلة ماشية بهدوء",
    artefactLine: "دوس على الختم",
    pricing: "الأسعار",
    entrancesTitle: "إنت مين فيهم؟",
    invitations: "أنا بحتفل",
    invitationsWhat:
      "أفراح وخطوبة وأعياد ميلاد وتخرج — أسمائكم وصوركم، ولينك واحد للكل. والتأكيد بس طريقة كاملة تمامًا.",
    invitationsStep: "شوف الدعوات",
    organizing: "أنا بنظّم لغيري",
    organizingWhat:
      "شركات ومؤتمرات وقاعات — مناسبة واحدة تتدبّر من أولها لآخرها تحت حسابك، وكل جزء بس لو شغّلته.",
    organizingReuse: "فريقك وقاعاتك وإعداداتك بييجوا معاك كل ليلة.",
    organizingStep: "ابدأ التنظيم",
    nothingSent: "إنت اللي بتشارك اللينك بنفسك — ومفيش حاجة بتتبعت مكانك أبدًا.",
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
      {/* Top bar: identity + sign-in + language only. Strangers
          don't theme-shop — the theme toggle lives in the footer.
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
          <LanguageToggle />
        </div>
      </header>

      {/* Category in three lines, one gold step, one artefact
          with two faces. Emotion first: the guest face leads. */}
      <section data-landing-hero className="shape-hero mx-auto max-w-6xl text-center" style={{ marginBlockStart: "1.25rem" }}>
        <p data-landing-eyebrow className="eyebrow eyebrow-gold" style={{ letterSpacing: lang === "ar" ? 0 : "0.14em" }}>{copy.eyebrow}</p>
        <h1 className="display-promise mx-auto mt-2 max-w-4xl" style={{ fontSize: "clamp(2.7rem, 11vw, 5.1rem)" }}>{copy.promise}</h1>
        <p className="lede mx-auto mt-3 max-w-xl" style={{ lineHeight: 1.55 }}>{copy.subline}</p>
        <TwoFaceArtefact
          copy={{
            ctaGuest: copy.ctaGuest,
            ctaOrganizer: copy.organizingStep,
            faceGuest: copy.faceGuest,
            faceOrganizer: copy.faceOrganizer,
            switchLabel: copy.switchLabel,
            caption: copy.caption,
            organizerOpen: copy.organizerOpen,
            organizerTonight: copy.organizerTonight,
            organizerRows: copy.organizerRows,
            verdict: copy.verdict,
            hallLabel: copy.organizerRows[1][0],
            doorLabel: copy.organizerRows[2][0],
          }}
          ctaGuestHref={localizedHref("/studio", lang)}
          ctaOrganizerHref={localizedHref("/home", lang)}
          organizerHref={demo ? `/events/${demo.id}` : localizedHref("/home", lang)}
        >
          {/* Guest face: the real sample, framed in our arch.
              No badge on the paper — honesty sits under the
              artefact, once. WCAG 2.5.3: no aria-label hiding
              the visible text; intent rides as sr-only prefix. */}
          <section aria-label={dict.landingLiveDemo} data-live-demo-artefact>
            <Link href="/templates/sample/wedding" data-demo-guest-cta data-proof-frame className="proof-frame core-hero-in relative block">
              <span className="sr-only">{copy.sampleLink}: </span>
              <div
                className="invitation-paper relative overflow-hidden rounded-b-[14px] rounded-t-[999px] border px-5 pb-6 pt-10 text-center [outline:none] sm:px-10"
                style={{ background: proofTheme.bg, color: proofTheme.ink, borderColor: proofTheme.goldDeep }}
              >
                <p className="eyebrow" style={{ color: proofTheme.burgundy }}>{dict.cordiallyInvited}</p>
                <p className="font-script mt-4 break-words text-4xl leading-tight sm:text-5xl [overflow-wrap:anywhere]">
                  <SansDigits text={dict.sampleNameWedding} />
                </p>
                {/* The seal: couple's initials — tapping anywhere
                    opens the sample exactly as a guest taps it. */}
                <span data-hero-seal aria-hidden="true" className="mx-auto mt-4 flex h-14 w-14 items-center justify-center rounded-full border text-base font-bold shadow-sm" style={{ borderColor: proofTheme.goldDeep, color: proofTheme.burgundy, background: proofTheme.bg }}>
                  {copy.sealInitials}
                </span>
                <p className="mt-3 text-sm font-semibold" style={{ color: proofTheme.burgundy }}>{copy.artefactLine}</p>
              </div>
            </Link>
          </section>
        </TwoFaceArtefact>
      </section>

      {/* Second screen: two persona doors, equal weight, each in
          its own world. No demo links here — the artefact above
          already offers both faces. */}
      <section data-entrances aria-label={copy.entrancesTitle} className="shape-doors">
        <h2 className="section-title text-center">{copy.entrancesTitle}</h2>
        <div className="mt-7 grid gap-4 sm:grid-cols-5 sm:gap-5">
          <Link href={localizedHref("/templates", lang)} data-entrance="invitations" data-palette="wedding" className="chrome-card door-bento group flex h-full flex-col p-6 text-start sm:col-span-3 sm:p-8" style={{ background: "var(--world-60)", color: "var(--world-30)", borderColor: "var(--world-soft)" }}>
            <span aria-hidden="true" className="door-visual door-visual-arches"><i /><i /><i /></span>
            <CalendarHeart className="h-8 w-8" strokeWidth={1.6} aria-hidden="true" />
            <h3 className="mt-4 text-xl font-bold leading-snug">{copy.invitations}</h3>
            <span className="mt-2 block text-sm leading-relaxed" style={{ color: "var(--world-muted)" }}>{copy.invitationsWhat}</span>
            <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-bold">
              <span>{copy.invitationsStep}</span>
              <ArrowRight className="door-arrow h-4 w-4 rtl:-scale-x-100" strokeWidth={2} aria-hidden="true" />
            </span>
          </Link>
          <div data-entrance="organizing" data-palette="organizer" className="chrome-card door-bento flex h-full flex-col p-6 text-start sm:col-span-2 sm:p-8">
            <span aria-hidden="true" className="door-visual door-visual-rows"><i /><i /><i /></span>
            <LayoutDashboard className="h-8 w-8" strokeWidth={1.6} aria-hidden="true" />
            <h3 className="mt-4 text-xl font-bold leading-snug">{copy.organizing}</h3>
            <span className="chrome-ink-2 mt-2 block text-sm leading-relaxed">{copy.organizingWhat}</span>
            <span className="chrome-ink-2 mt-2 block text-sm leading-relaxed">{copy.organizingReuse}</span>
            <span className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-4">
              <Link href={localizedHref("/home", lang)} data-organizing-step className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold">
                <span>{copy.organizingStep}</span>
                <ArrowRight className="door-arrow h-4 w-4 rtl:-scale-x-100" strokeWidth={2} aria-hidden="true" />
              </Link>
            </span>
          </div>
        </div>
      </section>

      {/* The one sentence the deleted how-it-works section
          earned: nothing is ever sent for you. Said once. */}
      <p data-nothing-sent className="chrome-ink-2 mx-auto mt-14 max-w-3xl text-center text-sm font-semibold leading-relaxed">
        {copy.nothingSent}
      </p>

      <footer className="hairline-rule mx-auto mt-8 max-w-3xl pt-8">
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
        <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1">
          <nav aria-label={copy.entrancesTitle} className="flex flex-wrap gap-x-2 gap-y-1 text-sm">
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
          <span className="ms-auto">
            <ThemeToggle />
          </span>
        </div>
      </footer>
    </main>
  );
}
