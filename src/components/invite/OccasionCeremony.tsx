"use client";

/* Occasion ceremony — guest opening per occasion (Invite35 worlds;
   sections exist only when their data does; return visits skip). */
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { SansDigits } from "@/components/ui";
import { DEMO_EVENT_ID_UI, formatDaysToGo, formatEventTime, venueCity, venueLine, venueName } from "@/lib/i18n-client";
import { EVENT_TIME_ZONE, wallTimeToUtcIso } from "@/lib/calendar";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import { worldComposition } from "@/lib/shared/world-composition";
import type { Event, Venue } from "@/lib/types";
import { countdownParts } from "@/components/wedding-film/film-sections";
import {
  ceremonyCalendarUrl,
  ceremonyDirectionsUrl,
  ceremonyOpenedKey,
  formatCeremonyDate,
  type CeremonyPhoto,
  type CeremonyProgrammeItem,
} from "./ceremony-logic";
import {
  ceremonyTickDelayMs,
  daysUntil,
  isLaunchOccasion,
  nameFitTier,
  occasionCeremonyConfig,
  occasionSections,
  type OccasionCeremonyKey,
} from "./occasion-ceremony-logic";
import OccasionMotif, { CardVeil, OccasionClosedObject, OccasionScene } from "./OccasionMotif";
import OccasionCeremonySections from "./OccasionCeremonySections";
import { guestLifecycleCopyKeys, guestLifecycleView } from "@/lib/shared/guest-lifecycle";
import LifecycleNotice from "./LifecycleNotice";
import styles from "./occasion-ceremony.module.css";
import worldStyles from "./occasion-worlds.module.css";
import motion from "./motion/motion.module.css";
import { useReveal } from "./motion/useReveal";
import { useSealedHeadingFocus } from "./use-sealed-heading-focus";
import { focalObjectPosition } from "@/lib/shared/photo-focal";
import type { PreviewPart } from "@/lib/shared/invitation-editor";
import { occasionPaletteForDesign, type GuestDesign } from "@/lib/shared/guest-design";
import { guestCompositionFor } from "@/lib/shared/guest-layout";
import pattern from "./pattern-layout.module.css";

