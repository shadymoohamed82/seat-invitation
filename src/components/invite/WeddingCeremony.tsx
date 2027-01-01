"use client";

/**
 * Wedding ceremony — three worlds, one content spine (Invite35,
 * approved proposal 2026-12-30; study-never-copy):
 *   linen     (arch-ivory)  — daylight linen letter, flap lifts,
 *             instant print / pressed flower, Fraunces/Amiri;
 *   kosha     (garden-dusk) — velvet panels part to string
 *             lights + rose arch, Playfair/Naskh, families equal;
 *   dusk-bank (quiet-line)  — mashrabiya shadow slides aside to
 *             a dusk horizon + lotus, Archivo/Changa, katb→zaffa;
 *   winter    (winter-arch) — seasonal edition, preserved.
 * Journey: sealed object → names/date → families/story →
 * programme (vertical timeline) → place → quiet countdown line
 * → reply → resealed closing. Optional sections exist only when
 * their data does (photo/programme/music/hall/seat/meal/entry
 * are independent opt-ins; absent = no ghost). Facts in Manrope/Plex at AA; display
 * faces carry emotion only; Arabic never letter-spaced.
 * Preview = published: studio/editor mount this same component.
 * Returning guests skip the ritual (remembered open); tapping
 * again while opening skips straight in; reduced-motion is a
 * crossfade to the same final frame. Sticky reply is chrome's;
 * this surface keeps the reply anchor verb in the hero.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { SansDigits } from "@/components/ui";
import { formatEventTime, venueCity, venueLine, venueName } from "@/lib/i18n-client";
import { EVENT_TIME_ZONE, wallTimeToUtcIso } from "@/lib/calendar";
import { eyebrowGold, type Event, type Venue, type VenueTheme } from "@/lib/types";
import {
  ceremonyCalendarUrl,
  ceremonyDirectionsUrl,
  ceremonyOpenedKey,
  ceremonySections,
  weddingWorldFor,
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
import { designThemeFor } from "@/lib/shared/wedding-design";
import { guestCompositionFor } from "@/lib/shared/guest-layout";
import { useReveal } from "./motion/useReveal";
import motion from "./motion/motion.module.css";
import styles from "./wedding-ceremony.module.css";
import WeddingSealedEnvelope, { WORLD_CLASS } from "./WeddingSealedEnvelope";
import { useSealedHeadingFocus } from "./use-sealed-heading-focus";
import {
  CeremonyClosing,
  CeremonyCountdownLine,
  CeremonyDetails,
  CeremonyGifts,
  CeremonyStory,
} from "./WeddingCeremonyDetails";
import { PressedFlower, StringLights, RoseArch, WorldDivider } from "./wedding-worlds";
import { sealInitials } from "@/components/wedding-film/film-sections";
import type { PreviewPart } from "@/lib/shared/invitation-editor";

export interface WeddingCeremonyRich {
  photos?: CeremonyPhoto[];
  programme?: CeremonyProgrammeItem[];
  story?: string;
  families?: string;
  locationNote?: string;
  doorsTime?: string;
  dress?: string;
  parking?: string;
  children?: string;
  gifts?: string;
  mapsUrl?: string | null;
  mapQuery?: string;
  sectionOrder?: import("@/lib/shared/wedding-film").EditorSectionId[];
  hiddenSections?: import("@/lib/shared/wedding-film").EditorSectionId[];
  /** Couple's chosen design id; maps to its Invite35 world. */
  designId?: import("@/lib/shared/wedding-design").WeddingDesignId | null;
  /** Confirmed design identity: theme + shape. Absent = house. */
  design?: GuestDesign | null;
  showCountdown?: boolean;
  showMap?: boolean;
  /** Bundled track the couple chose; absent = silence, no pill. */
  musicSrc?: string | null;
}

