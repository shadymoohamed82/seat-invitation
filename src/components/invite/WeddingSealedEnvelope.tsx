"use client";

/**
 * Sealed envelope — the wedding guest's first object, extracted
 * from WeddingCeremony (file-size ratchet, 2026-12-20) with no
 * behaviour change: the couple's photo under a vellum veil (or
 * arch line-art), the initials seal on its boundary, names/date,
 * and the one tap-to-open step. Pure presentation; the parent
 * owns state, music and the opening ritual.
 */
import type { CSSProperties, RefObject } from "react";
import Image from "next/image";
import { SansDigits } from "@/components/ui";
import type { Dict } from "@/lib/i18n-client";
import type { VenueTheme } from "@/lib/types";
import { sealInitials } from "@/components/wedding-film/film-sections";
import type { CeremonyPhoto } from "./ceremony-logic";
import { focalObjectPosition } from "@/lib/shared/photo-focal";
import pattern from "./pattern-layout.module.css";
import styles from "./wedding-ceremony.module.css";

export default function WeddingSealedEnvelope({
  cover, winter, opening, theme, gold, nameFont, eventName, date,
  locale, guestName, dict, vars, layout, designId, seal, motif,
  recomposed, musicSrc, audioRef, onOpen,
}: {
  cover?: CeremonyPhoto;
  winter: boolean;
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
  recomposed: boolean;
  musicSrc?: string | null;
  audioRef: RefObject<HTMLAudioElement | null>;
  onOpen: () => void;
}) {
  return (
  <div className={`${pattern.root} ${styles.archGlow} mx-auto w-full max-w-md`} style={vars} data-layout={layout ?? undefined} data-design={designId ?? undefined} data-seal={seal ?? undefined} data-motif={motif ?? undefined}>
    {musicSrc && <audio ref={audioRef} src={musicSrc} preload="none" loop />}
    <button
      type="button"
      data-ceremony-seal
      data-part="card"
      onClick={onOpen}
      // No aria-label: the accessible name IS the visible
      // content (eyebrow, names, date, sealed line, addressee,
      // tap pill) — WCAG 2.5.3 label-in-name by construction
      // (axe studio EN/AR label-content-name-mismatch).
      className={`${styles.envelope} ${styles.paper} ${styles.innerFrame} ${winter ? styles.winter : ""} ${opening ? styles.opening : ""} flex w-full flex-col items-center overflow-hidden border px-6 pb-12 shadow-sm`}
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
      <span aria-hidden data-part="cover" className="relative -mx-6 -mt-0 block h-52 w-[calc(100%+3rem)] shrink-0 overflow-hidden">
        {cover ? (
          <Image src={cover.src} alt="" width={720} height={540} unoptimized={cover.src.startsWith("data:")} className="h-full w-full object-cover" style={{ objectPosition: focalObjectPosition(cover) }} />
        ) : (
          <span className="absolute inset-0" style={{ background: `radial-gradient(ellipse 70% 90% at 50% 110%, ${theme.gold}33, transparent 70%)` }}>
            <svg viewBox="0 0 320 208" preserveAspectRatio="xMidYMax meet" className="absolute inset-x-0 bottom-0 mx-auto h-full" fill="none" stroke={theme.gold} aria-hidden>
              <path d="M36 208V104a124 96 0 0 1 248 0v104" strokeWidth="1.4" opacity=".65" />
              <path d="M64 208V110a96 78 0 0 1 192 0v98" strokeWidth="1.1" opacity=".45" />
              <path d="M92 208V118a68 58 0 0 1 136 0v90" strokeWidth="1" opacity=".3" />
              <path d="M160 44l7 10-7 10-7-10z" fill={theme.gold} stroke="none" opacity=".8" />
            </svg>
          </span>
        )}
        <span aria-hidden className={`${styles.sparkles} absolute inset-0`} />
        <span className={`${styles.veil} absolute inset-0`} />
        {winter && <span aria-hidden className={`${styles.winterSnow} absolute inset-0`} />}
        {winter && <span aria-hidden className={`${styles.candleGlow} absolute inset-0`} />}
      </span>
      <span aria-hidden data-part="seal" className={`${styles.seal} relative z-10 -mt-9`}>
        <span className={`${styles.sealRing} ${styles.sealWax}`} />
        <span className={`${styles.sealInitials} relative font-serif text-xl font-bold`} style={{ color: "var(--ink-on-gold)" }}>
          {sealInitials(eventName)}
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
        className={`${styles.names} ${nameFont} relative mt-4 break-words`}
      >
        <SansDigits text={eventName} />
      </span>
      <span aria-hidden data-part="divider" className="relative mt-5 flex items-center gap-3" style={{ color: theme.gold }}>
        <span className="h-px w-12" style={{ background: `linear-gradient(to right, transparent, ${theme.gold})` }} />
        <span data-part="divider-glyph" className="text-[9px]">◆</span>
        <span className="h-px w-12" style={{ background: `linear-gradient(to left, transparent, ${theme.gold})` }} />
      </span>
      <span className={`${styles.dateLine} relative mt-4 text-[15px] font-bold`}>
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
        <span data-sealed-addressee dir="auto" className="relative mt-3 break-words font-serif text-lg font-semibold">
          {dict.ceremonyForGuest.replace("{name}", guestName)}
        </span>
      )}
      <span
        className={`${styles.tapPill} relative mt-6 max-w-full rounded-full px-7 py-3 text-center font-extrabold`}
      >
        {dict.filmTapToOpen}
      </span>
    </button>
  </div>
  );
}
