import Link from "next/link";
import { unstable_cache } from "next/cache";
import { DEMO_EVENT_ID, listVisibleEvents } from "@/features/events";
import { listVenues } from "@/features/seating";
import PublicHeader from "@/components/design/PublicHeader";
import TwoFaceArtefact from "@/components/design/TwoFaceArtefact";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { alternatesFor } from "@/lib/shared/seo";
import { localizedHref } from "@/lib/shared/public-lang";
import PublicFooter from "@/components/design/PublicFooter";
import {
  catalogueEntry,
  sampleHrefFor,
} from "@/components/templates/template-catalogue";
import TemplateWorldPreview from "@/components/templates/TemplateWorldPreview";
import { ArrowRight, Link2, ScanLine } from "lucide-react";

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
    stepsLabel: "How it works",
    steps: [
      ["Pick your occasion", "Wedding, engagement, birthday, graduation — or a night you organize for others."],
      ["Make it yours, share one link", "Your names, photos and place. You send the link yourself — nothing is ever sent for you."],
      ["Replies land beside a name", "Hall, seating, meals and door check only if you switch them on. Off means absent, not greyed out."],
    ],
    subline:
      "Guests feel the night from the first tap. You hold it calmly — first reply to last arrival, only what your night needs.",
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
    verdict: "Tonight, handled calmly",
    artefactLine: "Tap the seal",
    worldsLabel: "Occasions and organizers",
    entrancesTitle: "Which one sounds like you?",
    invitations: "I'm celebrating",
    invitationsWhat:
      "Wedding, engagement, birthday or graduation — your names and photos, one link for everyone. Confirmation only is complete.",
    invitationsStep: "See the invitations",
    organizing: "I'm organizing for others",
    organizingWhat:
      "Companies, conferences and halls — guests, seating and door under your account, each part only if you switch it on. Your team and halls come back with you.",
    organizingStep: "Start organizing",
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
    stepsLabel: "بتشتغل إزاي؟",
    steps: [
      ["اختار مناسبتك", "فرح أو خطوبة أو عيد ميلاد أو تخرج — أو ليلة بتنظّمها لغيرك."],
      ["اعملها على ذوقك، وشارك لينك واحد", "أسمائكم وصوركم ومكانكم. وإنت اللي بتبعت اللينك بنفسك — مفيش حاجة بتتبعت مكانك أبدًا."],
      ["الردود بتوصل جنب اسم صاحبها", "القاعة والمقاعد والوجبات والباب بس لو شغّلتهم. اللي مقفول مش موجود، مش باهت."],
    ],
    subline:
      "ضيوفك يحسّوا بالليلة من أول دوسة، وإنت ماسكها بهدوء — من أول رد لآخر وصول، واللي ليلتك محتاجاه بس.",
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
    verdict: "الليلة ماشية بهدوء",
    artefactLine: "دوس على الختم",
    worldsLabel: "المناسبات والمنظّمون",
    entrancesTitle: "إنت مين فيهم؟",
    invitations: "أنا بحتفل",
    invitationsWhat:
      "فرح أو خطوبة أو عيد ميلاد أو تخرج — أسمائكم وصوركم، ولينك واحد للكل. والتأكيد بس كفاية وكامل.",
    invitationsStep: "شوف الدعوات",
    organizing: "أنا بنظّم لغيري",
    organizingWhat:
      "شركات ومؤتمرات وقاعات — ضيوف ومقاعد وباب تحت حسابك، وكل جزء بس لو شغّلته. وفريقك وقاعاتك بيرجعوا معاك.",
    organizingStep: "ابدأ التنظيم",
    guestUtility: "وصلك لينك دعوة وضاع منك؟",
    doorUtility: "شغال على الباب الليلة؟ افتح لينك الباب اللي المنظّم بعتهولك",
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
  // ATLAS W2-04 scope lives inside loadDemoCard (demo only,
  // enforced in SQL) — the front door never loads other hosts'
  // events, and now pays no DB query per stranger either.
  const demo = await loadDemoCard();
  // Coherence36: the hero invitation is the catalogue's wedding
  // entry depicted by TemplateWorldPreview — the same names,
  // date, venue and world as the gallery card and the sample it
  // opens. The hand-built mini-invitation with its own invented
  // date, venue and countdown is deleted.
  const wedding = catalogueEntry("wedding")!;

  return (
    <main className="ds-hero core-motion shape-shell celebration pb-16 pt-2 sm:pb-24 sm:pt-5">
      {/* Design32 bold celebration scene: day sky in light, deep
          night in dark — header, huge type, arch portal with
          floating surfaces, bento proof, all in one panel. */}
      <div className="scene-panel">
      {/* Top bar: identity + worlds + sign-in + theme + language
          (one placement everywhere). Guest/door are footer
          utilities, not entrances. */}
      <PublicHeader dict={dict} lang={lang} brandHome={false} />

      {/* Category in three lines, one gold step, one artefact
          with two faces. Emotion first: the guest face leads. */}
      <section data-landing-hero className="shape-hero mx-auto max-w-6xl text-center" style={{ marginBlockStart: "0.75rem" }}>
        <p data-landing-eyebrow className="eyebrow" style={{ letterSpacing: lang === "ar" ? 0 : "0.08em", fontSize: "0.62rem" }}>{copy.eyebrow}</p>
        <h1 className="display-promise mx-auto mt-2" style={{ fontSize: "clamp(2.7rem,12vw,5.5rem)" }}>
          <span className="promise-bold">{copy.promiseBold}</span>
          <span className="promise-thin">{copy.promiseThin}</span>
        </h1>
        <p className="lede mx-auto mt-3" style={{ lineHeight: 1.5, fontSize: "1rem" }}>{copy.subline}</p>
        <TwoFaceArtefact
          copy={{
            ctaGuest: copy.ctaGuest,
            sampleLink: copy.sampleLink,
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
          sampleHref={sampleHrefFor("wedding", lang)}
          organizerHref={demo ? `/events/${demo.id}` : localizedHref("/home", lang)}
        >
          {/* Guest face: the real sample, framed in our arch.
              No badge on the paper — honesty sits under the
              artefact, once. WCAG 2.5.3: no aria-label hiding
              the visible text; intent rides as sr-only prefix. */}
          <section aria-label={dict.landingLiveDemo} data-live-demo-artefact>
            <Link
              href={sampleHrefFor("wedding", lang)}
              data-demo-guest-cta
              data-proof-frame
              className="proof-frame core-hero-in relative block"
            >
              <span className="sr-only">{copy.sampleLink}: </span>
              <TemplateWorldPreview
                entry={wedding}
                dict={dict}
                lang={lang}
                variant="hero"
                priority
                tapLine={copy.artefactLine}
              />
            </Link>
          </section>
        </TwoFaceArtefact>
      </section>

      {/* Rebuild38: the five-tile bento repeated the hero chips
          (84 replies, hall, seal, door) and the doors below —
          deleted. In its place, the one thing a stranger still
          needs: how it works, in three plain steps (the
          Partiful/Luma/Paperless lesson — create, share,
          track — in our words, nothing copied). The
          nothing-sent promise lives once, inside step two. */}
      <section data-how-it-works aria-label={copy.stepsLabel} className="mx-auto mt-4 max-w-6xl px-1 pb-2 pt-8 sm:pt-10">
        <h2 className="section-title text-center">{copy.stepsLabel}</h2>
        <ol className="mt-6 grid gap-4 text-start sm:grid-cols-3 sm:gap-5">
          {copy.steps.map(([title, body], i) => (
            <li
              key={title}
              {...(i === 1 ? { "data-nothing-sent": true } : {})}
              className="chrome-card p-5 sm:p-6"
            >
              <span aria-hidden="true" className="chrome-ink-2 text-sm font-extrabold tabular-nums">
                {i + 1}
              </span>
              <h3 className="mt-1 text-base font-bold leading-snug">{title}</h3>
              <p className="chrome-ink-2 mt-1.5 text-sm leading-relaxed">{body}</p>
            </li>
          ))}
        </ol>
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
            <span className="mt-auto inline-flex min-h-11 items-center gap-1.5 pt-4 text-sm font-bold">
              <span>{copy.organizingStep}</span>
              <ArrowRight className="door-arrow h-4 w-4 rtl:-scale-x-100" strokeWidth={2} aria-hidden="true" />
            </span>
          </Link>
        </div>
      </section>

      <div className="mx-auto mt-8 max-w-3xl">
        {/* Quiet utilities, explained by who/when: a guest who lost
            their link, door staff tonight on the organizer's link.
            Neither is a public entrance. */}
        <nav aria-label={dict.menuMore} className="hairline-rule flex flex-col gap-1 pt-8 text-sm">
          <Link href="/invite/recover" data-utility-guest className="landing-footer-link">
            <Link2 className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{copy.guestUtility}</span>
          </Link>
          <Link href="/door" data-utility-door className="landing-footer-link">
            <ScanLine className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{copy.doorUtility}</span>
          </Link>
        </nav>
        <PublicFooter dict={dict} lang={lang} />
      </div>
    </main>
  );
}
