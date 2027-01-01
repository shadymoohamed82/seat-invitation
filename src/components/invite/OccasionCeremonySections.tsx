/**
 * Occasion ceremony sections below the hero card — programme,
 * place and gallery as scroll CHAPTERS in the occasion's own
 * world (Slice C): engagement chapters hang on the ribbon thread,
 * birthday chapters stack as poster tiers, graduation chapters
 * are certificate sections with a numbered order. Frame, marker
 * and photo shape come from world-composition data — one renderer,
 * never four forks. Each chapter exists only when its data does;
 * facts render immediately, no motion gates them. Split from
 * OccasionCeremony so both files stay small and single-purpose.
 */
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { SansDigits } from "@/components/ui";
import { venueCity, venueName } from "@/lib/i18n-client";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import { worldComposition } from "@/lib/shared/world-composition";
import type { Event, Venue } from "@/lib/types";
import type { CeremonyPhoto, CeremonyProgrammeItem } from "./ceremony-logic";
import {
  isLaunchOccasion,
  occasionCeremonyConfig,
  type OccasionCeremonyKey,
  type OccasionSection,
} from "./occasion-ceremony-logic";
import styles from "./occasion-ceremony.module.css";
import worldStyles from "./occasion-worlds.module.css";
import motion from "./motion/motion.module.css";
import { focalObjectPosition } from "@/lib/shared/photo-focal";
import type { PreviewPart } from "@/lib/shared/invitation-editor";
import {
  occasionPaletteForDesign,
  type GuestDesign,
} from "@/lib/shared/guest-design";
import { guestCompositionFor } from "@/lib/shared/guest-layout";
import pattern from "./pattern-layout.module.css";

