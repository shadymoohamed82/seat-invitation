"use client";

/**
 * Wedding ceremony — the guest's opening, by default (slice A).
 *
 * Shady 2026-12-15: the default wedding invitation was "two words"
 * beside Mithaq's seal tap-to-enter, couple photos, countdown and
 * location. The film carried that richness only when the couple
 * found and enabled it in Settings; the default link must BE the
 * ceremony. So a wedding guest now always meets a sealed arch card
 * (our divider diamond grown into a seal — own identity, studied
 * pattern, never a copied wax blob), taps it open, and scrolls:
 * names/date hero → countdown + add-to-calendar → programme →
 * location/map → story/gallery → the reply below. Sections exist
 * only when their data does (photos/programme/music are the
 * couple's opt-ins, fed in as props by the film data or the sample;
 * absent = clean absence, never a ghost shell or invented detail).
 *
 * Waheed checks, per screen: emotion first (names + portrait before
 * mechanics), measured 60-30-10 (theme bg / ink / gold hairlines),
 * one distinct element (the seal closed; the names open) + one next
 * step (tap to open; then reply), choice diet (no competing CTAs),
 * calm real imagery (the couple's own photo or none — never stock
 * passed off as the couple).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { SansDigits } from "@/components/ui";
import { formatEventTime, venueCity, venueLine, venueName } from "@/lib/i18n-client";
import { EVENT_TIME_ZONE, wallTimeToUtcIso } from "@/lib/calendar";
import { eyebrowGold, type Event, type Venue, type VenueTheme } from "@/lib/types";
import { FilmCountdown } from "@/components/wedding-film/WeddingFilmSection";
import { sealInitials } from "@/components/wedding-film/film-sections";
import {
  ceremonyCalendarUrl,
  ceremonyDirectionsUrl,
  ceremonyOpenedKey,
  ceremonySections,
  type CeremonyPhoto,
  type CeremonyProgrammeItem,
} from "./ceremony-logic";
import { OPENING_MS } from "./motion/motion-logic";
import { focalObjectPosition } from "@/lib/shared/photo-focal";
import {
  catalogueGuestDesign,
  guestDesignNameFontClass,
  guestDesignThemeFor,
  type GuestDesign,
} from "@/lib/shared/guest-design";
import { guestCompositionFor } from "@/lib/shared/guest-layout";
import pattern from "./pattern-layout.module.css";
import { useReveal } from "./motion/useReveal";
import motion from "./motion/motion.module.css";
import styles from "./wedding-ceremony.module.css";

export interface WeddingCeremonyRich {
  photos?: CeremonyPhoto[];
  programme?: CeremonyProgrammeItem[];
  story?: string;
  /** T1: couple-typed words the feed always carried but the
   *  ceremony dropped — families, place, night details. */
  families?: string;
  locationNote?: string;
  doorsTime?: string;
  dress?: string;
  parking?: string;
  children?: string;
  mapsUrl?: string | null;
  mapQuery?: string;
  sectionOrder?: import("@/lib/shared/wedding-film").EditorSectionId[];
  hiddenSections?: import("@/lib/shared/wedding-film").EditorSectionId[];
  /** Couple's chosen design (feed carries it); winter-arch
   *  dresses the same ceremony in candlelit evergreen material.
   *  Absent/null = the house look, byte-for-byte behaviour. */
  designId?: import("@/lib/shared/wedding-design").WeddingDesignId | null;
  /** Confirmed design identity (S3 step 4): theme + shape the
   *  ceremony wears. Absent/null = house look as before. */
  design?: GuestDesign | null;
  showCountdown?: boolean;
  showMap?: boolean;
  /** Bundled track the couple chose; absent = silence, no pill. */
  musicSrc?: string | null;
}

