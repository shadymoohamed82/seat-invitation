/**
 * Occasion ceremony sections below the hero card — programme,
 * place and gallery, each in the occasion's own shape and each
 * present only when the host added its data. Split from
 * OccasionCeremony so both files stay small and single-purpose.
 */
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { SansDigits } from "@/components/ui";
import { venueCity, venueName } from "@/lib/i18n-client";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import type { Event, Venue } from "@/lib/types";
import type { CeremonyPhoto, CeremonyProgrammeItem } from "./ceremony-logic";
import {
  occasionCeremonyConfig,
  type OccasionCeremonyKey,
  type OccasionSection,
} from "./occasion-ceremony-logic";
import styles from "./occasion-ceremony.module.css";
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
  const muted = palette?.muted ?? config.mutedText ?? world.palette.muted;
  const blocks: Partial<Record<OccasionSection, React.ReactNode>> = {
    programme: sections.includes("programme") ? (
  <section data-reveal data-part="section" className="mt-12" aria-label={onPreviewTap ? dict.designEditProgramme : dict.worldProgrammeTitle} {...tap("programme")}>
    <h2 className="eyebrow" style={{ color: accentText }}>{dict.worldProgrammeTitle}</h2>
    <ol
      className={`mx-auto mt-6 max-w-xs text-start ${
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
          className={`relative py-3 ps-8 ${
            config.programmeStyle === "agenda"
              ? styles.progAgendaRow
              : config.programmeStyle === "council"
                ? styles.progCouncilRow
                : ""
          }`}
        >
          {(config.programmeStyle === "ribbon-timeline" ||
            config.programmeStyle === "henna-trail" ||
            config.programmeStyle === "party" ||
            config.programmeStyle === "gentle") && (
            <span
              aria-hidden
              className="absolute start-0 top-4 text-[9px]"
              style={{ color: accentText }}
            >
              ◆
            </span>
          )}
          <span className="block text-xs font-bold tracking-wide" style={{ color: accentText }}>
            <SansDigits text={item.time} />
          </span>
          <span className="mt-0.5 block font-serif text-lg">{item.label}</span>
          {item.mapsUrl && (
            <a
              href={item.mapsUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-1 inline-block text-sm font-semibold underline underline-offset-4"
              style={{ color: accentText }}
            >
              {dict.filmDirections}
            </a>
          )}
        </li>
      ))}
    </ol>
  </section>
    ) : null,
    location: sections.includes("location") && (venue || placeLabel || locationNote || directions) ? (
  <section data-reveal data-part="section" className="mt-12" aria-label={onPreviewTap ? dict.designEditPlace : dict.worldLocationTitle} {...tap("location")}>
    <h2 className="eyebrow" style={{ color: accentText }}>{dict.worldLocationTitle}</h2>
    {(venue || placeLabel) && (
      <p className="mt-4 font-serif text-2xl font-semibold">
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
          style={{ borderColor: `${palette?.accent ?? world.palette.accent}99`, color: accentText }}
        >
          {dict.filmDirections}
        </a>
      </p>
    )}
  </section>
    ) : null,
    gallery: sections.includes("gallery") ? (
  <section data-reveal data-part="section" className="mt-12" aria-label={onPreviewTap ? dict.designEditPhoto : dict.ceremonyMoments} {...tap("photo")}>
    <h2 className="eyebrow" style={{ color: accentText }}>{dict.ceremonyMoments}</h2>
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
            data-part="gallery-photo" className="aspect-[4/5] w-full rounded-md object-cover"
            style={{ objectPosition: focalObjectPosition(photo) }}
          />
          {photo.caption && (
            <figcaption className="mt-2 font-serif text-sm italic" style={{ color: muted }}>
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
    </div>
  );
}
