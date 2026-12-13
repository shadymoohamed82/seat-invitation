"use client";

/**
 * Wedding film on the ONE link (Wave 4, W4-04).
 *
 * Tap the seal -> the film opens and the music honestly starts
 * (the tap is the browser's required gesture; play() is called
 * synchronously inside the tap handler, preload="none", and a
 * rejection shows the quiet music button instead of an error).
 * Then: hero photo (or a typographic hero when the couple added
 * none — never a grey placeholder), "The night" practical rows
 * before the story, story filmstrip, display-only gifts.
 * Same link, three phases: save-the-date / invitation / thank-you.
 */
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { SansDigits } from "@/components/ui";
import {
  filmText,
  resolveHallPresentation,
  weddingTrack,
  type WeddingFilm,
  type WeddingPhase,
} from "@/lib/shared/wedding-film";
import type { VenueTheme } from "@/lib/types";

export function useWeddingFilm(eventId: string) {
  const [film, setFilm] = useState<WeddingFilm | null>(null);
  const [phase, setPhase] = useState<WeddingPhase | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/events/${eventId}/wedding-film`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!live || !d) return;
        setFilm(d.film ?? null);
        setPhase(d.phase ?? null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [eventId]);
  return { film, phase };
}

function NightRow({ label, value, theme }: { label: string; value: string; theme: VenueTheme }) {
  if (!value) return null;
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 text-start">
      <span className="eyebrow shrink-0" style={{ color: theme.gold }}>{label}</span>
      <span className="text-sm leading-relaxed">{value}</span>
    </div>
  );
}

export default function WeddingFilmSection({
  eventId,
  eventName,
  eventDate,
  venueLine,
  theme,
  onPhase,
  hasVenue = false,
  venuePhoto = null,
}: {
  eventId: string;
  eventName: string;
  eventDate: string;
  venueLine: string;
  theme: VenueTheme;
  hasVenue?: boolean;
  venuePhoto?: string | null;
  onPhase?: (phase: WeddingPhase | null) => void;
}) {
  const { lang, dict } = useLang();
  const { film, phase } = useWeddingFilm(eventId);
  const [opened, setOpened] = useState(false);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    onPhase?.(phase);
  }, [phase, onPhase]);

  if (!film || !phase) return null;
  const track = weddingTrack(film.musicTrackId);
  const hero = film.photos[0];
  const storyPhotos = film.photos.slice(1);
  const days = Math.ceil((new Date(eventDate).getTime() - Date.now()) / 86_400_000);

  const openInvitation = () => {
    setOpened(true);
    if (track && audioRef.current) {
      audioRef.current.volume = 0.55;
      // Synchronous inside the tap: Safari treats a delayed play()
      // as not user-initiated. A rejection is honest silence with a
      // visible play button — never a fake autoplay claim.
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
      audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  const families = filmText(film.familiesEn, film.familiesAr, lang);
  const story = filmText(film.storyEn, film.storyAr, lang);
  const gifts = filmText(film.giftsEn, film.giftsAr, lang);
  const thanks = filmText(film.thankYouEn, film.thankYouAr, lang);

  return (
    <section className="mx-auto mt-8 w-full max-w-xl text-center" aria-label={dict.filmTheNight}>
      {track && <audio ref={audioRef} src={track.src} preload="none" loop />}
      {!opened ? (
        <button
          type="button"
          onClick={openInvitation}
          className="mx-auto flex min-h-44 w-full max-w-sm flex-col items-center justify-center gap-3 rounded-3xl border px-6 py-8"
          style={{ borderColor: `${theme.gold}66`, background: theme.surface, color: theme.ink }}
        >
          <span
            aria-hidden
            className="flex h-16 w-16 items-center justify-center rounded-full text-2xl shadow-xl"
            style={{ background: theme.gold, color: theme.bg }}
          >
            ▶
          </span>
          <span className="font-serif text-2xl font-semibold">{dict.filmPlayInvitation}</span>
          <span className="font-serif text-xl font-semibold">{dict.filmTapToOpen}</span>
          {phase === "save-the-date" && <span className="eyebrow" style={{ color: theme.gold }}>{dict.filmSaveTheDate}</span>}
          {phase === "thank-you" && <span className="eyebrow" style={{ color: theme.gold }}>{dict.filmThankYou}</span>}
        </button>
      ) : (
        <div className="rise">
          {families && <p className="eyebrow" style={{ color: theme.gold }}>{families}</p>}
          {hero ? (
            <figure className="mx-auto mt-4 max-w-md">
              <Image
                src={hero.dataUrl}
                alt={filmText(hero.captionEn, hero.captionAr, lang) || eventName}
                width={720}
                height={900}
                unoptimized
                className="aspect-[4/5] w-full rounded-3xl object-cover shadow-xl"
              />
              {filmText(hero.captionEn, hero.captionAr, lang) && (
                <figcaption className="mt-2 text-sm opacity-80">
                  {filmText(hero.captionEn, hero.captionAr, lang)}
                </figcaption>
              )}
            </figure>
          ) : (
            <p className="font-script mt-4 break-words text-6xl leading-tight" style={{ color: theme.ink }}>
              <SansDigits text={eventName} />
            </p>
          )}
          {phase === "save-the-date" && (
            <div className="mt-5">
              <p className="font-serif text-2xl font-semibold">{dict.filmSaveTheDate}</p>
              {days > 0 && <p className="mt-1 text-sm opacity-80">{dict.filmDaysToGo.replace("{days}", String(days))}</p>}
              <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed opacity-80">{dict.filmInvitationToFollow}</p>
            </div>
          )}
          {phase === "thank-you" && (
            <div className="mt-5">
              <p className="font-serif text-2xl font-semibold">{dict.filmThankYou}</p>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed opacity-90">{thanks || dict.filmThankYouDefault}</p>
            </div>
          )}
          {phase !== "thank-you" && (
            <div
              className="mx-auto mt-6 max-w-md rounded-3xl border px-5 py-3"
              style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
            >
              <h2 className="eyebrow pt-2 text-start" style={{ color: theme.gold }}>{dict.filmTheNight}</h2>
              <NightRow label={dict.filmDoors} value={film.doorsTime} theme={theme} />
              <NightRow label={dict.filmWhere} value={[venueLine, filmText(film.locationNoteEn, film.locationNoteAr, lang)].filter(Boolean).join(" · ")} theme={theme} />
              <NightRow label={dict.filmDress} value={filmText(film.dressEn, film.dressAr, lang)} theme={theme} />
              <NightRow label={dict.filmParking} value={filmText(film.parkingEn, film.parkingAr, lang)} theme={theme} />
              <NightRow label={dict.filmChildren} value={filmText(film.childrenEn, film.childrenAr, lang)} theme={theme} />
              {film.showMap && film.mapsUrl && (
                <a
                  href={film.mapsUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="btn-gold mb-3 mt-2 inline-block rounded-full px-5 py-2.5 text-sm font-bold"
                >
                  {dict.filmDirections}
                </a>
              )}
            </div>
          )}
          {phase === "invitation" && film.showCountdown && days > 0 && (
            <p className="mt-5 font-serif text-xl font-semibold">
              {dict.filmDaysToGo.replace("{days}", String(days))}
            </p>
          )}
          {phase !== "thank-you" && film.program.length > 0 && (
            <div className="mx-auto mt-8 max-w-md">
              <h2 className="eyebrow" style={{ color: theme.gold }}>{dict.choiceProgram}</h2>
              <ol className="mt-3 space-y-0 text-start">
                {film.program.map((item, i) => (
                  <li key={i} className="flex items-baseline gap-4 border-s py-2 ps-4" style={{ borderColor: `${theme.gold}55` }}>
                    <span className="shrink-0 font-serif font-bold" style={{ color: theme.gold }}><SansDigits text={item.time} /></span>
                    <span className="text-sm">{filmText(item.labelEn, item.labelAr, lang)}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {(story || storyPhotos.length > 0) && phase !== "save-the-date" && (
            <div className="mx-auto mt-8 max-w-md">
              <h2 className="eyebrow" style={{ color: theme.gold }}>{dict.filmOurStory}</h2>
              {story && <p className="mt-3 text-sm leading-relaxed opacity-90">{story}</p>}
              {storyPhotos.length > 0 && (
                <div className="mt-4 flex snap-x gap-3 overflow-x-auto pb-2">
                  {storyPhotos.map((photo, i) => (
                    <figure key={i} className="w-56 shrink-0 snap-center">
                      <Image
                        src={photo.dataUrl}
                        alt={filmText(photo.captionEn, photo.captionAr, lang) || eventName}
                        width={448}
                        height={560}
                        unoptimized
                        loading="lazy"
                        className="aspect-[4/5] w-full rounded-2xl object-cover"
                      />
                      {filmText(photo.captionEn, photo.captionAr, lang) && (
                        <figcaption className="mt-1 text-xs opacity-80">
                          {filmText(photo.captionEn, photo.captionAr, lang)}
                        </figcaption>
                      )}
                    </figure>
                  ))}
                </div>
              )}
            </div>
          )}
          {phase === "invitation" && (gifts || film.giftLinks.length > 0) && (
            <div className="mx-auto mt-8 max-w-md">
              <h2 className="eyebrow" style={{ color: theme.gold }}>{dict.filmGifts}</h2>
              <p className="mt-3 text-sm leading-relaxed opacity-90">{gifts || dict.filmGiftsDefault}</p>
              {film.giftLinks.map((link) => (
                <a
                  key={link.url}
                  href={link.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="mx-1 mt-3 inline-block rounded-full border px-4 py-2 text-sm font-semibold"
                  style={{ borderColor: `${theme.gold}66`, color: theme.ink }}
                >
                  {link.label}
                </a>
              ))}
            </div>
          )}
          {phase !== "save-the-date" && (() => {
            const hall = resolveHallPresentation(film, { hasVenue, venuePhoto });
            if (hall === "typographic" || hall === "pending") return null;
            const note = filmText(film.hallNoteEn, film.hallNoteAr, lang);
            return (
              <div className="mx-auto mt-8 max-w-md">
                <h2 className="eyebrow" style={{ color: theme.gold }}>{dict.choiceGuestHall}</h2>
                {hall === "uploaded-photo" && film.hallPhoto ? (
                  <figure className="mt-3">
                    <Image src={film.hallPhoto.dataUrl}
                      alt={filmText(film.hallPhoto.captionEn, film.hallPhoto.captionAr, lang) || venueLine}
                      width={720} height={450} unoptimized loading="lazy"
                      className="aspect-[16/10] w-full rounded-3xl object-cover shadow-xl" />
                    <figcaption className="mt-2 text-sm opacity-80">
                      {filmText(film.hallPhoto.captionEn, film.hallPhoto.captionAr, lang) || venueLine}
                    </figcaption>
                  </figure>
                ) : hall === "venue-photo" && venuePhoto ? (
                  <figure className="mt-3">
                    <Image src={venuePhoto} alt={venueLine} width={720} height={450}
                      unoptimized={venuePhoto.startsWith("data:")} loading="lazy"
                      className="aspect-[16/10] w-full rounded-3xl object-cover shadow-xl" />
                    {venueLine && <figcaption className="mt-2 text-sm opacity-80">{venueLine}</figcaption>}
                  </figure>
                ) : (
                  <p className="mt-3 text-sm leading-relaxed opacity-90">{note || dict.choiceGuestTwin}</p>
                )}
                {hall !== "twin" && note && <p className="mt-2 text-sm opacity-80">{note}</p>}
              </div>
            );
          })()}
          {track && (
            <button
              type="button"
              onClick={toggleMusic}
              aria-label={playing ? dict.filmMusicPause : dict.filmMusicPlay}
              className="mt-8 rounded-full border px-4 py-2 text-sm font-semibold"
              style={{ borderColor: `${theme.gold}66`, color: theme.ink, background: theme.surface }}
            >
              {playing ? "❚❚" : "▶"} {dict.filmMusic}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
