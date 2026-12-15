/**
 * Occasion motifs — one distinct mark per ceremony, drawn in our
 * own line language (hairline + diamond family), never a copied
 * studio ornament and never an emoji. Colour arrives as
 * currentColor from the ceremony's measured accent; the mark is
 * decorative (the occasion is named in words beside it).
 */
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

function Cap() {
  return (
    <svg viewBox="0 0 104 64" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M52 12L98 30 52 48 6 30z" />
      <path d="M28 39v13c0 6 48 6 48 0V39" />
      <path d="M98 30v18" />
      <circle cx="98" cy="53" r="3.4" fill="currentColor" stroke="none" />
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
      {occasion === "graduation" && <Cap />}
      {occasion === "baby-shower" && <Moon />}
    </span>
  );
}