export default function OccasionCeremonySections({
  design,
  event,
  venue,
  sections,
  programme,
  photos,
  directions,
  placeLabel,
  locationNote,
  story,
  details,
  gifts,
  onPreviewTap,
}: {
  /** Confirmed design identity (S3 step 4); null = world palette. */
  design?: GuestDesign | null;
  event: Event;
  venue: Venue | null | undefined;
  sections: OccasionSection[];
  programme: CeremonyProgrammeItem[];
  photos: CeremonyPhoto[];
  directions: string | null;
  /** Place exactly as the host typed it (no hall needed). */
  placeLabel?: string;
  locationNote?: string;
  /** Invite35 restored chapters — host words only, absent =
   *  no chapter. Gifts render only words the host typed. */
  story?: string;
  details?: {
    doorsTime?: string; dress?: string;
    parking?: string; children?: string;
  };
  gifts?: string;
  /** Host editor preview only: section taps open the editor;
   *  directions links must not navigate the host away. */
  onPreviewTap?: (part: PreviewPart) => void;
}) {
  const tap = (part: PreviewPart) => onPreviewTap
    ? { onClick: (e: React.MouseEvent) => { e.preventDefault(); onPreviewTap(part); },
        role: "button" as const, tabIndex: 0,
        onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPreviewTap(part); } } }
    : {};
  const { dict, lang } = useLang();
  const occasion = event.eventType as OccasionCeremonyKey;
  const config = occasionCeremonyConfig(occasion);
  const world = OCCASION_WORLDS[occasion];
  const palette = design ? occasionPaletteForDesign(design) : null;
  const composition = guestCompositionFor(design);
  const accentText = palette?.accentText ?? config.accentText;
  // Slice C chapter furniture from composition data; non-launch
  // occasions keep their plain sections until they inherit it.
  const comp = worldComposition(occasion);
  const frameClass = comp
    ? { "arch-paper": "", "ribbon-thread": styles.chapterRibbon,
        "poster-tier": styles.chapterTier, "folio-section": styles.chapterFolio }[comp.chapterFrame]
    : "";
  const markerClass = comp
    ? { diamond: styles.markerDiamond, knot: styles.markerKnot,
        candle: styles.markerCandle, rosette: styles.markerRosette }[comp.chapterMarker]
    : "";
  const photoClass = comp
    ? { arch: styles.photoArch, "soft-arch": styles.photoArch,
        "tilted-print": styles.photoTilt, framed: styles.photoFramed }[comp.photoShape]
    : "";
  const launch = isLaunchOccasion(occasion);
  const facts = launch ? "" : "font-serif";
  const chapterHead = (title: string) => (
    <h2
      className={launch ? worldStyles.chapterTitle : "eyebrow"}
      style={{ color: accentText }}
    >
      {comp && <span aria-hidden className={`${styles.chapterMarker} ${markerClass}`} />}
      {title}
    </h2>
  );
  const detailRows = [
    { label: dict.filmDoorsTime, value: details?.doorsTime },
    { label: dict.filmDress, value: details?.dress },
    { label: dict.filmParking, value: details?.parking },
    { label: dict.filmChildren, value: details?.children },
  ].filter((row) => row.value?.trim());
  const muted = palette?.muted ?? config.mutedText ?? world.palette.muted;
  const blocks: Partial<Record<OccasionSection, React.ReactNode>> = {
    story: sections.includes("story") && story?.trim() ? (
  <section data-reveal data-part="section" data-chapter="story" data-chapter-frame={comp?.chapterFrame ?? "plain"} className={`mt-12 ${frameClass}`} aria-label={onPreviewTap ? dict.designEditStory : dict.filmOurStory} {...tap("story")}>
    {chapterHead(dict.filmOurStory)}
    <p dir="auto" className={`mx-auto mt-5 max-w-sm break-words text-[17px] leading-relaxed ${facts}`}>
      {story}
    </p>
  </section>
    ) : null,
    details: sections.includes("details") && detailRows.length > 0 ? (
  <section data-reveal data-part="section" data-chapter="details" data-chapter-frame={comp?.chapterFrame ?? "plain"} className={`mt-12 ${frameClass} ${onPreviewTap ? "cursor-pointer" : ""}`} aria-label={onPreviewTap ? dict.editorSectionDetails : dict.ceremonyDetails} {...tap("details")}>
    {chapterHead(dict.ceremonyDetails)}
    <dl className="mx-auto mt-6 max-w-sm space-y-3 text-start">
      {detailRows.map((row) => (
        <div key={row.label} className="flex items-baseline justify-between gap-4">
          <dt className={`text-xs font-bold ${lang === "ar" ? "" : "uppercase tracking-wide"}`} style={{ color: accentText }}>{row.label}</dt>
          <dd dir="auto" className={`break-words text-base ${facts}`}><SansDigits text={row.value!} /></dd>
        </div>
      ))}
    </dl>
  </section>
    ) : null,
    gifts: sections.includes("gifts") && gifts?.trim() ? (
  <section data-reveal data-part="section" data-chapter="gifts" data-chapter-frame={comp?.chapterFrame ?? "plain"} className={`mt-12 ${frameClass} ${onPreviewTap ? "cursor-pointer" : ""}`} aria-label={onPreviewTap ? dict.editorSectionGifts : dict.filmGifts} {...tap("gifts")}>
    {chapterHead(dict.filmGifts)}
    <p dir="auto" className={`mx-auto mt-5 max-w-sm break-words text-[17px] leading-relaxed ${facts}`}>
      {gifts}
    </p>
  </section>
    ) : null,
    programme: sections.includes("programme") ? (
  <section data-reveal data-part="section" data-chapter="programme" data-chapter-frame={comp?.chapterFrame ?? "plain"} className={`mt-12 ${frameClass}`} aria-label={onPreviewTap ? dict.designEditProgramme : dict.worldProgrammeTitle} {...tap("programme")}>
    {chapterHead(dict.worldProgrammeTitle)}
    <ol
      className={`mx-auto mt-6 ${launch ? "max-w-sm" : "max-w-xs"} text-start ${
        config.programmeStyle === "ribbon-timeline"
          ? styles.progRibbon
          : config.programmeStyle === "henna-trail"
            ? styles.progTrail
            : ""
      }`}
    >
      {programme.map((item, i) => (
        <li
          key={i}
          className={launch ? worldStyles.progRow : `relative py-3 ps-8 ${
            config.programmeStyle === "agenda"
              ? styles.progAgendaRow
              : config.programmeStyle === "council"
                ? styles.progCouncilRow
                : ""
          }`}
        >
          {launch ? (
            <>
              <span className={`${worldStyles.progTime} text-sm`} style={{ color: accentText }}>
                {occasion === "graduation" && (
                  <span aria-hidden className={`${worldStyles.progNumeral} me-2`}><span dir="ltr">{i + 1}</span></span>
                )}
                {item.time?.trim() ? <SansDigits text={item.time} /> : null}
              </span>
              <span className="min-w-0">
                <span dir="auto" className="block break-words text-[17px] font-semibold leading-snug">{item.label}</span>
                {item.mapsUrl && (
                  <a href={item.mapsUrl} target="_blank" rel="noreferrer noopener"
                    className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
                    style={{ color: accentText }}>
                    {dict.filmDirections}
                  </a>
                )}
              </span>
            </>
          ) : (
            <>
          {comp?.chapterFrame === "folio-section" ? (
            <span aria-hidden className={styles.progNumeral} style={{ color: accentText }}>
              <span dir="ltr">{i + 1}</span>
            </span>
          ) : (config.programmeStyle === "ribbon-timeline" ||
            config.programmeStyle === "henna-trail" ||
            config.programmeStyle === "party" ||
            config.programmeStyle === "gentle") && (
            comp ? (
              <span aria-hidden className={`${styles.chapterMarker} ${markerClass} absolute start-0 top-4`} />
            ) : (
              <span aria-hidden className="absolute start-0 top-4 text-[9px]" style={{ color: accentText }}>
                ◆
              </span>
            )
          )}
          {item.time?.trim() ? (
            <span className="block text-xs font-bold" style={{ color: accentText }}>
              <SansDigits text={item.time} />
            </span>
          ) : null}
          <span className={`mt-0.5 block text-lg ${facts}`}>{item.label}</span>
          {item.mapsUrl && (
            <a
              href={item.mapsUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
              style={{ color: accentText }}
            >
              {dict.filmDirections}
            </a>
          )}
            </>
          )}
        </li>
      ))}
    </ol>
  </section>
    ) : null,
    location: sections.includes("location") && (venue || placeLabel || locationNote || directions) ? (
  <section data-reveal data-part="section" data-chapter="location" data-chapter-frame={comp?.chapterFrame ?? "plain"} className={`mt-12 ${frameClass}`} aria-label={onPreviewTap ? dict.designEditPlace : dict.worldLocationTitle} {...tap("location")}>
    {chapterHead(dict.worldLocationTitle)}
    {(venue || placeLabel) && (
      <p className={`mt-4 text-2xl font-semibold ${facts}`}>
        <bdi>{venue ? venueName(venue, lang) : placeLabel}</bdi>
      </p>
    )}
    {venue && (
      <p className="mt-1 text-sm" style={{ color: muted }}>
        <bdi>{venueCity(venue, lang)}</bdi>
      </p>
    )}
    {locationNote && (
      <p dir="auto" className="mx-auto mt-3 max-w-sm text-sm leading-relaxed" style={{ color: muted }}>
        {locationNote}
      </p>
    )}
    {venue?.photo && (
      <figure className={`relative mx-auto mt-6 aspect-[16/10] overflow-hidden ${photoClass || "rounded-xl"}`}>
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
          className={`${motion.pressable} btn-secondary inline-flex min-h-11 items-center rounded-full border px-6 py-3 text-sm font-bold`}
          style={{ borderColor: `${palette?.accent ?? world.palette.accent}99`, color: accentText }}
        >
          {dict.filmDirections}
        </a>
      </p>
    )}
  </section>
    ) : null,
    gallery: sections.includes("gallery") ? (
  <section data-reveal data-part="section" data-chapter="gallery" data-chapter-frame={comp?.chapterFrame ?? "plain"} className={`mt-12 ${frameClass}`} aria-label={onPreviewTap ? dict.designEditPhoto : dict.ceremonyMoments} {...tap("photo")}>
    {chapterHead(dict.ceremonyMoments)}
    <div className="mt-6 flex snap-x gap-4 overflow-x-auto pb-2">
      {photos.slice(1).map((photo, i) => (
        <figure key={i} className={`${motion.lift} w-52 shrink-0 snap-center`}>
          <Image
            src={photo.src}
            alt={photo.caption || event.name}
            width={448}
            height={560}
            loading="lazy"
            unoptimized={photo.src.startsWith("data:")}
            data-part="gallery-photo" className={`aspect-[4/5] w-full object-cover ${photoClass || "rounded-md"}`}
            style={{ objectPosition: focalObjectPosition(photo) }}
          />
          {photo.caption && (
            <figcaption className={`mt-2 text-sm ${launch ? "" : "font-serif italic"}`} style={{ color: muted }}>
              {photo.caption}
            </figcaption>
          )}
        </figure>
      ))}
    </div>
  </section>
    ) : null,
  };
  // Host editor order (slice A): render exactly the sequence
  // they arranged; hero/countdown live in the card above.
  return (
    <div className={pattern.root} data-layout={composition?.layout ?? undefined}>
      {sections.map((id) => <div key={id}>{blocks[id] ?? null}</div>)}
      {/* Slice C close: the world's marker, small, and the name —
          the invitation ends in its own world, not mid-scroll. */}
      {comp && (
        <p data-chapter="close" className="mt-14 text-center">
          <span aria-hidden className={`${styles.chapterMarker} ${markerClass}`} />
          <span dir="auto" className={`block break-words text-lg font-semibold ${facts}`}>
            <SansDigits text={event.name} />
          </span>
        </p>
      )}
    </div>
  );
}
