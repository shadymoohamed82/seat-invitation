"use client";

/**
 * Occasion ceremony — the guest's opening for the six non-wedding
 * occasions (slice B). Each opens its own closed object (ribbon,
 * curtain, henna pattern, candles, certificate, cloud), taps it
 * open, and scrolls: name/date hero → countdown + calendar →
 * programme → place/map → gallery → the reply below. Sections
 * exist only when their data does; photos, music, programme and
 * hall stay the host's independent opt-ins, fed in as props.
 *
 * Waheed checks, per screen: emotion first, measured 60-30-10,
 * one distinct element, one next step, calm real imagery (the
 * host's own photo or none). Return visits skip the opening.
 * Composition contract: src/lib/shared/world-composition.ts.
 */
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
  type CeremonyPhoto,
  type CeremonyProgrammeItem,
} from "./ceremony-logic";
import {
  ceremonyTickDelayMs,
  daysUntil,
  occasionCeremonyConfig,
  occasionSections,
  type OccasionCeremonyKey,
} from "./occasion-ceremony-logic";
import OccasionMotif, { OccasionClosedObject } from "./OccasionMotif";
import OccasionCeremonySections from "./OccasionCeremonySections";
import {
  guestLifecycleCopyKeys,
  guestLifecycleView,
} from "@/lib/shared/guest-lifecycle";
import LifecycleNotice from "./LifecycleNotice";
import styles from "./occasion-ceremony.module.css";
import motion from "./motion/motion.module.css";
import { useReveal } from "./motion/useReveal";
import { useSealedHeadingFocus } from "./use-sealed-heading-focus";
import { focalObjectPosition } from "@/lib/shared/photo-focal";
import type { PreviewPart } from "@/lib/shared/invitation-editor";
import {
  occasionPaletteForDesign,
  type GuestDesign,
} from "@/lib/shared/guest-design";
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
  /** Confirmed design identity (S3 step 4); absent/null = the
   *  occasion world palette stands exactly as before. */
  design?: GuestDesign | null;
}

const CARD_CLASS: Record<OccasionCeremonyKey, string> = {
  engagement: styles.ribbonCard,
  "katb-kitab": styles.curtainCard,
  henna: styles.patternCard,
  birthday: styles.tierCard,
  graduation: styles.certificateCard,
  "baby-shower": styles.cloudCard,
};

