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
import world from "./occasion-worlds.module.css";

/** Invite35 Rose Garden: interlocked rings — the rear ring is
 *  broken where the front ring passes over it (a weave, not two
 *  circles side by side). They lock once on open, then still. */
function Rings() {
  return (
    <svg viewBox="0 0 96 60" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
      <g className={world.ringL}>
        <circle cx="37" cy="36" r="17" />
      </g>
      <g className={world.ringR}>
        <path d="M51.8 51.4A17 17 0 1 0 45.1 45.8" strokeLinecap="round" />
      </g>
      <path d="M48 4l5.5 7.5L48 19l-5.5-7.5z" fill="currentColor" stroke="none" />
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
      {lit && (
        <g className={world.confettiBurst} stroke="none">
          <circle cx="8" cy="20" r="3" fill="#ffe45e" />
          <circle cx="102" cy="14" r="3.4" fill="#7dd7ff" />
          <rect x="94" y="34" width="6" height="3" rx="1.5" fill="#ff8ac2" transform="rotate(24 97 35)" />
          <rect x="2" y="44" width="6" height="3" rx="1.5" fill="#c8f542" transform="rotate(-20 5 45)" />
          <circle cx="55" cy="2" r="2.6" fill="#fff8ec" />
        </g>
      )}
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

/** Invite35 Violet Academic crest: shield, open book, star —
 *  academic pride, not a cap icon and not a wedding seal. */
function Crest() {
  return (
    <svg viewBox="0 0 96 104" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden className={world.crestGlow}>
      <path d="M48 6l34 10v34c0 24-15 40-34 48C29 90 14 74 14 50V16z" strokeLinejoin="round" />
      <path d="M48 15l25 7.5V50c0 19-11 31.5-25 38.5C34 81.5 23 69 23 50V22.5z" opacity=".5" strokeLinejoin="round" />
      <path d="M48 34l3.2 6.8 7.3 1-5.3 5.1 1.3 7.3L48 50.7l-6.5 3.5 1.3-7.3-5.3-5.1 7.3-1z" fill="currentColor" stroke="none" />
      <path d="M30 66c6-3 12-3 18 0 6-3 12-3 18 0v10c-6-3-12-3-18 0-6-3-12-3-18 0z" strokeLinejoin="round" />
      <path d="M48 66v10" />
    </svg>
  );
}

export function CardVeil({ occasion }: { occasion: OccasionCeremonyKey }) {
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
      {occasion === "graduation" && <Crest />}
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
    // Rose Garden: garden arch, interlocked rings above the
    // script names, dawn material — the ring is the object.
    return (
      <span className={`${styles.closedVeil} relative flex flex-col items-center px-8 pb-12 pt-14 text-center`}>
        {eyebrow}
        <span data-part="motif" style={{ color: accentText }} className="mt-6 block w-24">
          <OccasionMotif occasion={occasion} lit={false} />
        </span>
        <span className="mt-5">{names}</span>
        <span className="mt-5" style={{ color: muted }}>{dateWords}</span>
        <span className="mt-3">{sealedLine}</span>
        {addressee && <span className="mt-3">{addressee}</span>}
        <span className="mt-7">{tapPill}</span>
      </span>
    );
  }
  if (occasion === "birthday") {
    // Party Poster: poster name on the sunset field, candles
    // unlit, date on the warm ticket at the foot.
    return (
      <span className={`${styles.closedVeil} relative flex flex-col items-center px-8 pb-10 pt-12 text-center`}>
        {eyebrow}
        <span className="mt-4">{names}</span>
        <span data-part="motif" style={{ color: accentText }} className="mt-7 block w-44">
          <OccasionMotif occasion={occasion} lit={false} />
        </span>
        <span className={`${world.ticket} mt-7 flex w-full flex-col items-center gap-2.5`}>
          {dateWords}
          {sealedLine}
          {addressee}
          <span className="mt-1.5">{tapPill}</span>
        </span>
      </span>
    );
  }
  if (occasion === "graduation") {
    // Violet Academic: crest glowing on violet night, engraved
    // name, date set on the lavender plaque.
    return (
      <span className={`${styles.closedVeil} relative flex flex-col items-center px-8 pb-12 pt-12 text-center`}>
        {eyebrow}
        <span data-part="motif" style={{ color: accentText }} className="mt-6 block w-24">
          <OccasionMotif occasion={occasion} lit={false} />
        </span>
        <span className="mt-5">{names}</span>
        <span className={`${world.plaque} mt-7`}>{dateWords}</span>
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