export default function WeddingCeremony({
  event, venue, theme: themeProp, guestName, rich, replyHref,
  onOpened, alwaysSealed, hallMoment, onPreviewTap, namesHeadingLevel = 1,
}: {
  event: Event;
  venue: Venue | null | undefined;
  theme: VenueTheme;
  guestName?: string;
  rich?: WeddingCeremonyRich;
  replyHref?: string;
  onOpened?: () => void;
  alwaysSealed?: boolean;
  hallMoment?: ReactNode;
  onPreviewTap?: (part: PreviewPart) => void;
  /** Embedded preview/sample: the page owns its h1, names step down. */
  namesHeadingLevel?: 1 | 2;
}) {
  const NamesHeading = namesHeadingLevel === 2 ? "h2" : "h1";
  const { dict, lang } = useLang();
  const world = weddingWorldFor(rich?.designId, rich?.design);
  const theme = rich?.design
    ? guestDesignThemeFor(rich.design, themeProp)
    : rich?.designId
      ? designThemeFor(rich.designId, themeProp)
      : themeProp;
  const composition = guestCompositionFor(
    rich?.design ?? catalogueGuestDesign(rich?.designId));
  // Fallback voice class; world CSS sets the display face.
  const nameFont = rich?.design
    ? guestDesignNameFontClass(rich.design.shape.nameStyle, lang)
    : "font-script";
  const [state, setState] = useState<"closed" | "opening" | "open">("closed");
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const openedRef = useRef(false);
  const { headingRef, armHeadingFocus } = useSealedHeadingFocus(state);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [instant, setInstant] = useState(false);
  useReveal(rootRef, { instant, deps: [state] });

  const photos = rich?.photos ?? [];
  const programme = rich?.programme ?? [];
  const date = new Date(event.date);
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const gold = eyebrowGold({ ...theme, bg: theme.surface });
  const sections = ceremonySections(
    {
      photoCount: photos.length,
      programmeCount: programme.length,
      hasVenue: venue != null,
      hasLocationNote: Boolean(rich?.locationNote?.trim() || rich?.mapQuery?.trim()),
      hasDetails: Boolean(rich?.doorsTime || rich?.dress || rich?.parking || rich?.children),
      hasGifts: Boolean(rich?.gifts?.trim()),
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
      } catch { /* private mode: opening replays next visit */ }
    }
    onOpened?.();
  };

  // Returning guest: shortened to nothing — land on names/date.
  useEffect(() => {
    if (alwaysSealed) return;
    try {
      if (window.localStorage.getItem(ceremonyOpenedKey(event.id))) {
        setInstant(true);
        setState("open");
        markOpened();
      }
    } catch { /* storage unavailable: sealed object stands */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id]);

  const open = () => {
    // Tap again while the ritual plays = skip straight in.
    if (state === "opening") { setState("open"); return; }
    if (state !== "closed") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setState(reduced ? "open" : "opening");
    if (!reduced) setTimeout(() => setState("open"), OPENING_MS);
    markOpened();
    armHeadingFocus();
    // Silence by default: opening is not consent to music; the
    // pill below visibly invites the tap that is.
  };

  const toggleMusic = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) { audio.pause(); setPlaying(false); }
    else {
      audio.volume = 0.55;
      audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  const tap = (part: PreviewPart, label: string) => onPreviewTap
    ? { onClick: (e: React.MouseEvent) => { e.preventDefault(); onPreviewTap(part); },
        role: "button" as const, tabIndex: 0, "aria-label": label,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPreviewTap(part); }
        } }
    : {};

  const winter = rich?.designId === "winter-arch" || world === "winter";
  const dusk = world === "dusk-bank";
  const vars = {
    "--w-ground": theme.bg,
    "--w-surface": theme.surface,
    "--w-ink": theme.ink,
    "--w-muted": theme.muted,
    "--w-accent": theme.gold,
    "--w-accent-text": gold,
    "--w-rose": theme.burgundy,
    "--w-line": `${theme.gold}59`,
    "--ceremony-gold": theme.gold,
    "--ceremony-line": `${theme.gold}73`,
    "--ceremony-seal-bg": theme.surface,
    color: theme.ink,
  } as React.CSSProperties;
  const worldClass = `${styles.world} ${WORLD_CLASS[world]} ${winter ? styles.winter : ""}`;

  if (state !== "open") {
    return (
      <WeddingSealedEnvelope
        cover={photos[0]}
        world={world}
        opening={state === "opening"}
        theme={theme}
        gold={gold}
        nameFont={nameFont}
        eventName={event.name}
        date={date}
        locale={locale}
        guestName={guestName}
        dict={dict}
        vars={vars}
        layout={composition?.layout}
        designId={rich?.designId}
        seal={rich?.design?.shape.seal}
        motif={rich?.design?.shape.motif}
        musicSrc={rich?.musicSrc}
        audioRef={audioRef}
        onOpen={open}
      />
    );
  }

  const hero = photos[0];
  const align = dusk ? "items-start text-start" : "items-center text-center";
  return (
    <div ref={rootRef} data-wedding-ceremony data-world={world}
      data-design={rich?.designId ?? undefined}
      data-seal={rich?.design?.shape.seal ?? undefined}
      data-motif={rich?.design?.shape.motif ?? undefined}
      data-layout={composition?.layout ?? undefined}
      className={`${worldClass} ${instant ? "" : styles.reveal} mx-auto flex w-full max-w-[30rem] flex-col`}
      style={vars}>
      {rich?.musicSrc && <audio ref={audioRef} src={rich.musicSrc} preload="none" loop />}

      {/* Hero: the names are the one distinct element. */}
      <div data-part="hero"
        className={`${motion.stagger} ${styles.heroCard} ${styles.paper} ${styles.innerFrame} flex flex-col px-6 pb-6 pt-6 ${align}`}
        style={{ borderColor: `${theme.gold}59`, backgroundColor: theme.surface,
          boxShadow: "0 18px 44px -28px rgba(40,30,18,.45)" }}>
        {world === "kosha" && (<>
          <StringLights className={styles.stringLights} />
          <RoseArch className={styles.roseArch} />
        </>)}
        {winter && (<>
          <span aria-hidden className={`${styles.candleGlow} ${styles.heroGlow}`} />
          <span aria-hidden className={`${styles.sparkles} absolute inset-x-0 top-0 h-56`} />
        </>)}
        {world === "linen" && (
          <PressedFlower className={`${styles.pressedFlower} absolute end-5 top-5 opacity-90`} />
        )}
        <span aria-hidden data-part="hero-seal" className={`${styles.heroSeal} relative z-[2] ${dusk ? "mx-0" : ""}`}>
          <span className={`${styles.sealInitials} font-serif text-lg font-bold`}>
            {sealInitials(event.name)}
          </span>
        </span>
        <p data-part="eyebrow" className={`${styles.eyebrowRow} relative z-[2] mt-4`} style={{ color: gold }}>
          <span aria-hidden className={styles.eyebrowLine} />
          <span className="eyebrow">{dict.cordiallyInvited}</span>
          <span aria-hidden className={styles.eyebrowLine} />
        </p>
        {rich?.families && (onPreviewTap ? (
          <button type="button" onClick={() => onPreviewTap("families")}
            aria-label={dict.designEditFamilies} dir="auto" data-part="families"
            className={`${styles.factText} relative z-[2] mt-5 flex min-h-11 w-full max-w-sm cursor-pointer items-center break-words focus-visible:outline-2 focus-visible:outline-offset-2 ${dusk ? "justify-start" : "mx-auto justify-center"}`}
            style={{ color: theme.muted, outlineColor: theme.gold }}>
            {rich.families}
          </button>
        ) : (
          <p dir="auto" data-part="families"
            className={`${styles.factText} relative z-[2] mt-5 max-w-sm break-words ${dusk ? "" : "mx-auto"}`}
            style={{ color: theme.muted }}>
            {rich.families}
          </p>
        ))}
        {onPreviewTap ? (
          <button type="button" ref={(el) => { headingRef.current = el; }}
            onClick={() => onPreviewTap("names")} aria-label={dict.designEditNames}
            dir="auto" data-part="names"
            className={`${styles.names} ${nameFont} relative z-[2] mt-5 block w-full cursor-pointer break-words`}>
            <SansDigits text={event.name} />
          </button>
        ) : (
          <NamesHeading ref={(el) => { headingRef.current = el; }} tabIndex={-1} dir="auto"
            data-part="names"
            className={`${styles.names} ${nameFont} relative z-[2] mt-5 max-w-full break-words`}>
            <SansDigits text={event.name} />
          </NamesHeading>
        )}
        <span data-part="divider" className="relative z-[2] mt-6">
          <WorldDivider world={world} />
        </span>
        {guestName && (
          <p data-addressee dir="auto" className="relative z-[2] mt-5 max-w-full break-words text-lg font-bold">
            {dict.ceremonyForGuest.replace("{name}", guestName)}
          </p>
        )}
        {event.inviteText && (onPreviewTap ? (
          <button type="button" onClick={() => onPreviewTap("inviteText")}
            aria-label={dict.designEditInviteText} dir="auto" data-part="invite-text"
            className={`${styles.factText} relative z-[2] mt-5 flex min-h-11 w-full max-w-sm cursor-pointer items-center break-words focus-visible:outline-2 focus-visible:outline-offset-2 ${dusk ? "justify-start" : "mx-auto justify-center"}`}
            style={{ color: theme.muted, outlineColor: theme.gold }}>
            {event.inviteText}
          </button>
        ) : (
          <p dir="auto" data-part="invite-text"
            className={`${styles.factText} relative z-[2] mt-5 max-w-sm break-words ${dusk ? "" : "mx-auto"}`}
            style={{ color: theme.muted }}>
            {event.inviteText}
          </p>
        ))}
        <div data-part="date-block" {...tap("countdown", dict.designEditCountdown)}
          className={`relative z-[2] mt-7 ${onPreviewTap ? "cursor-pointer" : ""}`}>
          <p className={styles.dateBold}>
            <bdi>{date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })}</bdi>
            {" · "}
            <span dir="ltr">{formatEventTime(date, lang)}</span>
          </p>
          {venue && (
            <p className={`${styles.venueLine} mt-1`} style={{ color: theme.muted }}>
              <bdi>{venueLine(venue, lang)}</bdi>
            </p>
          )}
        </div>
        {replyHref && (
          <a href={replyHref} data-reply-verb
            className={`${motion.pressable} ${styles.replyVerb} relative z-[2] mt-6 flex w-full items-center justify-center`}>
            {dict.invitationReplyVerb}
          </a>
        )}
        {sections.includes("countdown") && (
          <div {...tap("countdown", dict.designEditCountdown)}
            className={`relative z-[2] mt-6 ${onPreviewTap ? "cursor-pointer" : ""}`}>
            <CeremonyCountdownLine eventDate={event.date} dict={dict} lang={lang} />
            {calendar && (
              <p className="mt-3">
                <a href={calendar} target="_blank" rel="noreferrer noopener"
                  className={`${motion.pressable} inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4`}
                  style={{ color: gold }}>
                  {dict.addToCalendarGoogle}
                </a>
              </p>
            )}
          </div>
        )}
        {/* Photo after facts + reply: never buried, never burying. */}
        {hero && (
          <figure data-part="photo" {...tap("photo", dict.designEditPhoto)}
            className={`relative z-[2] mt-9 ${onPreviewTap ? "cursor-pointer" : ""} ${dusk ? "" : "mx-auto"}`}>
            {world === "linen" ? (
              <span className={`${styles.instantPrint} block w-52 max-w-full`}>
                <Image src={hero.src} alt={hero.caption || event.name}
                  width={640} height={640} unoptimized={hero.src.startsWith("data:")}
                  className="aspect-square w-full object-cover"
                  style={{ objectPosition: focalObjectPosition(hero) }} />
              </span>
            ) : (
              <Image src={hero.src} alt={hero.caption || event.name}
                width={640} height={800} unoptimized={hero.src.startsWith("data:")}
                className={`${styles.archPhoto} aspect-[4/5] w-52 max-w-full object-cover`}
                style={{ objectPosition: focalObjectPosition(hero) }} />
            )}
            {hero.caption && (
              <figcaption className="mt-3 text-sm font-semibold" style={{ color: theme.muted }}>
                {hero.caption}
              </figcaption>
            )}
          </figure>
        )}
      </div>

      {sections.includes("programme") && (
        <section data-reveal data-part="section" data-chapter="programme"
          className={`${styles.sectionFrame} ${styles.paper} mt-6 ${onPreviewTap ? "cursor-pointer" : ""}`}
          style={{ order: orderOf("programme"), backgroundColor: theme.surface }}
          aria-label={onPreviewTap ? dict.designEditProgramme : dict.worldProgrammeTitle}
          {...tap("programme", dict.designEditProgramme)}>
          <h2 className={styles.chapterTitle}>{dict.worldProgrammeTitle}</h2>
          <ol className={`${styles.timeline} mt-7`}>
            {programme.map((item, i) => (
              <li key={i} className={styles.timelineItem}>
                <span className={styles.timelineTime}>{item.time?.trim() ? <SansDigits text={item.time} /> : null}</span>
                <span aria-hidden className={styles.timelineDot} />
                <span className={styles.timelineLabel}>
                  <span dir="auto" className="break-words">{item.label}</span>
                  {item.mapsUrl && (
                    <a href={item.mapsUrl} target="_blank" rel="noreferrer noopener"
                      className="ms-3 inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4"
                      style={{ color: gold }}>
                      {dict.filmDirections}
                    </a>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {sections.includes("location") && venue && (
        <section data-reveal data-part="section" data-chapter="location"
          className={`${styles.sectionFrame} ${styles.paper} mt-6 ${onPreviewTap ? "cursor-pointer" : ""}`}
          style={{ order: orderOf("location"), backgroundColor: theme.surface }}
          aria-label={onPreviewTap ? dict.designEditPlace : dict.worldLocationTitle}
          {...tap("location", dict.designEditPlace)}>
          <h2 className={styles.chapterTitle}>{dict.worldLocationTitle}</h2>
          <p className="relative z-[2] mt-4 text-2xl font-bold">
            <bdi>{venueName(venue, lang)}</bdi>
          </p>
          <p className={`${styles.factText} relative z-[2] mt-1`} style={{ color: theme.muted }}>
            <bdi>{venueCity(venue, lang)}</bdi>
          </p>
          {venue.photo && (
            <figure className="relative z-[2] mx-auto mt-6 aspect-[16/10] max-w-md overflow-hidden rounded-xl">
              <Image src={venue.photo} alt={venueName(venue, lang)} width={768} height={480}
                loading="lazy" unoptimized={venue.photo.startsWith("data:")}
                className="absolute inset-0 h-full w-full object-cover" />
              <div className="photo-scrim absolute inset-0" aria-hidden />
              <figcaption className="absolute bottom-3 start-3 rounded-full bg-black/45 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur-md">
                {dict.thePlace} · <bdi>{venueName(venue, lang)}</bdi>
              </figcaption>
            </figure>
          )}
          {directions && (
            <p className="relative z-[2] mt-6">
              <a href={directions} target="_blank" rel="noreferrer noopener"
                className={`${motion.pressable} btn-secondary inline-flex min-h-11 items-center rounded-full border px-6 py-3 text-sm font-bold`}
                style={{ borderColor: `${theme.gold}99`, color: gold }}>
                {dict.filmDirections}
              </a>
            </p>
          )}
        </section>
      )}

      {hallMoment && !rich?.hiddenSections?.includes("hall") && (
        <div style={{ order: orderOf("location") + 0.5 }}>{hallMoment}</div>
      )}

      {!venue && sections.includes("location") && (rich?.locationNote || rich?.mapQuery) && (
        <section data-reveal data-part="section" data-chapter="location"
          className={`${styles.sectionFrame} ${styles.paper} mt-6 ${onPreviewTap ? "cursor-pointer" : ""}`}
          style={{ order: orderOf("location"), backgroundColor: theme.surface }}
          aria-label={onPreviewTap ? dict.designEditPlace : dict.worldLocationTitle}
          {...tap("location", dict.designEditPlace)}>
          <h2 className={styles.chapterTitle}>{dict.worldLocationTitle}</h2>
          <p dir="auto" className="relative z-[2] mx-auto mt-4 max-w-sm break-words text-2xl font-bold">
            {rich?.locationNote || rich?.mapQuery}
          </p>
          {directions && (
            <p className="relative z-[2] mt-6">
              <a href={directions} target="_blank" rel="noreferrer noopener"
                className={`${motion.pressable} btn-secondary inline-flex min-h-11 items-center rounded-full border px-6 py-3 text-sm font-bold`}
                style={{ borderColor: `${theme.gold}99`, color: gold }}>
                {dict.filmDirections}
              </a>
            </p>
          )}
        </section>
      )}

      {sections.includes("details") && (
        <CeremonyDetails rich={rich} theme={theme} gold={gold} dict={dict} lang={lang}
          order={orderOf("details")}
          tapProps={onPreviewTap ? tap("details", dict.editorSectionDetails) : undefined} />
      )}
      {sections.includes("gifts") && rich?.gifts && (
        <CeremonyGifts gifts={rich.gifts} order={orderOf("gifts")} theme={theme}
          dict={dict}
          tapProps={onPreviewTap ? tap("gifts", dict.editorSectionGifts) : undefined} />
      )}
      {sections.includes("story") && rich?.story && (
        <CeremonyStory story={rich.story} order={orderOf("story")} theme={theme}
          gold={gold} dict={dict} preview={Boolean(onPreviewTap)}
          tapProps={tap("story", dict.designEditStory)} />
      )}

      {sections.includes("gallery") && (
        <section data-reveal data-part="section" data-chapter="gallery"
          className={`${styles.sectionFrame} ${styles.paper} mt-6 ${onPreviewTap ? "cursor-pointer" : ""}`}
          style={{ order: orderOf("gallery"), backgroundColor: theme.surface }}
          aria-label={onPreviewTap ? dict.designEditPhoto : dict.ceremonyMoments}
          {...tap("photo", dict.designEditPhoto)}>
          <h2 className={styles.chapterTitle}>{dict.ceremonyMoments}</h2>
          <div className="relative z-[2] mt-7 flex snap-x gap-4 overflow-x-auto pb-2">
            {photos.slice(1).map((photo, i) => (
              <figure key={i} className={`${motion.lift} w-44 shrink-0 snap-center`}>
                {world === "linen" ? (
                  <span className={`${styles.instantPrint} block`} style={{ transform: `rotate(${i % 2 ? 2 : -2}deg)` }}>
                    <Image src={photo.src} alt={photo.caption || event.name}
                      width={640} height={640} loading="lazy"
                      unoptimized={photo.src.startsWith("data:")}
                      data-part="gallery-photo" className="aspect-square w-full object-cover"
                      style={{ objectPosition: focalObjectPosition(photo) }} />
                  </span>
                ) : (
                  <Image src={photo.src} alt={photo.caption || event.name}
                    width={640} height={800} loading="lazy"
                    unoptimized={photo.src.startsWith("data:")}
                    data-part="gallery-photo"
                    className={`${styles.archPhoto} aspect-[4/5] w-full object-cover`}
                    style={{ objectPosition: focalObjectPosition(photo) }} />
                )}
                {photo.caption && (
                  <figcaption className="mt-2 text-sm font-semibold" style={{ color: theme.muted }}>
                    {photo.caption}
                  </figcaption>
                )}
              </figure>
            ))}
          </div>
        </section>
      )}

      <CeremonyClosing world={world} eventName={event.name} dict={dict} theme={theme} />

      {rich?.musicSrc && !rich?.hiddenSections?.includes("music") && (
        <button type="button"
          onClick={onPreviewTap ? () => onPreviewTap("music") : toggleMusic}
          aria-label={onPreviewTap ? dict.designEditMusic : playing ? dict.filmMusicPause : dict.filmMusicPlay}
          aria-pressed={onPreviewTap ? undefined : playing}
          className={`${motion.pressable} btn-secondary fixed bottom-4 end-4 z-40 inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-semibold shadow-md`}
          style={{ borderColor: `${theme.gold}66`, color: theme.ink,
            background: theme.surface, marginBottom: "env(safe-area-inset-bottom)" }}>
          <span aria-hidden className={`${styles.eq} ${playing ? styles.eqPlaying : ""}`}>
            <span /><span /><span />
          </span>
          {playing ? dict.filmMusicPause : dict.filmMusicPlay}
        </button>
      )}
    </div>
  );
}