export default function WeddingCeremony({
  event,
  venue,
  theme: themeProp,
  guestName,
  rich,
  replyHref,
  onOpened,
  alwaysSealed,
  hallMoment,
}: {
  event: Event;
  venue: Venue | null | undefined;
  theme: VenueTheme;
  /** Private-link greeting; the ONE link greets after the reply. */
  guestName?: string;
  rich?: WeddingCeremonyRich;
  /** Anchor of the reply form below ("#rsvp" on the ONE link). */
  replyHref?: string;
  onOpened?: () => void;
  /**
   * Sample only: every mount starts sealed and nothing is
   * remembered — the seal tap is the thing being shown, so a
   * return visit must not skip it. Real guests never set this.
   */
  alwaysSealed?: boolean;
  /** Slice E: the hall moment (twin preview → tap 3D), built by the
   *  caller who owns the tables. Absent = no hall, no section. */
  hallMoment?: ReactNode;
}) {
  const { dict, lang } = useLang();
  // S3 step 4: the confirmed design dresses the ceremony; the
  // incoming theme only decides the viewer's dark derivation.
  const theme = rich?.design
    ? guestDesignThemeFor(rich.design, themeProp)
    : themeProp;
  // S6: the pattern recomposes the guest layout, not just its
  // colours; no design = house composition, untouched.
  const composition = guestCompositionFor(
    rich?.design ?? catalogueGuestDesign(rich?.designId));
  const recomposed = composition != null
    && composition.layout !== "centered-arch";
  const nameFont = rich?.design
    ? guestDesignNameFontClass(rich.design.shape.nameStyle, lang)
    : "font-script";
  const [state, setState] = useState<"closed" | "opening" | "open">("closed");
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const openedRef = useRef(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  // Return visit skips the ceremony AND its reveals (slice C).
  const [instant, setInstant] = useState(false);
  useReveal(rootRef, { instant, deps: [state] });

  const photos = rich?.photos ?? [];
  const programme = rich?.programme ?? [];
  const date = new Date(event.date);
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const gold = eyebrowGold(theme);
  const sections = ceremonySections(
    {
      photoCount: photos.length,
      programmeCount: programme.length,
      hasVenue: venue != null,
      hasStory: Boolean(rich?.story?.trim()),
      countdownLive: date.getTime() > Date.now(),
    },
    rich,
  );
  const directions = ceremonyDirectionsUrl({
    mapsUrl: rich?.mapsUrl,
    mapQuery: rich?.mapQuery,
    venueId: venue?.id ?? null,
    venueName: venue ? venueName(venue, lang) : null,
    venueCity: venue ? venueCity(venue, lang) : null,
  });
  // Editor order, visually: hero first, then sections as placed.
  const orderOf = (id: string) => {
    const i = sections.indexOf(id as (typeof sections)[number]);
    return i < 0 ? 99 : i;
  };
  const calendar = ceremonyCalendarUrl({
    name: event.name,
    startUtcIso: wallTimeToUtcIso(event.date, EVENT_TIME_ZONE),
    location: venue ? venueLine(venue, lang) : null,
  });

  const markOpened = () => {
    if (openedRef.current) return;
    openedRef.current = true;
    if (!alwaysSealed) {
      try {
        window.localStorage.setItem(ceremonyOpenedKey(event.id), "1");
      } catch {
        /* private mode: the opening simply replays next visit */
      }
    }
    onOpened?.();
  };

  // Return visit: skip the opening, land on names/date/reply.
  useEffect(() => {
    if (alwaysSealed) return;
    try {
      if (window.localStorage.getItem(ceremonyOpenedKey(event.id))) {
        setInstant(true);
        setState("open");
        markOpened();
      }
    } catch {
      /* storage unavailable: sealed envelope stands */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id]);

  const open = () => {
    if (state !== "closed") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setState(reduced ? "open" : "opening");
    if (!reduced) setTimeout(() => setState("open"), OPENING_MS);
    markOpened();
    // Music starts inside the tap (browser law), only when the
    // couple chose a track; a refusal is honest silence + the pill.
    if (rich?.musicSrc && audioRef.current) {
      audioRef.current.volume = 0.55;
      audioRef.current
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    }
  };

  const toggleMusic = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    }
  };

  const winter = rich?.designId === "winter-arch"
    || rich?.design?.shape.motif === "winter";
  const vars = {
    "--ceremony-gold": theme.gold,
    "--ceremony-line": `${theme.gold}73`,
    "--ceremony-seal-bg": theme.surface,
    // Sections inherit ink from the ceremony root: a dark design
    // (Winter Arch evergreen) must never inherit the page's dark
    // ink onto its dark card (CI250).
    color: theme.ink,
  } as React.CSSProperties;

  if (state !== "open") {
    const cover = photos[0];
    return (
      <div className={`${pattern.root} mx-auto w-full max-w-md`} style={vars} data-layout={composition?.layout ?? undefined} data-design={rich?.designId ?? undefined} data-seal={rich?.design?.shape.seal ?? undefined} data-motif={rich?.design?.shape.motif ?? undefined}>
        {rich?.musicSrc && <audio ref={audioRef} src={rich.musicSrc} preload="none" loop />}
        <button
          type="button"
          data-ceremony-seal
          data-part="card"
          onClick={open}
          aria-label={dict.filmTapToOpen}
          className={`${styles.envelope} ${styles.paper} ${styles.innerFrame} ${winter ? styles.winter : ""} ${state === "opening" ? styles.opening : ""} flex w-full flex-col items-center overflow-hidden border px-6 pb-12 shadow-sm`}
          style={{
            borderColor: `${theme.gold}59`,
            backgroundColor: theme.surface,
            color: theme.ink,
            borderRadius: recomposed ? undefined : "999px 999px 18px 18px",
            boxShadow: "0 24px 54px -28px rgba(59,42,30,.55)",
          }}
        >
          {/* Vellum cover: the couple's photo under an ivory veil,
              or layered arch line-art when they share no photo —
              either way the sealed object is the one distinct
              element and the seal sits on its boundary. */}
          <span aria-hidden data-part="cover" className="relative -mx-6 -mt-0 block h-60 w-[calc(100%+3rem)] shrink-0 overflow-hidden">
            {cover ? (
              <Image src={cover.src} alt="" width={720} height={540} unoptimized={cover.src.startsWith("data:")} className={`${styles.kenburns} h-full w-full object-cover`} style={{ objectPosition: focalObjectPosition(cover) }} />
            ) : (
              <span className="absolute inset-0" style={{ background: `radial-gradient(ellipse 70% 90% at 50% 110%, ${theme.gold}33, transparent 70%)` }} />
            )}
            <span className={`${styles.veil} absolute inset-0`} />
            {winter && <span aria-hidden className={`${styles.winterSnow} absolute inset-0`} />}
            {winter && <span aria-hidden className={`${styles.candleGlow} absolute inset-0`} />}
            <span aria-hidden data-part="cover-frame" className="absolute inset-x-10 top-8 bottom-0 border border-b-0 opacity-50" style={{ borderColor: `${theme.gold}80`, borderRadius: "999px 999px 0 0" }} />
          </span>
          {!cover && <span aria-hidden className={styles.flap} />}
          <span aria-hidden data-part="seal" className={`${styles.seal} ${styles.sealPulse} relative z-10 -mt-9`}>
            <span className={`${styles.sealRing} ${styles.sealWax}`} />
            <span className={`${styles.sealInitials} relative font-serif text-lg font-bold`} style={{ color: "#fffaf0" }}>
              {sealInitials(event.name)}
            </span>
            <span aria-hidden className={styles.sealStud} />
          </span>
          <span data-part="eyebrow" className={`${styles.eyebrowRow} relative mt-7`} style={{ color: gold }}>
            <span aria-hidden className={styles.eyebrowLine} />
            <span className="eyebrow">{dict.cordiallyInvited}</span>
            <span aria-hidden className={styles.eyebrowLine} />
          </span>
          <span
            dir="auto"
            data-part="names"
            className={`${styles.names} ${nameFont} relative mt-4 break-words [overflow-wrap:anywhere]`}
          >
            <SansDigits text={event.name} />
          </span>
          <span aria-hidden data-part="divider" className="relative mt-5 flex items-center gap-3" style={{ color: theme.gold }}>
            <span className="h-px w-12" style={{ background: `linear-gradient(to right, transparent, ${theme.gold})` }} />
            <span data-part="divider-glyph" className="text-[9px]">◆</span>
            <span className="h-px w-12" style={{ background: `linear-gradient(to left, transparent, ${theme.gold})` }} />
          </span>
          <span className={`${styles.dateLine} relative mt-4 text-[13px] font-semibold uppercase`} style={{ color: theme.muted }}>
            <bdi>
              {date.toLocaleDateString(locale, {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </bdi>
          </span>
          <span className="relative mt-6 font-serif text-[15px] italic" style={{ color: theme.muted }}>
            {dict.ceremonySealedLine}
          </span>
          {guestName && (
            <span data-sealed-addressee dir="auto" className="relative mt-3 break-words font-serif text-lg font-semibold [overflow-wrap:anywhere]">
              {dict.ceremonyForGuest.replace("{name}", guestName)}
            </span>
          )}
          <span
            className={`${styles.tapPill} eyebrow relative mt-6 rounded-full px-7 py-3`}
          >
            {dict.filmTapToOpen}
          </span>
        </button>
      </div>
    );
  }

  const hero = photos[0];
  return (
    <div ref={rootRef} data-wedding-ceremony data-design={rich?.designId ?? undefined} data-seal={rich?.design?.shape.seal ?? undefined} data-motif={rich?.design?.shape.motif ?? undefined} data-layout={composition?.layout ?? undefined} className={`${pattern.root} ${instant ? "" : styles.reveal} ${winter ? styles.winter : ""} mx-auto flex w-full max-w-md flex-col`} style={vars}>
      {rich?.musicSrc && <audio ref={audioRef} src={rich.musicSrc} preload="none" loop />}

      {/* Hero: the names are the one distinct element. */}
      <div
        data-part="hero"
        className={`${motion.stagger} ${styles.paper} ${styles.innerFrame} relative overflow-hidden border px-5 pb-9 pt-12`}
        style={{
          borderColor: `${theme.gold}59`,
          background: theme.surface,
          color: theme.ink,
          borderRadius: recomposed ? undefined : "999px 999px 18px 18px",
          boxShadow: "0 18px 44px -28px rgba(59,42,30,.45)",
        }}
      >
        {!instant && (
          <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0">
            {[8, 22, 38, 55, 70, 84, 94].map((left, i) => (
              <span key={left} className={styles.petal} style={{ left: `${left}%`, animationDelay: `${i * 260}ms` }} />
            ))}
          </span>
        )}
        {winter && <span aria-hidden className={`${styles.candleGlow} ${styles.heroGlow}`} />}
        <p data-part="eyebrow" className="eyebrow relative" style={{ color: gold }}>
          {dict.cordiallyInvited}
        </p>
        {rich?.families && (
          <p dir="auto" data-part="families" className="mx-auto mt-5 max-w-sm break-words font-serif text-[15px] leading-relaxed" style={{ color: theme.muted }}>
            {rich.families}
          </p>
        )}
        <h1
          dir="auto"
          data-part="names"
          className={`${styles.names} ${nameFont} mt-5 break-words [overflow-wrap:anywhere]`}
        >
          <SansDigits text={event.name} />
        </h1>
        <div data-part="divider" className="divider-diamond mx-auto mt-6 max-w-[180px]" aria-hidden>
          <span data-part="divider-glyph" className="text-xs" style={{ color: theme.gold }}>◆</span>
        </div>
        {guestName && (
          <p dir="auto" className="mt-6 break-words font-serif text-2xl font-semibold [overflow-wrap:anywhere]">
            <SansDigits text={guestName} />
          </p>
        )}
        {event.inviteText && (
          <p
            dir="auto"
            className="mx-auto mt-5 max-w-sm break-words font-serif text-[17px] italic leading-relaxed"
            style={{ color: theme.muted }}
          >
            {event.inviteText}
          </p>
        )}
        {hero && (
          <figure data-part="photo" className="relative mx-auto mt-8 max-w-[19rem] p-2" style={recomposed && composition.layout !== "night-arch" ? undefined : { border: `1px solid ${theme.gold}66`, borderRadius: "999px 999px 16px 16px" }}>
            <Image
              src={hero.src}
              alt={hero.caption || event.name}
              width={720}
              height={900}
              unoptimized={hero.src.startsWith("data:")}
              className={`${styles.kenburns} ${styles.archPhoto} aspect-[4/5] w-full object-cover`}
              style={{ objectPosition: focalObjectPosition(hero) }}
            />
            {hero.caption && (
              <figcaption className="mt-3 font-serif text-sm italic" style={{ color: theme.muted }}>
                {hero.caption}
              </figcaption>
            )}
          </figure>
        )}
        <div data-part="date-block" className="mt-8 flex items-center justify-center gap-4">
          <span className={`${styles.foil} text-7xl font-light leading-none tracking-tight`}>
            {date.toLocaleDateString(locale, { day: "numeric" })}
          </span>
          <span className="text-start text-[11px] font-semibold uppercase leading-relaxed tracking-wide opacity-80">
            <span className="block">
              <bdi>{date.toLocaleDateString(locale, { month: "long", year: "numeric" })}</bdi>
            </span>
            <span className="block">
              <bdi>{date.toLocaleDateString(locale, { weekday: "long" })}</bdi>
              {" — "}
              <span dir="ltr">{formatEventTime(date, lang)}</span>
            </span>
            {venue && (
              <span className="block">
                <bdi>{venueLine(venue, lang)}</bdi>
              </span>
            )}
          </span>
        </div>
        {sections.includes("countdown") && (
          <>
            <FilmCountdown eventDate={event.date} theme={theme} />
            {calendar && (
              <p className="mt-6">
                <a
                  href={calendar}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={`${motion.pressable} inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4`}
                  style={{ color: gold }}
                >
                  {dict.addToCalendarGoogle}
                </a>
              </p>
            )}
          </>
        )}
        {replyHref && (
          <a
            href={replyHref}
            className={`${motion.pressable} ${styles.tapPill} mt-9 inline-block rounded-full px-7 py-3 text-sm font-bold tracking-wide`}
          >
            {dict.invitationReplyVerb}
          </a>
        )}
        <p data-part="closing" className="mt-8 font-serif text-[15px] italic" style={{ color: theme.muted }}>
          {dict.ceremonyClosingWarmth}
        </p>
      </div>

      {sections.includes("programme") && (
        <section data-reveal data-part="section" className={`${styles.sectionFrame} ${styles.paper} mt-12`} style={{ order: orderOf("programme"), backgroundColor: theme.surface }} aria-label={dict.choiceProgram}>
          <h2 className="eyebrow" style={{ color: gold }}>{dict.choiceProgram}</h2>
          <ol className="relative mx-auto mt-8 max-w-xs">
            <span
              aria-hidden
              className={`${motion.timelineLine} absolute inset-y-1 start-1/2 w-px -translate-x-1/2`}
              style={{ background: `${theme.gold}40` }}
            />
            {programme.map((item, i) => (
              <li key={i} className={`${motion.timelineItem} relative py-3.5`}>
                <span aria-hidden className="absolute start-1/2 top-0 -translate-x-1/2 text-[8px]" style={{ color: theme.gold }}>
                  ◆
                </span>
                <span className="block text-xs font-bold tracking-wide" style={{ color: gold }}>
                  <SansDigits text={item.time} />
                </span>
                <span className="mt-1 block font-serif text-lg">{item.label}</span>
                {item.mapsUrl && (
                  <a
                    href={item.mapsUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="mt-1 inline-block text-sm font-semibold underline underline-offset-4"
                    style={{ color: gold }}
                  >
                    {dict.filmDirections}
                  </a>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {sections.includes("location") && venue && (
        <section data-reveal data-part="section" className={`${styles.sectionFrame} ${styles.paper} mt-12`} style={{ order: orderOf("location"), backgroundColor: theme.surface }} aria-label={dict.filmWhere}>
          <h2 className="eyebrow" style={{ color: gold }}>{dict.filmWhere}</h2>
          <p className="mt-4 font-serif text-2xl font-semibold">
            <bdi>{venueName(venue, lang)}</bdi>
          </p>
          <p className="mt-1 text-sm" style={{ color: theme.muted }}>
            <bdi>{venueCity(venue, lang)}</bdi>
          </p>
          {venue.photo && (
            <figure className="relative mx-auto mt-6 aspect-[16/10] overflow-hidden rounded-xl">
              <Image
                src={venue.photo}
                alt={venueName(venue, lang)}
                width={800}
                height={500}
                loading="lazy"
                unoptimized={venue.photo.startsWith("data:")}
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div className="photo-scrim absolute inset-0" aria-hidden />
              <figcaption className="absolute bottom-3 start-3 rounded-full bg-black/45 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur-md">
                {dict.thePlace} · <bdi>{venueName(venue, lang)}</bdi>
              </figcaption>
            </figure>
          )}
          {directions && (
            <p className="mt-6">
              <a
                href={directions}
                target="_blank"
                rel="noreferrer noopener"
                className={`${motion.pressable} pill-action rounded-full border px-6 py-3 text-sm font-bold`}
                style={{ borderColor: `${theme.gold}99`, color: gold }}
              >
                {dict.filmDirections}
              </a>
            </p>
          )}
        </section>
      )}

      {hallMoment && !rich?.hiddenSections?.includes("hall") && (
        <div style={{ order: orderOf("location") + 0.5 }}>{hallMoment}</div>
      )}

      {!venue && (rich?.locationNote || rich?.mapQuery) && !rich?.hiddenSections?.includes("location") && (
        <section data-reveal data-part="section" className={`${styles.sectionFrame} ${styles.paper} mt-12`} style={{ order: orderOf("location"), backgroundColor: theme.surface }} aria-label={dict.filmWhere}>
          <h2 className="eyebrow" style={{ color: gold }}>{dict.filmWhere}</h2>
          <p dir="auto" className="mx-auto mt-4 max-w-sm break-words font-serif text-2xl font-semibold">
            {rich?.locationNote || rich?.mapQuery}
          </p>
          {directions && (
            <p className="mt-6">
              <a href={directions} target="_blank" rel="noreferrer noopener"
                className={`${motion.pressable} pill-action rounded-full border px-6 py-3 text-sm font-bold`}
                style={{ borderColor: `${theme.gold}99`, color: gold }}>
                {dict.filmDirections}
              </a>
            </p>
          )}
        </section>
      )}

      {(rich?.doorsTime || rich?.dress || rich?.parking || rich?.children) && (
        <section data-reveal data-part="section" className={`${styles.sectionFrame} ${styles.paper} mt-12`} style={{ order: 90, backgroundColor: theme.surface }} aria-label={dict.ceremonyDetails}>
          <h2 className="eyebrow" style={{ color: gold }}>{dict.ceremonyDetails}</h2>
          <dl className="mx-auto mt-6 max-w-sm space-y-3 text-start">
            {rich?.doorsTime && (<div className="flex items-baseline justify-between gap-4"><dt className="text-xs font-bold uppercase tracking-wide" style={{ color: gold }}>{dict.filmDoorsTime}</dt><dd dir="auto" className="font-serif text-base"><SansDigits text={rich.doorsTime} /></dd></div>)}
            {rich?.dress && (<div className="flex items-baseline justify-between gap-4"><dt className="text-xs font-bold uppercase tracking-wide" style={{ color: gold }}>{dict.filmDress}</dt><dd dir="auto" className="break-words font-serif text-base">{rich.dress}</dd></div>)}
            {rich?.parking && (<div className="flex items-baseline justify-between gap-4"><dt className="text-xs font-bold uppercase tracking-wide" style={{ color: gold }}>{dict.filmParking}</dt><dd dir="auto" className="break-words font-serif text-base">{rich.parking}</dd></div>)}
            {rich?.children && (<div className="flex items-baseline justify-between gap-4"><dt className="text-xs font-bold uppercase tracking-wide" style={{ color: gold }}>{dict.filmChildren}</dt><dd dir="auto" className="break-words font-serif text-base">{rich.children}</dd></div>)}
          </dl>
        </section>
      )}

      {sections.includes("story") && rich?.story && (
        <section data-reveal data-part="section" className={`${styles.sectionFrame} ${styles.paper} mt-12`} style={{ order: orderOf("story"), backgroundColor: theme.surface }} aria-label={dict.filmOurStory}>
          <h2 className="eyebrow" style={{ color: gold }}>{dict.filmOurStory}</h2>
          <p dir="auto" className="mx-auto mt-5 max-w-sm font-serif text-lg leading-relaxed">
            {rich.story}
          </p>
        </section>
      )}

      {sections.includes("gallery") && (
        <section data-reveal data-part="section" className={`${styles.sectionFrame} ${styles.paper} mt-12`} style={{ order: orderOf("gallery"), backgroundColor: theme.surface }} aria-label={dict.ceremonyMoments}>
          <h2 className="eyebrow" style={{ color: gold }}>{dict.ceremonyMoments}</h2>
          <div className="mt-7 flex snap-x gap-4 overflow-x-auto pb-2">
            {photos.slice(1).map((photo, i) => (
              <figure key={i} className={`${motion.lift} w-52 shrink-0 snap-center`}>
                <Image
                  src={photo.src}
                  alt={photo.caption || event.name}
                  width={448}
                  height={560}
                  loading="lazy"
                  unoptimized={photo.src.startsWith("data:")}
                  data-part="gallery-photo" className={`${styles.archPhoto} aspect-[4/5] w-full object-cover`}
                  style={{ objectPosition: focalObjectPosition(photo) }}
                />
                {photo.caption && (
                  <figcaption className="mt-2 font-serif text-sm italic" style={{ color: theme.muted }}>
                    {photo.caption}
                  </figcaption>
                )}
              </figure>
            ))}
          </div>
        </section>
      )}

      {rich?.musicSrc && !rich?.hiddenSections?.includes("music") && (
        <button
          type="button"
          onClick={toggleMusic}
          aria-label={playing ? dict.filmMusicPause : dict.filmMusicPlay}
          aria-pressed={playing}
          className={`${motion.pressable} pill-action fixed bottom-4 end-4 z-40 rounded-full border px-3.5 py-2 text-sm font-semibold shadow-md`}
          style={{
            borderColor: `${theme.gold}66`,
            color: theme.ink,
            background: theme.surface,
            marginBottom: "env(safe-area-inset-bottom)",
          }}
        >
          <span aria-hidden className={`${styles.eq} ${playing ? styles.eqPlaying : ""}`}>
            <span /><span /><span />
          </span>
          {dict.filmMusic}
        </button>
      )}
    </div>
  );
}
