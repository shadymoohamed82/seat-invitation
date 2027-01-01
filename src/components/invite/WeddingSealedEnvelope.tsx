"use client";

/** Sealed object: names/date/place/seal, one tap opens.
 *  Pure presentation; parent owns state and music. */
import type { CSSProperties, RefObject } from "react";
import Image from "next/image";
import { SansDigits } from "@/components/ui";
import type { Dict } from "@/lib/i18n-client";
import type { VenueTheme } from "@/lib/types";
import { sealInitials } from "@/components/wedding-film/film-sections";
import { formatCeremonyDate, type CeremonyPhoto, type WeddingWorldId } from "./ceremony-logic";
import { focalObjectPosition } from "@/lib/shared/photo-focal";
import { WorldDivider, WorldSealedMaterial } from "./wedding-worlds";
import styles from "./wedding-ceremony.module.css";

export const WORLD_CLASS: Record<WeddingWorldId, string> = {
  linen: styles.worldLinen,
  kosha: styles.worldKosha,
  "dusk-bank": styles.worldDusk,
  winter: styles.worldWinter,
};

export default function WeddingSealedEnvelope({
  cover, world, opening, theme, gold, nameFont, eventName, date,
  locale, guestName, venueText, dict, vars, layout, designId, seal, motif,
  musicSrc, audioRef, onOpen,
}: {
  cover?: CeremonyPhoto;
  world: WeddingWorldId;
  opening: boolean;
  theme: VenueTheme;
  gold: string;
  nameFont: string;
  eventName: string;
  date: Date;
  locale: string;
  guestName?: string;
  /** Place on the cover (names/date/place/seal in first screen). */
  venueText?: string | null;
  dict: Dict;
  vars: CSSProperties;
  layout?: string;
  designId?: string | null;
  seal?: string;
  motif?: string;
  musicSrc?: string | null;
  audioRef: RefObject<HTMLAudioElement | null>;
  onOpen: () => void;
}) {
  const dusk = world === "dusk-bank";
  const startAligned = dusk || world === "linen";
  const winter = world === "winter";
  return (
    <div
      className={`${styles.world} ${WORLD_CLASS[world]} ${winter ? styles.winter : ""} ${styles.archGlow} mx-auto w-full max-w-md`}
      style={vars}
      data-layout={layout ?? undefined}
      data-design={designId ?? undefined}
      data-world={world}
      data-seal={seal ?? undefined}
      data-motif={motif ?? undefined}
    >
      {musicSrc && <audio ref={audioRef} src={musicSrc} preload="none" loop />}
      <button
        type="button"
        data-ceremony-seal
        data-part="card"
        onClick={onOpen}
        // No aria-label: the accessible name IS the visible
        // content — WCAG 2.5.3 label-in-name by construction.
        className={`${styles.envelope} ${styles.sealedCard} ${styles.paper} ${styles.innerFrame} ${opening ? styles.opening : ""} flex w-full flex-col overflow-hidden border px-6 pb-8 pt-8 shadow-sm ${startAligned ? "items-start text-start" : "items-center text-center"}`}
        style={{
          borderColor: `${theme.gold}59`,
          backgroundColor: theme.surface,
          color: theme.ink,
          boxShadow: "0 24px 54px -28px rgba(40,30,18,.55)",
        }}
      >
        <WorldSealedMaterial world={world} opening={opening} />

        {/* The sealed object's keepsake: instant print (linen),
            arch portrait under the roses (kosha), horizon print
            (dusk), veiled cover (winter) — or the world's own
            no-photo beauty, equal and complete. */}
        <span data-part="cover" className={`relative z-[2] block ${world === "kosha" ? "mt-8" : world === "linen" ? "mt-4" : "mt-3"}`}>
          {cover ? (
            world === "linen" ? (
              <span className={`${styles.instantPrint} block w-36`}>
                <Image src={cover.src} alt="" width={640} height={640}
                  unoptimized={cover.src.startsWith("data:")}
                  className="aspect-square w-full object-cover"
                  style={{ objectPosition: focalObjectPosition(cover) }} />
              </span>
            ) : (
              <Image src={cover.src} alt="" width={640} height={800}
                unoptimized={cover.src.startsWith("data:")}
                className={`${styles.archPhoto} aspect-[4/5] object-cover ${dusk ? "w-48" : "w-36"}`}
                style={{ objectPosition: focalObjectPosition(cover) }} />
            )
          ) : winter ? (
            <span className="relative block h-32 w-56 overflow-hidden">
              <svg viewBox="0 0 320 208" preserveAspectRatio="xMidYMax meet"
                className="absolute inset-x-0 bottom-0 mx-auto h-full" fill="none"
                stroke={theme.gold} aria-hidden>
                <path d="M36 208V104a124 96 0 0 1 248 0v104" strokeWidth="1.4" opacity=".65" />
                <path d="M64 208V110a96 78 0 0 1 192 0v98" strokeWidth="1.1" opacity=".45" />
                <path d="M92 208V118a68 58 0 0 1 136 0v90" strokeWidth="1" opacity=".3" />
              </svg>
              <span className={`${styles.veil} absolute inset-0`} />
            </span>
          ) : null}
        </span>

        <span aria-hidden data-part="seal" className={`${styles.seal} relative z-10 -mt-8`}>
          <span className={`${styles.sealRing} ${styles.sealWax}`} />
          <span className={`${styles.sealInitials} relative font-serif text-xl font-bold`}>
            {sealInitials(eventName)}
          </span>
          <span aria-hidden className={styles.sealStud} />
        </span>

        <span data-part="eyebrow" className={`${styles.eyebrowRow} relative z-[2] mt-4`} style={{ color: gold }}>
          <span aria-hidden className={styles.eyebrowLine} />
          <span className="eyebrow">{dict.cordiallyInvited}</span>
          <span aria-hidden className={styles.eyebrowLine} />
        </span>
        <span dir="auto" data-part="names"
          className={`${styles.names} ${nameFont} relative z-[2] mt-3 max-w-full break-words`}>
          <SansDigits text={eventName} />
        </span>
        <span data-part="divider" className="relative z-[2] mt-4">
          <WorldDivider world={world} />
        </span>
        <span className={`${styles.dateLine} relative z-[2] mt-3 text-[15px]`}>
          <bdi>
{formatCeremonyDate(date, locale)}
          </bdi>
        </span>
        {venueText && (
          <span data-part="venue" className={`${styles.venueLine} relative z-[2] mt-2`} style={{ color: theme.muted }}>
            <bdi>{venueText}</bdi>
          </span>
        )}
        {guestName && (
          <span data-sealed-addressee dir="auto"
            className="relative z-[2] mt-3 max-w-full break-words text-lg font-bold">
            {dict.ceremonyForGuest.replace("{name}", guestName)}
          </span>
        )}
        <span className={`${styles.tapPill} relative z-[2] mt-4 w-full text-center`}>
          {dict.filmTapToOpen}
        </span>
      </button>
    </div>
  );
}
