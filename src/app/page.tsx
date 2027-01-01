import Link from "next/link";
import { unstable_cache } from "next/cache";
import { cookies } from "next/headers";
import { ArrowRight, Link2, ScanLine } from "lucide-react";
import { DEMO_EVENT_ID, listVisibleEvents } from "@/features/events";
import { listVenues } from "@/features/seating";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { alternatesFor } from "@/lib/shared/seo";
import { localizedHref } from "@/lib/shared/public-lang";
import PublicHeader from "@/components/design/PublicHeader";
import PublicFooter from "@/components/design/PublicFooter";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import TwoFaceArtefact from "@/components/design/TwoFaceArtefact";
import {
  catalogueEntry,
  sampleHrefFor,
} from "@/components/templates/template-catalogue";
import TemplateWorldPreview from "@/components/templates/TemplateWorldPreview";

/** Only what the demo artefact renders — nothing else is cached. */
type DemoCard = {
  id: string;
  name: string;
  date: string;
  venue: {
    id: string;
    name: string;
    theme: { bg: string; ink: string; goldDeep: string; burgundy: string; muted: string };
  } | null;
} | null;

/**
 * Demo-card data, cached 300 s: the demo resets daily, so bounded
 * staleness can only show yesterday's sample date briefly — never a
 * real organizer's data (listVisibleEvents(null) is demo-only in
 * SQL). Fail soft: a demo-DB hiccup must not take the front door
 * down for every stranger.
 */
