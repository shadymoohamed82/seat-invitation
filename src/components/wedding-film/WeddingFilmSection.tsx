"use client";

/**
 * Wedding film on the ONE link — envelope first (premium slice 2).
 *
 * Closed, the film is a sealed envelope: flap hairlines, the couple's
 * initials on the seal, their names, the date, one quiet line. The tap
 * lifts the flap and starts the music synchronously inside the gesture
 * (Safari's law; preload="none"; a rejection is honest silence with the
 * music pill left visible — never a fake autoplay claim).
 *
 * Open, restraint rules: one column, hairlines instead of cards, gold
 * only as eyebrow/hairline/seal. Phase law lives in film-sections.ts —
 * save-the-date is names + date + countdown, thank-you is memory.
 * Same link, three phases; seating stays the couple's opt-in elsewhere.
 *
 * Edit-in-place: pass `filmOverride` (+ `phaseOverride`) and the exact
 * guest film renders from live form state with no fetch, so the couple
 * watches it change as they type. `onOpened` lets a parent gate its
 * RSVP/CTA until the envelope opens.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider"; import { formatDaysToGo } from "@/lib/i18n-client";
import TickNumber from "@/components/invite/motion/TickNumber";
import { SansDigits } from "@/components/ui";
import {
  filmText,
  resolveHallPresentation,
  weddingTrack,
  effectivePhotos,
  type WeddingFilm,
  type WeddingPhase,
} from "@/lib/shared/wedding-film";
import { eyebrowGold, type VenueTheme } from "@/lib/types";
import { focalObjectPosition } from "@/lib/shared/photo-focal";
import {
  designNameClass,
  designThemeFor,
  resolveWeddingDesign,
} from "@/lib/shared/wedding-design";
import { countdownParts, filmSections, sealInitials } from "./film-sections";
import type { CeremonyFeed } from "@/lib/shared/ceremony-feed";
import styles from "./wedding-film.module.css";

export function useWeddingFilm(eventId: string) {
  const [film, setFilm] = useState<WeddingFilm | null>(null);
  const [phase, setPhase] = useState<WeddingPhase | null>(null);
  // Ceremony feed (slice A): what the couple added, guest-safe,
  // for the default ceremony when the film itself is off.
  const [ceremony, setCeremony] = useState<CeremonyFeed | null>(null);
  // Close-round (a): `known` settles on success AND failure, so a
  // parent can hold its masthead until it knows whether a sealed
  // envelope exists — no paint-then-cover flash, and a failed fetch
  // never leaves the invitation blank.
  const [known, setKnown] = useState(false);
  useEffect(() => {
    if (!eventId) return;
    let live = true;
    fetch(`/api/events/${eventId}/wedding-film`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!live) return;
        setFilm(d?.film ?? null);
        setPhase(d?.phase ?? null);
        setCeremony(d?.ceremony ?? null);
        setKnown(true);
      })
      .catch(() => { if (live) setKnown(true); });
    return () => {
      live = false;
    };
  }, [eventId]);
  return { film, phase, ceremony, known };
}

function Eyebrow({ children, theme }: { children: React.ReactNode; theme: VenueTheme }) {
  return (
    <h2 className="eyebrow" style={{ color: eyebrowGold(theme) }}>
      {children}
    </h2>
  );
}

function NightRow({ label, value, theme }: { label: string; value: string; theme: VenueTheme }) {
  if (!value) return null;
  return (
    <div
      className="flex items-baseline justify-between gap-6 border-t py-3.5 text-start first:border-t-0"
      style={{ borderColor: `${theme.gold}2e` }}
    >
      <span className="eyebrow shrink-0" style={{ color: eyebrowGold(theme) }}>{label}</span>
      <span className="text-sm leading-relaxed">{value}</span>
    </div>
  );
}

export function FilmCountdown({ eventDate, theme }: { eventDate: string; theme: VenueTheme }) {
  const { dict, lang } = useLang();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const parts = countdownParts(eventDate, now);
  if (!parts) return null;
  const units = [
    { value: parts.days, label: dict.filmCountdownDays },
    { value: parts.hours, label: dict.filmCountdownHours },
    { value: parts.minutes, label: dict.filmCountdownMinutes },
    // Calm over urgency: no ticking seconds on an invitation.
  ];
  return (
    <div className="mt-10 flex items-start justify-center gap-7" role="timer" aria-label={formatDaysToGo(parts.days, lang)}>
      {units.map((u) => (
        <span key={u.label} className="flex min-w-12 flex-col items-center">
          <span className="text-4xl font-light tabular-nums leading-none"><TickNumber text={u.value.toLocaleString(lang === "ar" ? "ar-EG" : "en-US", {
              minimumIntegerDigits: 2,
              useGrouping: false,
            })} /></span>
          <span className="eyebrow mt-2" style={{ color: eyebrowGold(theme) }}>{u.label}</span>
        </span>
      ))}
    </div>
  );
}

export default function WeddingFilmSection({
  eventId,
  eventName,
  eventDate,
  venueLine,
  theme: themeProp,
  onPhase,
  onKnown,
  onCeremony,
  onOpened,
  filmOverride,
  phaseOverride,
  onPreviewTap,
  hasVenue = false,
  venuePhoto = null,
  hallMoment,
}: {
  eventId: string;
  eventName: string;
  eventDate: string;
  venueLine: string;
  theme: VenueTheme;
  hasVenue?: boolean;
  venuePhoto?: string | null;
  /** Slice E: the hall moment (twin preview → tap 3D) built by the
   *  caller who owns the tables. Rendered only when the couple's
   *  hall choice resolves to the twin — a chosen photo or "none"
   *  is respected exactly, never overridden by the moment. */
  hallMoment?: ReactNode;
  onPhase?: (phase: WeddingPhase | null) => void;
  /** Ceremony feed for the default ceremony (film off, content added). */
  onCeremony?: (ceremony: CeremonyFeed | null) => void;
  /** Fires once the film fetch settles (phase, or null = no film). */
  onKnown?: (phase: WeddingPhase | null) => void;
  /** Fires once when the guest opens the envelope. */
  onOpened?: () => void;
  /** Edit-in-place preview: render this film, fetch nothing. */
  filmOverride?: WeddingFilm;
  phaseOverride?: WeddingPhase;
  /** Host preview only: tapping names/photo/story/music in the
   *  preview jumps to that field. Guests never receive this. */
  onPreviewTap?: (part: "names" | "photo" | "story" | "music") => void;
}) {
  const { lang, dict } = useLang();
  const fetched = useWeddingFilm(filmOverride ? "" : eventId);
  const film = filmOverride ?? fetched.film;
  const phase = phaseOverride ?? fetched.phase;
  const [state, setState] = useState<"closed" | "opening" | "open">("closed");
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    onPhase?.(phase);
  }, [phase, onPhase]);
  useEffect(() => {
    onCeremony?.(fetched.ceremony);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetched.ceremony]);
  const known = filmOverride ? true : fetched.known;
  useEffect(() => {
    if (known) onKnown?.(phase);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known]);
  useEffect(() => () => {
    if (fadeRef.current) clearInterval(fadeRef.current);
  }, []);

  if (!film || !phase) return null;
  // Catalogue: an explicit design brings its palette/ornament/name
  // setting; no choice keeps the incoming theme exactly as before.
  const design = resolveWeddingDesign(film.designId);
  const theme = designThemeFor(film.designId, themeProp);
  const track = weddingTrack(film.musicTrackId);
  const guestPhotos = effectivePhotos(film);
  const hero = guestPhotos[0];
  const storyPhotos = guestPhotos.slice(1);
  const show = filmSections(phase);
  const dateLine = new Date(eventDate).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const fadeVolume = (to: number, done?: () => void) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (fadeRef.current) clearInterval(fadeRef.current);
    const from = audio.volume;
    const started = Date.now();
    fadeRef.current = setInterval(() => {
      const t = Math.min(1, (Date.now() - started) / 1600);
      audio.volume = from + (to - from) * t;
      if (t >= 1) {
        if (fadeRef.current) clearInterval(fadeRef.current);
        done?.();
      }
    }, 80);
  };

  const openInvitation = () => {
    if (state !== "closed") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setState(reduced ? "open" : "opening");
    if (!reduced) setTimeout(() => setState("open"), 720);
    onOpened?.();
    if (track && audioRef.current) {
      audioRef.current.volume = 0;
      // Synchronous inside the tap: Safari treats a delayed play()
      // as not user-initiated. Fade-in only shapes the volume after.
      audioRef.current
        .play()
        .then(() => {
          setPlaying(true);
          fadeVolume(0.55);
        })
        .catch(() => setPlaying(false));
    }
  };

  const toggleMusic = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      setPlaying(false);
      fadeVolume(0, () => audio.pause());
    } else {
      audio.volume = 0;
      audio
        .play()
        .then(() => {
          setPlaying(true);
          fadeVolume(0.55);
        })
        .catch(() => setPlaying(false));
    }
  };

  const families = filmText(film.familiesEn, film.familiesAr, lang);
  const story = filmText(film.storyEn, film.storyAr, lang);
  const gifts = filmText(film.giftsEn, film.giftsAr, lang);
  const thanks = filmText(film.thankYouEn, film.thankYouAr, lang);
  const phaseEyebrow =
    phase === "save-the-date" ? dict.filmSaveTheDate : phase === "thank-you" ? dict.filmThankYou : null;

  return (
    <section data-wedding-design={design.id} className="mx-auto mt-10 w-full max-w-md pb-16 text-center" aria-label={dict.filmTheNight}>
      {track && <audio ref={audioRef} src={track.src} preload="none" loop />}
      {state !== "open" ? (
        <button
          type="button"
          onClick={openInvitation}
          aria-label={dict.filmTapToOpen}
          className={`${styles.envelope} ${design.ornament === "line" ? styles.designLine : design.ornament === "botanical" ? styles.designBotanical : design.ornament === "winter" ? styles.designWinter : ""} ${state === "opening" ? styles.opening : ""} mx-auto flex w-full max-w-sm flex-col items-center rounded-md border px-6 pb-10 pt-44 shadow-sm`}
          style={
            {
              borderColor: `${theme.gold}59`,
              background: theme.surface,
              color: theme.ink,
              "--film-gold": theme.gold,
              "--film-line": `${theme.gold}73`,
            } as React.CSSProperties
          }
        >
          {hero && (
            <>
              <Image
                src={hero.dataUrl}
                alt=""
                aria-hidden
                width={720}
                height={900}
                unoptimized
                className={styles.envelopePhoto}
              />
              <span
                aria-hidden
                className={styles.envelopeScrim}
                style={{
                  background: `linear-gradient(180deg, ${theme.bg}d9 0%, ${theme.bg}8c 42%, ${theme.bg}f2 78%)`,
                }}
              />
            </>
          )}
          <span aria-hidden className={styles.flap} />
          <span
            aria-hidden
            className={`${styles.seal} absolute top-[40%] z-10 flex h-14 w-14 -translate-y-1/2 items-center justify-center ${design.seal === "square" ? "rounded-md" : "rounded-full"} font-serif text-base font-bold shadow-md`}
            style={{ background: theme.gold, color: theme.bg }}
          >
            {sealInitials(eventName)}
          </span>
          {phaseEyebrow && (
            <span className="relative z-10 eyebrow" style={{ color: eyebrowGold(theme) }}>{phaseEyebrow}</span>
          )}
          {design.ornament === "botanical" && <BotanicalSprigs colour={theme.gold} />}
          <span className={`relative z-10 mt-3 break-words ${designNameClass(design, lang, "envelope")}`}>
            <SansDigits text={eventName} />
          </span>
          <span className="relative z-10 mt-3 font-serif text-base" style={{ color: theme.muted }}>
            <bdi>{dateLine}</bdi>
          </span>
          <span
            className="relative z-10 eyebrow mt-8 rounded-full border px-5 py-2.5"
            style={{ color: eyebrowGold(theme), borderColor: `${theme.gold}80` }}
          >
            {dict.filmTapToOpen}
          </span>
        </button>
      ) : (
        <div className={styles.filmIn}>
          {families && (
            <p className="eyebrow" style={{ color: eyebrowGold(theme) }}>{families}</p>
          )}
          {/* The couple's names belong to the film itself — the
              page masthead no longer repeats them above it. */}
          {onPreviewTap ? (
            <button type="button" onClick={() => onPreviewTap("names")} aria-label={dict.designEditNames}
              className={`mt-4 block w-full break-words [overflow-wrap:anywhere] ${designNameClass(design, lang, "opened")}`} style={{ color: theme.ink }}>
              <SansDigits text={eventName} />
            </button>
          ) : (
            <p className={`mt-4 break-words [overflow-wrap:anywhere] ${designNameClass(design, lang, "opened")}`} style={{ color: theme.ink }}>
              <SansDigits text={eventName} />
            </p>
          )}
          {design.ornament === "botanical" && <BotanicalSprigs colour={theme.gold} />}
          <div className="divider-diamond mx-auto mt-5 max-w-[180px]" aria-hidden>
            <span className="text-xs" style={{ color: theme.gold }}>◆</span>
          </div>
          {hero ? (
            <figure className="mx-auto mt-6" {...(onPreviewTap ? { onClick: () => onPreviewTap("photo"), role: "button" as const, tabIndex: 0, "aria-label": dict.designEditPhoto } : {})}>
              <span className="block overflow-hidden rounded-md">
                <Image
                  src={hero.dataUrl}
                  alt={filmText(hero.captionEn, hero.captionAr, lang) || eventName}
                  width={720}
                  height={900}
                  unoptimized
                  className={`${styles.kenburns} aspect-[4/5] w-full object-cover`}
                  style={{ objectPosition: focalObjectPosition(hero) }}
                />
              </span>
              {filmText(hero.captionEn, hero.captionAr, lang) && (
                <figcaption className="mt-3 font-serif text-sm italic" style={{ color: theme.muted }}>
                  {filmText(hero.captionEn, hero.captionAr, lang)}
                </figcaption>
              )}
            </figure>
          ) : null}
          <p className="mt-6 font-serif text-lg" style={{ color: theme.muted }}>
            <bdi>{dateLine}</bdi>
            {venueLine && phase === "invitation" ? <> · <bdi>{venueLine}</bdi></> : null}
          </p>

          {phase === "save-the-date" && (
            <div className="mt-4">
              <p className="font-serif text-2xl font-semibold">{dict.filmSaveTheDate}</p>
              {film.showCountdown && <FilmCountdown eventDate={eventDate} theme={theme} />}
              <p className="mx-auto mt-8 max-w-sm text-sm leading-relaxed" style={{ color: theme.muted }}>
                {dict.filmInvitationToFollow}
              </p>
            </div>
          )}
          {phase === "thank-you" && (
            <div className="mt-4">
              <p className="font-serif text-2xl font-semibold">{dict.filmThankYou}</p>
              <p className="mx-auto mt-4 max-w-sm text-sm leading-relaxed" style={{ color: theme.muted }}>
                {thanks || dict.filmThankYouDefault}
              </p>
            </div>
          )}
          {phase === "invitation" && film.showCountdown && (
            <FilmCountdown eventDate={eventDate} theme={theme} />
          )}

          {show.night && (
            <div className="mt-14 text-start">
              <div className="text-center"><Eyebrow theme={theme}>{dict.filmTheNight}</Eyebrow></div>
              <div className="mt-4">
                <NightRow label={dict.filmDoors} value={film.doorsTime} theme={theme} />
                <NightRow label={dict.filmWhere} value={[venueLine, filmText(film.locationNoteEn, film.locationNoteAr, lang)].filter(Boolean).join(" · ")} theme={theme} />
                <NightRow label={dict.filmDress} value={filmText(film.dressEn, film.dressAr, lang)} theme={theme} />
                <NightRow label={dict.filmParking} value={filmText(film.parkingEn, film.parkingAr, lang)} theme={theme} />
                <NightRow label={dict.filmChildren} value={filmText(film.childrenEn, film.childrenAr, lang)} theme={theme} />
              </div>
              {film.showMap && film.mapsUrl && (
                <p className="mt-5 text-center">
                  <a
                    href={film.mapsUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-sm font-semibold underline underline-offset-4"
                    style={{ color: eyebrowGold(theme) }}
                  >
                    {dict.filmDirections}
                  </a>
                </p>
              )}
            </div>
          )}

          {show.programme && film.program.length > 0 && (
            <div className="mt-14">
              <Eyebrow theme={theme}>{dict.choiceProgram}</Eyebrow>
              <ol className="relative mx-auto mt-8 max-w-xs">
                <span aria-hidden className="absolute inset-y-1 start-1/2 w-px -translate-x-1/2" style={{ background: `${theme.gold}40` }} />
                {film.program.map((item, i) => (
                  <li key={i} className="relative py-3.5">
                    <span aria-hidden className="absolute start-1/2 top-0 -translate-x-1/2 text-[8px]" style={{ color: theme.gold }}>◆</span>
                    <span className="block text-xs font-bold tracking-wide" style={{ color: eyebrowGold(theme) }}>
                      <SansDigits text={item.time} />
                    </span>
                    <span className="mt-1 block font-serif text-lg">{filmText(item.labelEn, item.labelAr, lang)}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {show.story && (story || storyPhotos.length > 0) && (
            <div className="mt-14">
              <Eyebrow theme={theme}>{dict.filmOurStory}</Eyebrow>
              {story && (onPreviewTap ? (
                <button type="button" onClick={() => onPreviewTap("story")} aria-label={dict.designEditStory}
                  className="mx-auto mt-5 block max-w-sm font-serif text-lg leading-relaxed">{story}</button>
              ) : (
                <p className="mx-auto mt-5 max-w-sm font-serif text-lg leading-relaxed">{story}</p>
              ))}
              {storyPhotos.length > 0 && (
                <div className="mt-7 flex snap-x gap-4 overflow-x-auto pb-2">
                  {storyPhotos.map((photo, i) => (
                    <figure key={i} className="w-52 shrink-0 snap-center">
                      <Image
                        src={photo.dataUrl}
                        alt={filmText(photo.captionEn, photo.captionAr, lang) || eventName}
                        width={448}
                        height={560}
                        unoptimized
                        loading="lazy"
                        className="aspect-[4/5] w-full rounded-md object-cover"
                        style={{ objectPosition: focalObjectPosition(photo) }}
                      />
                      {filmText(photo.captionEn, photo.captionAr, lang) && (
                        <figcaption className="mt-2 font-serif text-sm italic" style={{ color: theme.muted }}>
                          {filmText(photo.captionEn, photo.captionAr, lang)}
                        </figcaption>
                      )}
                    </figure>
                  ))}
                </div>
              )}
            </div>
          )}

          {show.gifts && (gifts || film.giftLinks.length > 0) && (
            <div className="mt-14">
              <Eyebrow theme={theme}>{dict.filmGifts}</Eyebrow>
              <p className="mx-auto mt-5 max-w-sm font-serif text-lg leading-relaxed">
                {gifts || dict.filmGiftsDefault}
              </p>
              {film.giftLinks.map((link) => (
                <a
                  key={link.url}
                  href={link.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="mx-1 mt-4 inline-block rounded-full border px-4 py-2 text-sm font-semibold"
                  style={{ borderColor: `${theme.gold}66`, color: theme.ink }}
                >
                  {link.label}
                </a>
              ))}
            </div>
          )}

          {show.hall && (() => {
            const hall = resolveHallPresentation(film, { hasVenue, venuePhoto });
            if (hall === "typographic" || hall === "pending") return null;
            const note = filmText(film.hallNoteEn, film.hallNoteAr, lang);
            return (
              <div className="mt-14">
                <Eyebrow theme={theme}>{hasVenue ? dict.choiceGuestHall : dict.thePlace}</Eyebrow>
                {hall === "uploaded-photo" && film.hallPhoto ? (
                  <figure className="mt-6">
                    <Image src={film.hallPhoto.dataUrl}
                      alt={filmText(film.hallPhoto.captionEn, film.hallPhoto.captionAr, lang) || venueLine}
                      width={720} height={450} unoptimized loading="lazy"
                      className="aspect-[16/10] w-full rounded-md object-cover"
                      style={{ objectPosition: focalObjectPosition(film.hallPhoto) }} />
                    <figcaption className="mt-3 font-serif text-sm italic" style={{ color: theme.muted }}>
                      {filmText(film.hallPhoto.captionEn, film.hallPhoto.captionAr, lang) || venueLine}
                    </figcaption>
                  </figure>
                ) : hall === "venue-photo" && venuePhoto ? (
                  <figure className="mt-6">
                    <Image src={venuePhoto} alt={venueLine} width={720} height={450}
                      unoptimized={venuePhoto.startsWith("data:")} loading="lazy"
                      className="aspect-[16/10] w-full rounded-md object-cover" />
                    {venueLine && (
                      <figcaption className="mt-3 font-serif text-sm italic" style={{ color: theme.muted }}>{venueLine}</figcaption>
                    )}
                  </figure>
                ) : hall === "twin" && hallMoment ? (
                  hallMoment
                ) : (
                  <p className="mx-auto mt-5 max-w-sm text-sm leading-relaxed" style={{ color: theme.muted }}>
                    {dict.choiceGuestTwin}
                  </p>
                )}
                {note && (
                  <p className="mt-3 text-sm" style={{ color: theme.muted }}>{note}</p>
                )}
              </div>
            );
          })()}

          {track && (
            <button
              type="button"
              onClick={onPreviewTap ? () => onPreviewTap("music") : toggleMusic}
              aria-label={onPreviewTap ? dict.designEditMusic : `${playing ? dict.filmMusicPause : dict.filmMusicPlay} — ${dict[track.nameKey]}`}
              aria-pressed={playing}
              className="fixed bottom-4 end-4 z-40 flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-semibold shadow-md"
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
      )}
    </section>
  );
}

/** Garden Dusk sprigs: two own-SVG leaf stems. */
function BotanicalSprigs({ colour }: { colour: string }) {
  return (
    <svg aria-hidden viewBox="0 0 220 28" className="relative z-10 mx-auto mt-2 h-7 w-52" fill="none" stroke={colour} strokeWidth="1.4">
      <path d="M8 24 Q60 6 104 20 M212 24 Q160 6 116 20" opacity="0.8" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <path d={`M${30 + i * 20} ${19 - i * 2} q-4 -11 -13 -13 q2 10 13 13`} />
          <path d={`M${190 - i * 20} ${19 - i * 2} q4 -11 13 -13 q-2 10 -13 13`} />
        </g>
      ))}
      <circle cx="110" cy="20" r="2.4" fill={colour} stroke="none" />
    </svg>
  );
}

/**
 * While the film fetch settles, a wedding guest sees the sealed
 * envelope's shape — never a blank page with a lost-link line.
 * Same arch, same seal position, no words that could be wrong.
 */
export function EnvelopeSkeleton({ theme }: { theme: VenueTheme }) {
  return (
    <div
      aria-busy="true"
      data-envelope-skeleton
      className={`${styles.envelope} mx-auto mt-10 flex min-h-[420px] w-full max-w-sm flex-col items-center justify-center rounded-md border px-6 shadow-sm`}
      style={
        {
          borderColor: `${theme.gold}59`,
          background: theme.surface,
          color: theme.ink,
          "--film-gold": theme.gold,
          "--film-line": `${theme.gold}73`,
        } as React.CSSProperties
      }
    >
      <span aria-hidden className={styles.flap} />
      <span
        aria-hidden
        className="flex h-16 w-16 items-center justify-center rounded-full text-base shadow-md"
        style={{ background: theme.gold, color: theme.bg }}
      >
        ◆
      </span>
    </div>
  );
}
