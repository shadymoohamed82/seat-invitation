"use client";

/**
 * Sealed object — the wedding guest's first thing, per world
 * (Invite35): a linen envelope with its flap and a pressed
 * flower / instant print; velvet panels under string lights
 * and a rose arch; a mashrabiya shadow over a dusk horizon;
 * Winter Arch preserved. Guest name before opening, names the
 * one distinct element, one tap opens (tap again while opening
 * skips straight in). Pure presentation; the parent owns state,
 * music and the opening ritual. Preview = published: the same
 * component the studio shows is the one guests tap.
 */
import type { CSSProperties, RefObject } from "react";
import Image from "next/image";
import { SansDigits } from "@/components/ui";
import type { Dict } from "@/lib/i18n-client";
import type { VenueTheme } from "@/lib/types";
import { sealInitials } from "@/components/wedding-film/film-sections";
import type { CeremonyPhoto, WeddingWorldId } from "./ceremony-logic";
import { focalObjectPosition } from "@/lib/shared/photo-focal";
import { PressedFlower, WorldDivider, WorldSealedMaterial } from "./wedding-worlds";
import styles from "./wedding-ceremony.module.css";

export const WORLD_CLASS: Record<WeddingWorldId, string> = {
  linen: styles.worldLinen,
  kosha: styles.worldKosha,
  "dusk-bank": styles.worldDusk,
  winter: styles.worldWinter,
};

export default function WeddingSealedEnvelope({
  cover, world, opening, theme, gold, nameFont, eventName, date,
  locale, guestName, dict, vars, layout, designId, seal, motif,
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
        className={`${styles.envelope} ${styles.sealedCard} ${styles.paper} ${styles.innerFrame} ${opening ? styles.opening : ""} flex w-full flex-col overflow-hidden border px-6 pb-11 pt-10 shadow-sm ${dusk ? "items-start text-start" : "items-center text-center"}`}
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
        <span data-part="cover" className={`relative z-[2] block ${world === "kosha" ? "mt-24" : world === "linen" ? "mt-20" : "mt-8"}`}>
          {cover ? (
            world === "linen" ? (
              <span className={`${styles.instantPrint} block w-44`}>
                <Image src={cover.src} alt="" width={640} height={640}
                  unoptimized={cover.src.startsWith("data:")}
                  className="aspect-square w-full object-cover"
                  style={{ objectPosition: focalObjectPosition(cover) }} />
              </span>
            ) : (
              <Image src={cover.src} alt="" width={640} height={800}
                unoptimized={cover.src.startsWith("data:")}
                className={`${styles.archPhoto} aspect-[4/5] object-cover ${dusk ? "w-56" : "w-44"}`}
                style={{ objectPosition: focalObjectPosition(cover) }} />
            )
          ) : world === "linen" ? (
            <span className={`${styles.pressedCard} flex w-52 items-end justify-center px-2 pb-1 pt-2`}>
              <span className="block w-14 -rotate-12 opacity-80"><PressedFlower className="w-full" /></span>
              <PressedFlower className={styles.pressedFlower} />
              <span className="block w-14 rotate-12 opacity-80"><PressedFlower className="w-full" /></span>
            </span>
          ) : winter ? (
            <span className="relative block h-44 w-64 overflow-hidden">
              <svg viewBox="0 0 320 208" preserveAspectRatio="xMidYMax meet"
                className="absolute inset-x-0 bottom-0 mx-auto h-full" fill="none"
                stroke={theme.gold} aria-hidden>
                <path d="M36 208V104a124 96 0 0 1 248 0v104" strokeWidth="1.4" opacity=".65" />
                <path d="M64 208V110a96 78 0 0 1 192 0v98" strokeWidth="1.1" opacity=".45" />
                <path d="M92 208V118a68 58 0 0 1 136 0v90" strokeWidth="1" opacity=".3" />
              </svg>
              <span aria-hidden className={`${styles.sparkles} absolute inset-0`} />
              <span className={`${styles.veil} absolute inset-0`} />
            </span>
          ) : (
            <span aria-hidden className="block h-28" />
          )}
        </span>

        <span aria-hidden data-part="seal" className={`${styles.seal} relative z-10 -mt-8`}>
          <span className={`${styles.sealRing} ${styles.sealWax}`} />
          <span className={`${styles.sealInitials} relative font-serif text-xl font-bold`}>
            {sealInitials(eventName)}
          </span>
          <span aria-hidden className={styles.sealStud} />
        </span>

        <span data-part="eyebrow" className={`${styles.eyebrowRow} relative z-[2] mt-7`} style={{ color: gold }}>
          <span aria-hidden className={styles.eyebrowLine} />
          <span className="eyebrow">{dict.cordiallyInvited}</span>
          <span aria-hidden className={styles.eyebrowLine} />
        </span>
        <span dir="auto" data-part="names"
          className={`${styles.names} ${nameFont} relative z-[2] mt-4 max-w-full break-words`}>
          <SansDigits text={eventName} />
        </span>
        <span data-part="divider" className="relative z-[2] mt-5">
          <WorldDivider world={world} />
        </span>
        <span className={`${styles.dateLine} relative z-[2] mt-4 text-[15px]`}>
          <bdi>
            {date.toLocaleDateString(locale, {
              weekday: "long", day: "numeric", month: "long", year: "numeric",
            })}
          </bdi>
        </span>
        <span className={`${styles.factText} relative z-[2] mt-5`} style={{ color: theme.muted }}>
          {dict.ceremonySealedLine}
        </span>
        {guestName && (
          <span data-sealed-addressee dir="auto"
            className="relative z-[2] mt-3 max-w-full break-words text-lg font-bold">
            {dict.ceremonyForGuest.replace("{name}", guestName)}
          </span>
        )}
        <span className={`${styles.tapPill} relative z-[2] mt-7 max-w-full rounded-full text-center`}>
          {dict.filmTapToOpen}
        </span>
      </button>
    </div>
  );
}