export interface OccasionCeremonyRich {
  photos?: CeremonyPhoto[];
  programme?: CeremonyProgrammeItem[];
  mapsUrl?: string | null;
  mapQuery?: string;
  locationNote?: string;
  hiddenSections?: import("@/lib/shared/wedding-film").EditorSectionId[];
  sectionOrder?: import("@/lib/shared/wedding-film").EditorSectionId[];
  showCountdown?: boolean;
  showMap?: boolean;
  /** Track the host chose; absent = silence, no pill. */
  musicSrc?: string | null;
  /** Confirmed design; absent = world palette. */
  design?: GuestDesign | null;
  /** Invite35 restored chapters — host words via the feed;
   *  absent = nothing renders. */
  story?: string;
  families?: string;
  dress?: string;
  parking?: string;
  children?: string;
  doorsTime?: string;
  gifts?: string;
}
const CARD_CLASS: Record<OccasionCeremonyKey, string> = {
  engagement: styles.ribbonCard,
  "katb-kitab": styles.curtainCard,
  henna: styles.patternCard,
  birthday: styles.tierCard,
  graduation: styles.certificateCard,
  "baby-shower": styles.cloudCard,
};
export default function OccasionCeremony({
  event,
  venue,
  guestName,
  rich,
  replyHref,
  onOpened,
  alwaysSealed,
  startOpen = false,
  onPreviewTap,
  onReplyClick,
  namesHeadingLevel = 1,
}: {
  event: Event;
  venue: Venue | null | undefined;
  guestName?: string;
  rich?: OccasionCeremonyRich;
  replyHref?: string;
  onOpened?: () => void;
  /** Sample only: always starts closed. */
  alwaysSealed?: boolean;
  /** Editor preview only: start opened. */
  startOpen?: boolean;
  /** Editor preview only: tap-to-edit. */
  onPreviewTap?: (part: PreviewPart) => void;
  /** Embedded preview/sample: the page owns its h1, names step down. */
  namesHeadingLevel?: 1 | 2;
  /** Sample/studio: reply verb inside the world (see wedding). */
  onReplyClick?: () => void;
}) {
  const NamesHeading = namesHeadingLevel === 2 ? "h2" : "h1";
  const { dict, lang } = useLang();
  const [state, setState] = useState<"closed" | "opening" | "open">(startOpen ? "open" : "closed");
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [instant, setInstant] = useState(false);
  const openedRef = useRef(false);
  const { headingRef, armHeadingFocus } = useSealedHeadingFocus(state);
  const openingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // No setState after unmount if the guest leaves mid-opening.
  useEffect(() => () => {
    if (openingTimer.current) clearTimeout(openingTimer.current);
  }, []);

  const occasion = event.eventType as OccasionCeremonyKey;
  const config = occasionCeremonyConfig(occasion);
  const world = OCCASION_WORLDS[occasion];
  const photos = rich?.photos ?? [];
  const programme = rich?.programme ?? [];
  const date = new Date(event.date);
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const hidden = new Set(rich?.hiddenSections ?? []);
  if (rich?.showCountdown === false) hidden.add("countdown");
  if (rich?.showMap === false) hidden.add("location");
  // Editor parity: removed gallery = no photos, removed
  // music = silence; host section order rules below the card.
  const galleryHidden = hidden.has("gallery");
  const musicHidden = hidden.has("music");
  const sections = occasionSections(occasion, {
    photoCount: galleryHidden ? 0 : photos.length,
    programmeCount: programme.length,
    hasVenue: venue != null,
    countdownLive: date.getTime() > now.getTime(),
    hasPlace: Boolean(rich?.mapsUrl || rich?.mapQuery || rich?.locationNote),
    hasStory: Boolean(rich?.story?.trim()),
    hasDetails: Boolean(
      rich?.doorsTime || rich?.dress || rich?.parking || rich?.children,
    ),
    hasGifts: Boolean(rich?.gifts?.trim()),
  }, {
    sectionOrder: rich?.sectionOrder ?? [],
    hiddenSections: [...hidden],
  });
  const directions = ceremonyDirectionsUrl({
    mapsUrl: rich?.mapsUrl,
    mapQuery: rich?.mapQuery,
    venueId: venue?.id ?? null,
    venueName: venue ? venueName(venue, lang) : null,
    venueCity: venue ? venueCity(venue, lang) : null,
  });
  const calendar = ceremonyCalendarUrl({
    name: event.name,
    startUtcIso: wallTimeToUtcIso(event.date, EVENT_TIME_ZONE),
    location: venue ? venueLine(venue, lang) : null,
  });

  // Lifecycle: a finished occasion opens as a memory, not an
  // invitation — reply verb gone once replies have closed.
  const lifecycle = guestLifecycleView({
    date: event.date,
    eventType: event.eventType,
    exempt: event.id === DEMO_EVENT_ID_UI,
    now,
  });
  const lifecycleNotice = lifecycle.repliesOpen ? null : lifecycle.notice;

  // S3 step 4: a confirmed design dresses the occasion card;
  // the ritual object and world composition stay the occasion's.
  const palette = rich?.design
    ? occasionPaletteForDesign(rich.design)
    : null;
  // S6: pattern recomposes around the occasion's ritual object.
  const composition = guestCompositionFor(rich?.design);
  const muted = palette?.muted ?? config.mutedText ?? world.palette.muted;
  const vars = {
    "--occ-ground": palette?.ground ?? world.palette.ground,
    "--occ-ink": palette?.ink ?? world.palette.ink,
    "--occ-muted": muted,
    "--occ-accent": palette?.accent ?? world.palette.accent,
    "--occ-accent-text": palette?.accentText ?? config.accentText,
    "--occ-soft": palette?.soft ?? world.palette.soft,
  } as React.CSSProperties;
  const accentText = palette?.accentText ?? config.accentText;
  // Invite35: launch occasions are material worlds; the sheet,
  // hero silhouette and name voice come from the world module.
  const launch = isLaunchOccasion(occasion);
  const worldClass = launch
    ? `${worldStyles.world} ${worldStyles.facts} ${{
        engagement: worldStyles.worldEngagement,
        birthday: worldStyles.worldBirthday,
        graduation: worldStyles.worldGraduation,
      }[occasion as "engagement" | "birthday" | "graduation"]}`
    : "";
  // On the sunset field the hero words are cream (AA on the
  // deepest stop); the ticket/chapters keep the ink accent.
  const onSunset = launch && occasion === "birthday" && !palette;
  const heroAccent = onSunset ? "#FFF8EC" : accentText;
  const heroMuted = onSunset ? "#FFE9D6" : muted;
  const alignClass = occasion === "birthday" || (!launch && config.align === "start") ? "text-start" : "text-center";
  const nameClass = rich?.design
    ? rich.design.shape.nameStyle === "script"
      ? styles.nameScript
      : rich.design.shape.nameStyle === "modern"
        ? styles.nameModern
        : styles.nameSerif
    : occasion === "engagement"
      ? `${worldStyles.nameRose} ${worldStyles.nameFit}`
      : occasion === "birthday"
        ? `${worldStyles.namePoster} ${worldStyles.nameFit}`
        : occasion === "graduation"
          ? `${worldStyles.nameCrest} ${worldStyles.nameFit}`
          : config.nameVoice === "modern"
            ? styles.nameModern
            : config.nameVoice === "display"
              ? styles.nameDisplay
              : styles.nameSerif;
  // Long names shrink by tier and wrap by word — never mid-word.
  const fitClass = launch && !rich?.design
    ? { name: "", nameLong: worldStyles.nameLong, nameVeryLong: worldStyles.nameVeryLong }[nameFitTier(event.name)]
    : "";
  const nameWrap = launch ? "" : "break-words";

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
  useEffect(() => {
    if (alwaysSealed) return;
    try {
      if (window.localStorage.getItem(ceremonyOpenedKey(event.id))) {
        setInstant(true);
        setState("open");
        markOpened();
      }
    } catch {
      /* storage unavailable: the closed invitation stands */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id]);

  // One wake at the next instant `now` changes the render
  // (ceremonyTickDelayMs); hidden tabs pause, refresh on return.
  useEffect(() => {
    if (state !== "open") return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = () => {
      setNow(new Date());
      const delay = ceremonyTickDelayMs(config.countdown, event.date, Date.now());
      if (delay !== null && !document.hidden) timer = setTimeout(tick, delay);
    };
    const onVisibility = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (!document.hidden) tick();
    };
    tick();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [state, config.countdown, event.date]);

  const open = () => {
    if (state !== "closed") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setState(reduced ? "open" : "opening");
    if (!reduced) {
      const motionMs = worldComposition(occasion)?.opening.motionMs ?? 560;
      openingTimer.current = setTimeout(() => setState("open"), motionMs);
    }
    markOpened();
    armHeadingFocus();
    // Detail30 (Lane E S1): silence by default — see WeddingCeremony.
  };
  const toggleMusic = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.volume = 0.55;
      audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  useReveal(rootRef, { instant, deps: [state] });

  const dateLine = formatCeremonyDate(date, locale);
  const audio = rich?.musicSrc && !musicHidden ? (
    <audio ref={audioRef} src={rich.musicSrc} preload="none" loop />
  ) : null;

  if (state !== "open") {
    // Closed-object words, arranged per world in OccasionMotif.
    const eyebrow = (
      <span className="eyebrow" style={{ color: heroAccent }}>
        {dict[config.eyebrowKey]}
      </span>
    );
    const names = (
      <span dir="auto" data-part="names" className={`${nameClass} ${fitClass} ${nameWrap}`}>
        <SansDigits text={event.name} />
      </span>
    );
    const sealedLine = (
      <span className="text-sm font-semibold" style={{ color: heroMuted }}>
        {lifecycleNotice
          ? dict[guestLifecycleCopyKeys(lifecycleNotice).title]
          : dict[config.sealedKey]}
      </span>
    );
    const addressee = guestName ? (
      <span data-sealed-addressee dir="auto" className={`break-words text-lg font-semibold ${launch ? "" : "font-serif"}`}>
        {dict.ceremonyForGuest.replace("{name}", guestName)}
      </span>
    ) : null;
    const tapLabel = dict[worldComposition(occasion)?.tapVerbKey ?? "filmTapToOpen"];
    const tapPill = (
      <span
        className="flex min-h-14 w-full items-center justify-center border px-7 py-3 text-base font-extrabold"
        style={{ background: config.accentText, borderColor: "transparent", color: config.onAccentText, borderRadius: occasion === "graduation" ? 6 : 999 }}
      >
        {tapLabel}
      </span>
    );
    const dateWords = (
      <span className="text-base font-extrabold">
        <bdi>{dateLine}</bdi>
      </span>
    );

    const closedObject = (
      <OccasionClosedObject occasion={occasion} accentText={heroAccent}
        muted={muted} eyebrow={eyebrow} names={names} dateWords={dateWords}
        sealedLine={sealedLine} addressee={addressee} tapPill={tapPill} />
    );

    return (
      <div className={`${pattern.root} ${worldClass} mx-auto w-full max-w-[30rem]`} data-layout={composition?.layout ?? undefined} data-design={palette ? "" : undefined} style={vars}>
        {audio}
        <button
          type="button"
          data-occasion-sealed={occasion}
          data-part="card"
          onClick={open}
          // No aria-label: accessible name = visible text (label-in-name, P1-C).
          className={`${styles.card} ${CARD_CLASS[occasion]} ${launch ? worldStyles.heroCard : ""} ${state === "opening" ? styles.opening : ""} w-full ${alignClass}`}
        >
          <CardVeil occasion={occasion} />
          {closedObject}
          {occasion === "henna" && <div aria-hidden className={styles.patternBand} />}
        </button>
      </div>
    );
  }

  const hero = galleryHidden ? undefined : photos[0];
  const parts = config.countdown === "full" ? countdownParts(event.date, now) : null;
  const quietDays = config.countdown === "quiet-days" ? daysUntil(event.date, now) : null;
  const countShape = occasion === "birthday" || occasion === "engagement"
    ? styles.countRound
    : occasion === "graduation" ? styles.countFrame : styles.countSoft;

  return (
    <div
      ref={rootRef}
      data-occasion-ceremony={occasion}
      data-layout={composition?.layout ?? undefined}
      data-design={palette ? "" : undefined}
      className={`${pattern.root} ${worldClass} ${instant ? "" : styles.reveal} mx-auto w-full max-w-[30rem] ${alignClass}`}
      style={launch ? vars : { ...vars, color: palette?.ink ?? world.palette.ink }}
    >
      {audio}
      <div data-part="card" className={`${styles.card} ${CARD_CLASS[occasion]} ${launch ? worldStyles.heroCard : ""}`}>
        <CardVeil occasion={occasion} />
        {launch && <OccasionScene occasion={occasion} />}
        <div className="relative z-[1] px-6 pb-6 pt-6">
          {!launch && (
            <span data-part="motif" style={{ color: heroAccent }} className={`block w-16 ${config.align !== "start" ? "mx-auto" : ""}`}>
              <OccasionMotif occasion={occasion} />
            </span>
          )}
          <p className="eyebrow mt-4" style={{ color: heroAccent }}>
            {dict[config.eyebrowKey]}
          </p>
          {onPreviewTap ? (
            <button type="button" ref={(el) => { headingRef.current = el; }} onClick={() => onPreviewTap("names")} aria-label={dict.designEditNames}
              dir="auto" data-part="names" className={`${nameClass} ${fitClass} mt-4 block w-full cursor-pointer ${nameWrap} ${alignClass}`}>
              <SansDigits text={event.name} />
            </button>
          ) : (
            <NamesHeading ref={(el) => { headingRef.current = el; }} tabIndex={-1} dir="auto" data-part="names" className={`${nameClass} ${fitClass} mt-4 ${nameWrap}`}>
              <SansDigits text={event.name} />
            </NamesHeading>
          )}
          {rich?.families && (
            <p dir="auto" data-part="families" className="mx-auto mt-5 max-w-sm break-words text-[15px] font-semibold leading-relaxed" style={{ color: heroMuted }}>
              {rich.families}
            </p>
          )}
          {guestName && (
            <p data-addressee dir="auto" className={`mt-5 break-words text-lg font-bold ${launch ? "" : "font-serif"}`}>
              {dict.ceremonyForGuest.replace("{name}", guestName)}
            </p>
          )}
          {event.inviteText && (
            <p
              dir="auto"
              className={`mt-5 max-w-sm break-words text-[17px] leading-relaxed ${launch ? "" : "font-serif italic"} ${alignClass === "text-center" ? "mx-auto" : ""}`}
              style={{ color: heroMuted }}
            >
              {event.inviteText}
            </p>
          )}
          {/* Date: each world sets it in its own furniture —
              warm ticket, lavender plaque, quiet arch line. The
              quiet countdown rides inside the same furniture. */}
          <div className={launch && occasion === "graduation" && !palette ? `${styles.dateStamp} mt-6` : "mt-6"}>
            <p className="text-xl font-extrabold leading-snug text-balance">
              <bdi>{dateLine}</bdi>
            </p>
            <p className="mt-1 text-[15px] font-semibold" style={{ color: launch && !palette && occasion !== "engagement" ? "inherit" : accentText }}>
              <span dir="ltr">{formatEventTime(date, lang)}</span>
              {venue && (
                <>
                  {" · "}
                  <bdi>{venueLine(venue, lang)}</bdi>
                </>
              )}
            </p>
          </div>

          {launch && sections.includes("countdown") && parts && (
            <p
              data-quiet-countdown
              className={`${worldStyles.countTiles} mt-6 ${alignClass === "text-start" ? worldStyles.countTilesStart : ""}`}
              {...(onPreviewTap
                ? { onClick: () => onPreviewTap("countdown"), role: "button" as const, tabIndex: 0, "aria-label": dict.designEditCountdown }
                : { role: "timer" as const, "aria-label": formatDaysToGo(parts.days, lang) })}
            >
              {([[parts.days, dict.filmCountdownDays],
                 [parts.hours, dict.filmCountdownHours],
                 [parts.minutes, dict.filmCountdownMinutes]] as Array<[number, string]>).map(([value, label]) => (
                <span key={label} className={worldStyles.countTile}>
                  <b><SansDigits text={String(value).padStart(2, "0")} /></b>
                  <span>{label}</span>
                </span>
              ))}
            </p>
          )}
          {!launch && sections.includes("countdown") && parts && (
            <div
              {...(onPreviewTap ? { onClick: () => onPreviewTap("countdown"), role: "button" as const, tabIndex: 0, "aria-label": dict.designEditCountdown,
                onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPreviewTap("countdown"); } } } : {})}
              className={`mt-8 flex gap-3 ${config.align === "start" ? "justify-start" : "justify-center"}`}
              role="timer"
              aria-label={formatDaysToGo(parts.days, lang)}
            >
              {[
                { value: parts.days, label: dict.filmCountdownDays },
                { value: parts.hours, label: dict.filmCountdownHours },
                { value: parts.minutes, label: dict.filmCountdownMinutes },
              ].map((unit) => (
                <span key={unit.label} className={`${styles.countCell} ${countShape} flex flex-col items-center`}>
                  <span className="text-[1.9rem] font-extrabold tabular-nums leading-none">
                    {unit.value.toLocaleString(locale, { minimumIntegerDigits: 2, useGrouping: false })}
                  </span>
                  <span className="eyebrow mt-1.5" style={{ color: accentText }}>{unit.label}</span>
                </span>
              ))}
            </div>
          )}
          {sections.includes("countdown") && quietDays != null && (
            <p className="mt-7 font-serif text-lg" style={{ color: muted }}
              {...(onPreviewTap ? { onClick: () => onPreviewTap("countdown"), role: "button" as const, tabIndex: 0, "aria-label": dict.designEditCountdown } : {})}>
              {formatDaysToGo(quietDays, lang)}
            </p>
          )}
          {(replyHref || onReplyClick) && lifecycle.repliesOpen && (
            // Identity34: the one lime action on every occasion;
            // the occasion accent stays on ritual furniture only.
            <a href={replyHref ?? "#"} onClick={onReplyClick ? (e) => { e.preventDefault(); onReplyClick(); } : undefined} data-reply-verb
              className={`${motion.pressable} btn-secondary mt-6 flex min-h-14 w-full items-center justify-center border px-9 py-3.5 text-base font-extrabold`}
              style={{ background: config.accentText, borderColor: "transparent", color: config.onAccentText, borderRadius: occasion === "graduation" ? 6 : 999 }}
            >
              {dict.invitationReplyVerb}
            </a>
          )}
          {calendar && date.getTime() > now.getTime() && (
            <p className="mt-6">
              <a
                href={calendar}
                target="_blank"
                rel="noreferrer noopener"
                onClick={onPreviewTap ? (e) => { e.preventDefault(); onPreviewTap("countdown"); } : undefined}
                className={`${motion.pressable} inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4`}
                style={{ color: heroAccent }}
              >
                {dict.ceremonyCalendar}
              </a>
            </p>
          )}
          {lifecycleNotice && (
            <LifecycleNotice
              notice={lifecycleNotice}
              accent={palette?.accent ?? world.palette.accent}
              surface={palette?.soft ?? world.palette.soft}
            />
          )}
          {/* Photo after date/countdown/reply (Identity34). */}
          {hero && (
            <figure data-part="photo" className={`mt-7 overflow-hidden ${occasion === "engagement" ? styles.photoArch : occasion === "birthday" ? styles.photoTilt : occasion === "graduation" ? styles.photoFramed : "rounded-2xl"}`}
              {...(onPreviewTap ? { onClick: () => onPreviewTap("photo"), role: "button" as const, tabIndex: 0, "aria-label": dict.designEditPhoto,
                onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPreviewTap("photo"); } } } : {})}>
              <Image
                src={hero.src}
                alt={hero.caption || event.name}
                width={720}
                height={540}
                unoptimized={hero.src.startsWith("data:")}
                className="aspect-[4/3] w-full object-cover"
                style={{ objectPosition: focalObjectPosition(hero) }}
              />
              {hero.caption && (
                <figcaption className={`mt-3 text-sm ${launch ? "" : "font-serif italic"}`} style={{ color: onSunset ? "#7A4A2B" : heroMuted }}>
                  {hero.caption}
                </figcaption>
              )}
            </figure>
          )}
        </div>
        {occasion === "henna" && <div aria-hidden className={styles.patternBand} />}
        {occasion === "baby-shower" && <div aria-hidden className={styles.scallop} />}
      </div>

      <OccasionCeremonySections
        design={rich?.design ?? null}
        event={event}
        venue={venue}
        sections={sections}
        programme={programme}
        photos={galleryHidden ? [] : photos}
        directions={directions}
        placeLabel={rich?.mapQuery || undefined}
        locationNote={rich?.locationNote}
        story={rich?.story}
        details={{
          doorsTime: rich?.doorsTime, dress: rich?.dress,
          parking: rich?.parking, children: rich?.children,
        }}
        gifts={rich?.gifts}
        onPreviewTap={onPreviewTap}
      />


      {rich?.musicSrc && !musicHidden && (
        <button
          type="button"
          onClick={onPreviewTap ? () => onPreviewTap("music") : toggleMusic}
          aria-label={onPreviewTap ? dict.designEditMusic : playing ? dict.filmMusicPause : dict.filmMusicPlay}
          aria-pressed={playing}
          className="btn-secondary fixed bottom-4 end-4 z-40 flex min-h-11 max-w-[calc(100vw-2rem)] items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-2 text-sm font-semibold shadow-md"
          style={{
            borderColor: `${palette?.accent ?? world.palette.accent}66`,
            color: launch && occasion === "birthday" && !palette ? "#571F10" : world.palette.ink,
            background: world.palette.ground,
            marginBottom: "env(safe-area-inset-bottom)",
          }}
        >
          <span aria-hidden className={`${styles.eq} ${playing ? styles.eqPlaying : ""}`}>
            <span /><span /><span />
          </span>
          {playing ? dict.filmMusicPause : dict.filmMusicPlay}
        </button>
      )}
    </div>
  );
}