const loadDemoCard = unstable_cache(
  async (): Promise<DemoCard> => {
    try {
      const [events, venues] = await Promise.all([listVisibleEvents(null), listVenues()]);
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
 * Landing, delete-first: one promise, one live scene (the sealed
 * invitation, guest face first; organizer face in place), three
 * doors, footer. No how-it-works, no trust chips, no worlds
 * showcase duplicating the doors and the gallery — the product
 * scene and the doors carry it. The nothing-sent and
 * guest-no-account promises live once, in the subline.
 */
const COPY = {
  en: {
    eyebrow: "Celebrations, run calmly",
    promiseBold: "One night,",
    promiseThin: "from invitation to door.",
    subline:
      "Guests need no account and feel the night from the first tap. You hold it calmly — first reply to last arrival — and you send the link yourself: nothing is ever sent for you.",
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
      ["Door & team", "Entry code or name list — your team on it"],
    ],
    verdict: "Tonight, handled calmly",
    hallSub: "Every seat in its place",
    doorSub: "Entry by code, even offline",
    rsvpChip: "84 replied",
    rsvpSub: "of 120 · sample night",
    seatChip: "Seats set",
    seatSub: "Every guest knows their place before they arrive",
    entrancesTitle: "Which one sounds like you?",
    invitations: "I'm celebrating",
    invitationsWhat:
      "Wedding, engagement, birthday or graduation — your names and photos, one link for everyone. Confirmation only is complete.",
    invitationsStep: "See the invitations",
    organizing: "I organize for others",
    organizingWhat:
      "Weddings, parties and nights you run for others — guests, replies, seating and door under your account, each part only if you switch it on.",
    organizingStep: "Start organizing",
    company: "I'm a company or a venue",
    companyWhat:
      "Companies, conferences and halls — your occasions, team and rooms under one account, ready again next time. Your team and halls come back with you.",
    companyStep: "See company & venue",
    guestUtility: "Got an invitation link and lost it?",
    doorUtility: "Working the door tonight? Open the door link your organizer sent you",
  },
  ar: {
    eyebrow: "مناسبات تُدار بهدوء",
    promiseBold: "ليلة واحدة،",
    promiseThin: "من الدعوة لحد الباب.",
    subline:
      "الضيوف من غير حساب، ويحسّوا بالليلة من أول دوسة. وإنت ماسكها بهدوء — من أول رد لآخر وصول — وإنت اللي بتبعت اللينك بنفسك: مفيش حاجة بتتبعت مكانك أبدًا.",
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
    hallSub: "كل مقعد في مكانه",
    doorSub: "دخول بالرمز، حتى من غير نت",
    rsvpChip: "84 ردّوا",
    rsvpSub: "من 120 · ليلة تجريبية",
    seatChip: "المقاعد جاهزة",
    seatSub: "مكان كل ضيف معروف قبل ما يوصل",
    entrancesTitle: "إنت مين فيهم؟",
    invitations: "أنا بحتفل",
    invitationsWhat:
      "فرح أو خطوبة أو عيد ميلاد أو تخرج — أسمائكم وصوركم، ولينك واحد للكل. والتأكيد بس كفاية وكامل.",
    invitationsStep: "شوف الدعوات",
    organizing: "أنا بنظّم لغيري",
    organizingWhat:
      "أفراح وحفلات وليالي بتنظّمها لغيرك — ضيوف وردود ومقاعد وباب تحت حسابك، وكل جزء بس لو شغّلته.",
    organizingStep: "ابدأ التنظيم",
    company: "أنا شركة أو قاعة",
    companyWhat:
      "شركات ومؤتمرات وقاعات — مناسباتك وفريقك وقاعاتك تحت حساب واحد، جاهزين معاك كل مرة. وفريقك وقاعاتك بيرجعوا معاك.",
    companyStep: "شوف الشركات والقاعات",
    guestUtility: "وصلك لينك دعوة وضاع منك؟",
    doorUtility: "شغال على الباب الليلة؟ افتح لينك الباب اللي المنظّم بعتهولك",
  },
} as const;

export async function generateMetadata() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  return { alternates: alternatesFor("/", lang) };
}

export default async function Home() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = COPY[lang];
  const demo = await loadDemoCard();
  const wedding = catalogueEntry("wedding")!;

  return (
    <main data-sys="landing" className="core-motion p41-landing">
      <div className="p41-hero">
        <PublicHeader dict={dict} lang={lang} brandHome={false} />
        <section data-landing-hero className="p41-hero-grid">
          <div className="p41-hero-copy">
            <p data-landing-eyebrow className="p41-eyebrow">{copy.eyebrow}</p>
            <h1 className="display-promise">
              <span className="promise-bold">{copy.promiseBold}</span>
              <span className="promise-thin">{copy.promiseThin}</span>
            </h1>
            <p className="lede">{copy.subline}</p>
          </div>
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
            <section aria-label={dict.landingLiveDemo} data-live-demo-artefact>
              <Link
                href={sampleHrefFor("wedding", lang)}
                data-demo-guest-cta
                data-proof-frame
                className="proof-frame core-hero-in relative block"
              >
                <span className="sr-only">{copy.sampleLink}: </span>
                <TemplateWorldPreview entry={wedding} dict={dict} lang={lang} variant="hero" priority />
              </Link>
            </section>
          </TwoFaceArtefact>
        </section>
      </div>

      <section data-entrances aria-label={copy.entrancesTitle} className="p41-section">
        <h2 className="p41-section-title">{copy.entrancesTitle}</h2>
        <div className="p41-doors">
          <Link href={localizedHref("/templates", lang)} data-entrance="invitations" data-palette="wedding" className="p41-door">
            <PersonaPhoto persona="weddings" sizes="(max-width:719px) 100vw, 33vw" />
            <span className="p41-door-body">
              <h3>{copy.invitations}</h3>
              <span className="p41-door-what">{copy.invitationsWhat}</span>
              <span className="p41-door-step">
                <span>{copy.invitationsStep}</span>
                <ArrowRight className="door-arrow h-4 w-4 rtl:-scale-x-100" strokeWidth={2} aria-hidden="true" />
              </span>
            </span>
          </Link>
          <Link href={localizedHref("/home", lang)} data-entrance="organizing" data-palette="organizer" className="p41-door">
            <PersonaPhoto persona="organizer" sizes="(max-width:719px) 100vw, 33vw" />
            <span className="p41-door-body">
              <h3>{copy.organizing}</h3>
              <span className="p41-door-what">{copy.organizingWhat}</span>
              <span className="p41-door-step">
                <span>{copy.organizingStep}</span>
                <ArrowRight className="door-arrow h-4 w-4 rtl:-scale-x-100" strokeWidth={2} aria-hidden="true" />
              </span>
            </span>
          </Link>
          <Link href={localizedHref("/solutions", lang)} data-entrance="company-venue" data-palette="company" className="p41-door">
            <PersonaPhoto persona="companies" sizes="(max-width:719px) 100vw, 33vw" />
            <span className="p41-door-body">
              <h3>{copy.company}</h3>
              <span className="p41-door-what">{copy.companyWhat}</span>
              <span className="p41-door-step">
                <span>{copy.companyStep}</span>
                <ArrowRight className="door-arrow h-4 w-4 rtl:-scale-x-100" strokeWidth={2} aria-hidden="true" />
              </span>
            </span>
          </Link>
        </div>
      </section>

      <div className="p41-foot">
        <nav aria-label={dict.menuMore} className="p41-foot-nav">
          <Link href="/invite/recover" data-utility-guest className="sys-link">
            <Link2 className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{copy.guestUtility}</span>
          </Link>
          <Link href="/door" data-utility-door className="sys-link">
            <ScanLine className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{copy.doorUtility}</span>
          </Link>
        </nav>
        <PublicFooter dict={dict} lang={lang} />
      </div>
    </main>
  );
}