function CardVeil({ occasion }: { occasion: OccasionCeremonyKey }) {
  // The composition's frame furniture — present closed and open,
  // so the tap reveals the same object, not a different card.
  // Engagement/birthday: no veil furniture — the ribbon crossing
  // and the tier block are the closed object itself (below).
  if (occasion === "engagement" || occasion === "birthday") return null;
  if (occasion === "katb-kitab") {
    return (
      <>
        <span aria-hidden className={`${styles.curtainSide} ${styles.curtainStart}`} />
        <span aria-hidden className={`${styles.curtainSide} ${styles.curtainEnd}`} />
      </>
    );
  }
  if (occasion === "henna") return <div aria-hidden className={styles.patternBand} />;
  if (occasion === "graduation") {
    return (
      <>
        <span aria-hidden className={`${styles.corner} ${styles.cornerTL}`} />
        <span aria-hidden className={`${styles.corner} ${styles.cornerTR}`} />
        <span aria-hidden className={`${styles.corner} ${styles.cornerBL}`} />
        <span aria-hidden className={`${styles.corner} ${styles.cornerBR}`} />
      </>
    );
  }
  return <div aria-hidden className={styles.scallop} />;
}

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
}: {
  event: Event;
  venue: Venue | null | undefined;
  guestName?: string;
  rich?: OccasionCeremonyRich;
  replyHref?: string;
  onOpened?: () => void;
  /** Sample only: every mount starts closed, nothing remembered. */
  alwaysSealed?: boolean;
  /** Host editor preview only: show the opened invitation so
   *  edits are visible as they type. Guests always tap to open. */
  startOpen?: boolean;
  /** Host editor preview only: tapping a part opens its editor
   *  section (wedding parity). Absent for guests — no editor
   *  affordance, links and music behave as guests expect. */
  onPreviewTap?: (part: PreviewPart) => void;
}) {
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
  // Editor parity (slice A): removed gallery = no photos at all
  // (hero included), removed music = silence and no pill. The
  // host's section order decides below-the-card sequence.
  const galleryHidden = hidden.has("gallery");
  const musicHidden = hidden.has("music");
  const sections = occasionSections(occasion, {
    photoCount: galleryHidden ? 0 : photos.length,
    programmeCount: programme.length,
    hasVenue: venue != null,
    countdownLive: date.getTime() > now.getTime(),
    hasPlace: Boolean(rich?.mapsUrl || rich?.mapQuery || rich?.locationNote),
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

  // Lifecycle (L3+L2): a finished occasion opens as a memory,
  // not an invitation — the sealed line names the thank-you /
  // keepsake / look-back, the reply verb is gone once replies
  // have closed, and the notice sits inside the card. Phase
  // display only; nothing promises the link itself will close.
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
  const alignClass = config.align === "start" ? "text-start" : "text-center";
  const nameClass = rich?.design
    ? rich.design.shape.nameStyle === "script"
      ? styles.nameScript
      : rich.design.shape.nameStyle === "modern"
        ? styles.nameModern
        : styles.nameSerif
    : occasion === "engagement"
      ? styles.nameEngagement
      : occasion === "graduation"
        ? styles.nameGraduation
        : config.nameVoice === "modern"
          ? styles.nameModern
          : config.nameVoice === "display"
            ? styles.nameDisplay
            : styles.nameSerif;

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

  // One wake at the next instant `now` changes what is rendered
  // (ceremonyTickDelayMs) — every countdown mode, not just full:
  // quiet-days must cross midnight, and every mode must drop its
  // calendar link / reply verb on time. Ticking on open first
  // clears the stale mount-time `now` a sealed-card dwell left
  // behind; hidden tabs pause and refresh on return, so tab sleep
  // never shows a stale minute or day.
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

  const dateLine = date.toLocaleDateString(locale, {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
  const audio = rich?.musicSrc && !musicHidden ? (
    <audio ref={audioRef} src={rich.musicSrc} preload="none" loop />
  ) : null;

  if (state !== "open") {
    // Shared closed-object words; each launch world arranges them
    // around its own object (ribbon / candles on tier / folio
    // rosette) instead of one skeleton recoloured. Non-launch
    // occasions keep the generic closed card until they inherit
    // the composition contract.
    const eyebrow = (
      <span className="eyebrow" style={{ color: accentText }}>
        {dict[config.eyebrowKey]}
      </span>
    );
    const names = (
      <span dir="auto" data-part="names" className={`${nameClass} break-words`}>
        <SansDigits text={event.name} />
      </span>
    );
    const sealedLine = (
      <span className="text-sm" style={{ color: muted }}>
        {lifecycleNotice
          ? dict[guestLifecycleCopyKeys(lifecycleNotice).title]
          : dict[config.sealedKey]}
      </span>
    );
    const addressee = guestName ? (
      <span data-sealed-addressee dir="auto" className="break-words font-serif text-lg font-semibold">
        {dict.ceremonyForGuest.replace("{name}", guestName)}
      </span>
    ) : null;
    const tapLabel = dict[worldComposition(occasion)?.tapVerbKey ?? "filmTapToOpen"];
    const tapPill = (
      <span
        className="inline-flex min-h-12 items-center rounded-full border px-7 py-3 text-[15px] font-extrabold"
        style={palette
          ? { color: accentText, borderColor: `${palette.accent}99` }
          : { background: config.accentText, borderColor: config.accentText, color: config.onAccentText }}
      >
        {tapLabel}
      </span>
    );
    const dateWords = (
      <span className="font-serif text-base font-semibold">
        <bdi>{dateLine}</bdi>
      </span>
    );

    const closedObject = (
      <OccasionClosedObject occasion={occasion} accentText={accentText}
        muted={muted} eyebrow={eyebrow} names={names} dateWords={dateWords}
        sealedLine={sealedLine} addressee={addressee} tapPill={tapPill} />
    );

    return (
      <div className={`${pattern.root} mx-auto w-full max-w-md`} data-layout={composition?.layout ?? undefined} style={vars}>
        {audio}
        <button
          type="button"
          data-occasion-sealed={occasion}
          data-part="card"
          onClick={open}
          // No aria-label: accessible name = visible text (label-in-name, P1-C).
          className={`${styles.card} ${CARD_CLASS[occasion]} ${state === "opening" ? styles.opening : ""} w-full ${alignClass}`}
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
      className={`${pattern.root} ${instant ? "" : styles.reveal} mx-auto w-full max-w-md ${alignClass}`}
      style={{ ...vars, color: palette?.ink ?? world.palette.ink }}
    >
      {audio}
      <div data-part="card" className={`${styles.card} ${CARD_CLASS[occasion]}`}>
        <CardVeil occasion={occasion} />
        <div className="relative px-8 pb-10 pt-10">
          <span
            data-part="motif"
            style={{ color: accentText }}
            className={`block ${
              occasion === "birthday" ? "w-40" : occasion === "engagement" ? "w-16" : "w-20"
            } ${config.align === "start" ? "" : "mx-auto"}`}
          >
            <OccasionMotif occasion={occasion} />
          </span>
          <p className="eyebrow mt-6" style={{ color: accentText }}>
            {dict[config.eyebrowKey]}
          </p>
          {onPreviewTap ? (
            <button type="button" ref={(el) => { headingRef.current = el; }} onClick={() => onPreviewTap("names")} aria-label={dict.designEditNames}
              dir="auto" data-part="names" className={`${nameClass} mt-4 block w-full cursor-pointer break-words ${config.align === "start" ? "text-start" : "text-center"}`}>
              <SansDigits text={event.name} />
            </button>
          ) : (
            <h1 ref={(el) => { headingRef.current = el; }} tabIndex={-1} dir="auto" data-part="names" className={`${nameClass} mt-4 break-words`}>
              <SansDigits text={event.name} />
            </h1>
          )}
          {occasion === "engagement" && (
            <div aria-hidden data-part="ribbon" className={`${styles.ribbonRule} mt-7`} />
          )}
          {guestName && (
            <p dir="auto" className="mt-5 break-words font-serif text-2xl font-semibold">
              <SansDigits text={guestName} />
            </p>
          )}
          {event.inviteText && (
            <p
              dir="auto"
              className={`mt-5 max-w-sm break-words font-serif text-[17px] italic leading-relaxed ${config.align === "center" ? "mx-auto" : ""}`}
              style={{ color: muted }}
            >
              {event.inviteText}
            </p>
          )}
          {hero && (
            <figure data-part="photo" className="mt-7 overflow-hidden rounded-2xl"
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
                <figcaption className="mt-3 font-serif text-sm italic" style={{ color: muted }}>
                  {hero.caption}
                </figcaption>
              )}
            </figure>
          )}

          {/* Date: each world sets it in its own furniture. */}
          <div className={occasion === "birthday" ? `${styles.tier} mt-9 px-4 pb-2 pt-5` : "mt-9"}>
            <p className={`font-serif text-xl font-semibold ${occasion === "graduation" ? styles.dateStamp : ""}`}>
              <bdi>{dateLine}</bdi>
            </p>
            <p className="mt-1 text-sm font-semibold" style={{ color: accentText }}>
              <span dir="ltr">{formatEventTime(date, lang)}</span>
              {venue && (
                <>
                  {" · "}
                  <bdi>{venueLine(venue, lang)}</bdi>
                </>
              )}
            </p>
          </div>

          {sections.includes("countdown") && parts && (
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
          {calendar && date.getTime() > now.getTime() && (
            <p className="mt-6">
              <a
                href={calendar}
                target="_blank"
                rel="noreferrer noopener"
                onClick={onPreviewTap ? (e) => { e.preventDefault(); onPreviewTap("countdown"); } : undefined}
                className={`${motion.pressable} pill-action inline-flex min-h-11 items-center rounded-full border px-5 py-2.5 text-sm font-semibold`}
                style={{ color: accentText, borderColor: `${palette?.accent ?? world.palette.accent}66` }}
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
          {replyHref && lifecycle.repliesOpen && (
            // Slice C: one filled accent action (AA ink); host
            // design palette keeps outline — fill unproven.
            <a href={replyHref} data-reply-verb
              className={`${motion.pressable} pill-action mt-8 inline-flex min-h-14 items-center rounded-full border px-9 py-3.5 text-base font-extrabold`}
              style={palette ? { borderColor: `${palette.accent}99`, color: accentText }
                : { background: config.accentText, borderColor: config.accentText, color: config.onAccentText }}
            >
              {dict.invitationReplyVerb}
            </a>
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
        onPreviewTap={onPreviewTap}
      />


      {rich?.musicSrc && !musicHidden && (
        <button
          type="button"
          onClick={onPreviewTap ? () => onPreviewTap("music") : toggleMusic}
          aria-label={onPreviewTap ? dict.designEditMusic : playing ? dict.filmMusicPause : dict.filmMusicPlay}
          aria-pressed={playing}
          className="pill-action fixed bottom-4 end-4 z-40 flex min-h-11 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-semibold shadow-md"
          style={{
            borderColor: `${palette?.accent ?? world.palette.accent}66`,
            color: world.palette.ink,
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
