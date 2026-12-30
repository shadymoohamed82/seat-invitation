import Link from "next/link";
import { unstable_cache } from "next/cache";
import { DEMO_EVENT_ID, listVisibleEvents } from "@/features/events";
import { listVenues } from "@/features/seating";
import { SansDigits } from "@/components/ui";
import { ThemeToggle } from "@/components/shared/ThemeToggle";
import PublicHeader from "@/components/design/PublicHeader";
import TwoFaceArtefact from "@/components/design/TwoFaceArtefact";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { alternatesFor } from "@/lib/shared/seo";
import { localizedHref } from "@/lib/shared/public-lang";
import { HALL_IDENTITIES } from "@/lib/shared/hall-identity";
import { ArrowRight, CircleHelp, Link2, ScanLine, ShieldCheck } from "lucide-react";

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
    // Detail30: the sample is static and leads on its own — a
    // demo-DB hiccup must never take the whole front door down
    // with it (error page for every stranger). Fail soft.
    try {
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
    } catch {
      return null;
    }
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
    promiseBold: "One night,",
    promiseThin: "from invitation to door.",
    hallSub: "Every seat in its place",
    doorSub: "Entry by code, even offline",
    rsvpChip: "84 replied",
    rsvpSub: "of 120 · sample night",
    seatChip: "Seats set",
    seatSub: "Every guest knows their place before they arrive",
    sampleWhen: "Saturday · June 14",
    sampleVenue: "The Grand Nile Hall",
    countdown: [["42", "days"], ["08", "hrs"], ["15", "min"]],
    bentoLabel: "The night, handled",
    bentoReplies: "guests confirmed",
    bentoRepliesSub: "Sample night — replies land beside a name, the moment they happen.",
    bentoHall: "Your hall, seat by seat",
    bentoHallSub: "Tables, aisles and every seat on one clear map.",
    bentoSeal: "Sealed by the couple",
    bentoSealSub: "One tap on the seal and the invitation opens.",
    bentoLink: "From first link to last guest",
    bentoLinkSub: "Organizer, venue and door team — one shared night, each part only if you switch it on.",
    bentoZero: "automatic sends",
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
    worldsLabel: "Occasions and organizers",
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
    promiseBold: "ليلة واحدة،",
    promiseThin: "من الدعوة لحد الباب.",
    hallSub: "كل مقعد في مكانه",
    doorSub: "دخول بالرمز، حتى من غير نت",
    rsvpChip: "84 ردّوا",
    rsvpSub: "من 120 · ليلة تجريبية",
    seatChip: "المقاعد جاهزة",
    seatSub: "مكان كل ضيف معروف قبل ما يوصل",
    sampleWhen: "السبت · 14 يونيو",
    sampleVenue: "قاعة النيل الكبرى",
    countdown: [["42", "يوم"], ["08", "ساعة"], ["15", "دقيقة"]],
    bentoLabel: "الليلة متدبّرة",
    bentoReplies: "ضيف أكّدوا حضورهم",
    bentoRepliesSub: "ليلة تجريبية — الردود بتوصل جنب اسم صاحبها لحظة ما تحصل.",
    bentoHall: "قاعتك، مقعد مقعد",
    bentoHallSub: "الترابيزات والممرات وكل مقعد على خريطة واحدة واضحة.",
    bentoSeal: "دعوة بختم العروسين",
    bentoSealSub: "الضيف يدوس الختم، الدعوة تفتح قدامه.",
    bentoLink: "من أول لينك لآخر ضيف",
    bentoLinkSub: "منظّم وقاعة وفريق باب — كلهم على نفس الليلة، وكل جزء بس لو شغّلته.",
    bentoZero: "إرسال تلقائي",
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
    worldsLabel: "المناسبات والمنظّمون",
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
    <main className="ds-hero core-motion shape-shell celebration pb-24 pt-3 sm:pt-5">
      {/* Design32 bold celebration scene: day sky in light, deep
          night in dark — header, huge type, arch portal with
          floating surfaces, bento proof, all in one panel. */}
      <div className="scene-panel">
      {/* Top bar: identity + sign-in + language only. Strangers
          don't theme-shop — the theme toggle lives in the footer.
          Guest/door are footer utilities, not entrances. */}
      <PublicHeader
        dict={dict}
        lang={lang}
        brandHome={false}
        nav={[
          ...WORLDS[lang].map((w) => ({ href: localizedHref(w.href, lang), label: w.label })),
          { href: localizedHref("/pricing", lang), label: copy.pricing },
        ]}
      />

      {/* Category in three lines, one gold step, one artefact
          with two faces. Emotion first: the guest face leads. */}
      <section data-landing-hero className="shape-hero mx-auto max-w-6xl text-center" style={{ marginBlockStart: "1.25rem" }}>
        <p data-landing-eyebrow className="eyebrow" style={{ letterSpacing: lang === "ar" ? 0 : "0.22em" }}>{copy.eyebrow}</p>
        <h1 className="display-promise mx-auto mt-3">
          <span className="promise-bold">{copy.promiseBold}</span>
          <span className="promise-thin">{copy.promiseThin}</span>
        </h1>
        <p className="lede mx-auto mt-4" style={{ lineHeight: 1.6 }}>{copy.subline}</p>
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
            hallSub: copy.hallSub,
            doorLabel: copy.organizerRows[2][0],
            doorSub: copy.doorSub,
            rsvpChip: copy.rsvpChip,
            rsvpSub: copy.rsvpSub,
            seatChip: copy.seatChip,
            seatSub: copy.seatSub,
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
                <p className="mt-4 text-sm font-bold tracking-wide" style={{ color: proofTheme.burgundy }}>{copy.sampleWhen}</p>
                <p className="mt-1 text-sm" style={{ color: proofTheme.muted }}>{copy.sampleVenue}</p>
                <span aria-hidden="true" className="sample-countdown">
                  {copy.countdown.map(([value, unit]) => (
                    <i key={unit}><b>{value}</b><small>{unit}</small></i>
                  ))}
                </span>
                <p className="mt-4 text-sm font-semibold" style={{ color: proofTheme.burgundy }}>{copy.artefactLine}</p>
              </div>
            </Link>
          </section>
        </TwoFaceArtefact>
      </section>

      {/* Bento proof: tile size = hierarchy. Sample numbers are
          labelled sample; zero automatic sends is the trust tile
          (the old standalone sentence lives here, once). */}
      <section data-bento-proof aria-label={copy.bentoLabel} className="scene-bento">
        <div className="grid gap-4 sm:grid-cols-6">
          <div className="bento-tile bento-vivid sm:col-span-3">
            <span className="bento-big">84</span>
            <p className="bento-title">{copy.bentoReplies}</p>
            <p>{copy.bentoRepliesSub}</p>
          </div>
          <div className="bento-tile bento-deep sm:col-span-3">
            <p className="bento-title">{copy.bentoHall}</p>
            <p>{copy.bentoHallSub}</p>
          </div>
          <div className="bento-tile bento-paper sm:col-span-2">
            <p className="bento-title">{copy.bentoSeal}</p>
            <p>{copy.bentoSealSub}</p>
          </div>
          <div className="bento-tile bento-blue sm:col-span-2">
            <p className="bento-title">{copy.bentoLink}</p>
            <p>{copy.bentoLinkSub}</p>
          </div>
          <div className="bento-tile bento-deep sm:col-span-2">
            <span className="bento-big">0</span>
            <p className="bento-title">{copy.bentoZero}</p>
            <p data-nothing-sent>{copy.nothingSent}</p>
          </div>
        </div>
      </section>
      </div>

      {/* Second screen: two persona doors, equal weight, each in
          its own world. No demo links here — the artefact above
          already offers both faces. */}
      <section data-entrances aria-label={copy.entrancesTitle} className="shape-doors">
        <h2 className="section-title text-center">{copy.entrancesTitle}</h2>
        <div className="mt-7 grid gap-4 sm:grid-cols-5 sm:gap-5">
          <Link href={localizedHref("/templates", lang)} data-entrance="invitations" data-palette="wedding" className="chrome-card door-bento group flex h-full flex-col p-6 text-start sm:col-span-3 sm:p-8" style={{ background: "var(--world-60)", color: "var(--world-30)", borderColor: "var(--world-soft)" }}>
            <span aria-hidden="true" className="door-visual door-visual-arches"><i /><i /><i /></span>
            <h3 className="mt-4 text-xl font-bold leading-snug">{copy.invitations}</h3>
            <span className="mt-2 block text-sm leading-relaxed" style={{ color: "var(--world-muted)" }}>{copy.invitationsWhat}</span>
            <span className="mt-auto inline-flex min-h-11 items-center gap-1.5 pt-4 text-sm font-bold">
              <span>{copy.invitationsStep}</span>
              <ArrowRight className="door-arrow h-4 w-4 rtl:-scale-x-100" strokeWidth={2} aria-hidden="true" />
            </span>
          </Link>
          <Link href={localizedHref("/home", lang)} data-entrance="organizing" data-palette="organizer" className="chrome-card door-bento group flex h-full flex-col p-6 text-start sm:col-span-2 sm:p-8">
            <span aria-hidden="true" className="door-visual door-visual-rows"><i /><i /><i /></span>
            <h3 className="mt-4 text-xl font-bold leading-snug">{copy.organizing}</h3>
            <span className="chrome-ink-2 mt-2 block text-sm leading-relaxed">{copy.organizingWhat}</span>
            <span className="chrome-ink-2 mt-2 block text-sm leading-relaxed">{copy.organizingReuse}</span>
            <span className="mt-auto inline-flex min-h-11 items-center gap-1.5 pt-4 text-sm font-bold">
              <span>{copy.organizingStep}</span>
              <ArrowRight className="door-arrow h-4 w-4 rtl:-scale-x-100" strokeWidth={2} aria-hidden="true" />
            </span>
          </Link>
        </div>
      </section>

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
          <nav aria-label={copy.worldsLabel} className="flex flex-wrap gap-x-2 gap-y-1 text-sm">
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
