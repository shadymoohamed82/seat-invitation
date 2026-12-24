/**
 * Occasion objects — one distinct mark per ceremony, drawn in our
 * own line language (hairline + diamond family), never a copied
 * studio ornament and never an emoji. For the launch worlds the
 * mark IS the closed object's distinct element (ribbon knot's
 * rings, candle row, folio rosette), sized like an object in the
 * ceremony, not an icon on a card. Colour arrives as currentColor
 * from the ceremony's measured accent; decorative (the occasion
 * is named in words beside it).
 */
import type { ReactNode } from "react";
import type { OccasionCeremonyKey } from "./occasion-ceremony-logic";
import styles from "./occasion-ceremony.module.css";

function Rings() {
  return (
    <svg viewBox="0 0 96 56" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="38" cy="34" r="17" />
      <circle cx="58" cy="34" r="17" />
      <path d="M48 6l5 7-5 7-5-7z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function ArchDiamond() {
  return (
    <svg viewBox="0 0 72 72" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M14 66V34a22 22 0 0 1 44 0v32" />
      <path d="M22 66V36a14 14 0 0 1 28 0v30" opacity=".55" />
      <path d="M36 30l6 8-6 8-6-8z" fill="currentColor" stroke="none" />
      <path d="M8 66h56" />
    </svg>
  );
}

function Paisley() {
  return (
    <svg viewBox="0 0 72 84" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M46 6c14 12 16 30 8 44-7 12-22 18-34 12C9 57 5 43 12 33c6-9 18-10 24-3 5 6 3 14-3 17" />
      <circle cx="34" cy="46" r="4" fill="currentColor" stroke="none" />
      <circle cx="52" cy="24" r="2.4" fill="currentColor" stroke="none" />
      <circle cx="20" cy="66" r="2.4" fill="currentColor" stroke="none" />
      <circle cx="58" cy="52" r="2.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Candles({ lit }: { lit: boolean }) {
  const flame = (cx: number, top: number) => (
    <path
      className={lit ? styles.flame : styles.flameUnlit}
      d={`M${cx} ${top}c4 6 4 11 0 15-4-4-4-9 0-15z`}
      fill="currentColor"
      stroke="none"
    />
  );
  return (
    <svg viewBox="0 0 110 84" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      {flame(28, 16)}
      {flame(55, 6)}
      {flame(82, 16)}
      <path d="M21 38h14v34H21zM48 28h14v44H48zM75 38h14v34H75z" />
      <path d="M10 76h90" strokeLinecap="round" />
    </svg>
  );
}

/** Graduation's object is the rosette seal on the folio — ring,
 *  inner ring, diamond heart, ribbon tails. Not a cap icon: the
 *  stamp of pride the folio reveals when it opens. */
function Rosette() {
  return (
    <svg viewBox="0 0 96 104" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M36 62l-8 34 14-8 6 10 4-30" strokeLinejoin="round" />
      <path d="M60 62l8 34-14-8-6 10-4-30" strokeLinejoin="round" />
      <circle cx="48" cy="40" r="30" />
      <circle cx="48" cy="40" r="21" opacity=".55" />
      <path d="M48 28l8 12-8 12-8-12z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Moon() {
  return (
    <svg viewBox="0 0 88 72" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M58 8a27 27 0 1 0 22 42A31 31 0 0 1 58 8z" />
      <path d="M70 10l1.8 4.6L76.5 16l-4.7 1.6L70 22l-1.8-4.4L63.5 16l4.7-1.4z" fill="currentColor" stroke="none" />
      <circle cx="84" cy="34" r="2" fill="currentColor" stroke="none" />
      <circle cx="60" cy="58" r="2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function OccasionMotif({
  occasion,
  lit = true,
  className,
}: {
  occasion: OccasionCeremonyKey;
  /** Birthday only: candles light when the invitation opens. */
  lit?: boolean;
  className?: string;
}) {
  return (
    <span aria-hidden className={className} data-occasion-motif={occasion}>
      {occasion === "engagement" && <Rings />}
      {occasion === "katb-kitab" && <ArchDiamond />}
      {occasion === "henna" && <Paisley />}
      {occasion === "birthday" && <Candles lit={lit} />}
      {occasion === "graduation" && <Rosette />}
      {occasion === "baby-shower" && <Moon />}
    </span>
  );
}

/**
 * The closed object itself (design lane C): each launch world
 * arranges the same guest words around its own object — ribbon
 * crossing, candles on a tier, folio rosette — instead of one
 * skeleton recoloured. Non-launch occasions keep the generic
 * closed card until they inherit the composition contract.
 * Words arrive as slots from the ceremony (copy/data owner);
 * this file owns only the object's arrangement and silhouette.
 */
export function OccasionClosedObject({
  occasion, accentText, muted, eyebrow, names, dateWords, sealedLine,
  addressee, tapPill,
}: {
  occasion: OccasionCeremonyKey;
  accentText: string;
  muted: string;
  eyebrow: ReactNode;
  names: ReactNode;
  dateWords: ReactNode;
  sealedLine: ReactNode;
  addressee: ReactNode;
  tapPill: ReactNode;
}) {
  if (occasion === "engagement") {
    // Start-aligned editorial: eyebrow + stacked names, then the
    // ribbon crosses the whole card — knot at its centre — and
    // slides away on tap. Date and the one verb below it.
    return (
      <span className="relative flex flex-col items-start px-8 pb-12 pt-12">
        <span className={`${styles.closedVeil} flex flex-col items-start gap-4`}>
          {eyebrow}
          {names}
        </span>
        <span aria-hidden data-part="ribbon" className={`${styles.ribbonCross} my-8`} />
        <span className={`${styles.closedVeil} flex flex-col items-start gap-3`}>
          <span style={{ color: muted }}>{dateWords}</span>
          {sealedLine}
          {addressee}
          <span className="mt-3">{tapPill}</span>
        </span>
      </span>
    );
  }
  if (occasion === "birthday") {
    // Poster name, candle row standing on the tier block that
    // fills the card's foot; flames unlit until the tap.
    return (
      <span className={`${styles.closedVeil} relative flex flex-col items-center px-10 pb-12 pt-12`}>
        {eyebrow}
        <span className="mt-4">{names}</span>
        <span data-part="motif" style={{ color: accentText }} className="mt-8 block w-44">
          <OccasionMotif occasion={occasion} lit={false} />
        </span>
        <span className={`${styles.tierBlock} flex flex-col items-center gap-3`}>
          <span style={{ color: muted }}>{dateWords}</span>
          {sealedLine}
          {addressee}
          <span className="mt-2">{tapPill}</span>
        </span>
      </span>
    );
  }
  if (occasion === "graduation") {
    // Certificate folio: engraved name, fold hairline, the
    // rosette the folio reveals, date set as a stamp.
    return (
      <span className={`${styles.closedVeil} relative flex flex-col items-center px-10 pb-12 pt-14`}>
        {eyebrow}
        <span className="mt-5">{names}</span>
        <span aria-hidden className={`${styles.folioFold} mt-8`} />
        <span data-part="motif" style={{ color: accentText }} className="mt-6 block w-24">
          <OccasionMotif occasion={occasion} lit={false} />
        </span>
        <span className={`${styles.dateStamp} mt-7`}>
          {dateWords}
        </span>
        <span className="mt-6">{sealedLine}</span>
        {addressee && <span className="mt-3">{addressee}</span>}
        <span className="mt-6">{tapPill}</span>
      </span>
    );
  }
  return (
    <span className={`${styles.closedVeil} relative flex flex-col items-center px-10 pb-12 pt-12`}>
      <span data-part="motif" style={{ color: accentText }} className="block w-24">
        <OccasionMotif occasion={occasion} lit={false} />
      </span>
      <span className="mt-7">{eyebrow}</span>
      <span className="mt-4">{names}</span>
      <span className="mt-4" style={{ color: muted }}>{dateWords}</span>
      <span className="mt-7">{sealedLine}</span>
      {addressee && <span className="mt-3">{addressee}</span>}
      <span className="mt-5">{tapPill}</span>
    </span>
  );
}
