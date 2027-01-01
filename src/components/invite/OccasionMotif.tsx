/**
 * Occasion objects — one distinct mark per ceremony, drawn in our
 * own line language (hairline + diamond family), never a copied
 * studio ornament and never an emoji. For the launch worlds the
 * mark IS the closed object's distinct element (rose sprig,
 * candle row, stage light), sized like an object in the
 * ceremony, not an icon on a card. Colour arrives as currentColor
 * from the ceremony's measured accent; decorative (the occasion
 * is named in words beside it).
 */
import type { ReactNode } from "react";
import type { OccasionCeremonyKey } from "./occasion-ceremony-logic";
import styles from "./occasion-ceremony.module.css";
import world from "./occasion-worlds.module.css";

/** Rose Garden: two authored roses on one stem with leaves —
 *  a garden sprig, not ring clip-art. They settle once on open. */
function RoseSprig() {
  const rose = (cx: number, cy: number, r: number) => (
    <g>
      {[0, 72, 144, 216, 288].map((deg) => (
        <ellipse key={deg} cx={cx} cy={cy - r * 0.45} rx={r * 0.44} ry={r * 0.74}
          fill="currentColor" opacity=".55" stroke="none"
          transform={`rotate(${deg} ${cx} ${cy})`} />
      ))}
      <circle cx={cx} cy={cy} r={r * 0.3} fill="currentColor" stroke="none" />
    </g>
  );
  return (
    <svg viewBox="0 0 110 84" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M55 82 C54 62 52 48 44 36 M55 82 C58 64 64 52 72 42" strokeLinecap="round" opacity=".7" />
      <path d="M54 66 C42 64 34 57 31 47 C42 48 50 55 54 66Z" fill="currentColor" opacity=".28" stroke="none" />
      <path d="M57 72 C68 71 76 65 79 56 C69 56 61 62 57 72Z" fill="currentColor" opacity=".2" stroke="none" />
      <g className={world.ringL}>{rose(40, 26, 15)}</g>
      <g className={world.ringR}>{rose(74, 34, 11)}</g>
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
      fill="#ffe45e"
      stroke="none"
    />
  );
  return (
    <svg viewBox="0 0 110 84" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      {flame(28, 16)}
      {flame(55, 6)}
      {flame(82, 16)}
      <path d="M21 38h14v34H21zM48 28h14v44H48zM75 38h14v34H75z" fill="#fff8ec" fillOpacity=".92" stroke="none" />
      <path d="M10 76h90" strokeLinecap="round" />
      {lit && (
        <g className={world.confettiBurst} stroke="none">
          <circle cx="8" cy="20" r="3" fill="#ffe45e" />
          <circle cx="102" cy="14" r="3.4" fill="#ffe45e" />
          <rect x="94" y="34" width="6" height="3" rx="1.5" fill="#ff8ac2" transform="rotate(24 97 35)" />
          <rect x="2" y="44" width="6" height="3" rx="1.5" fill="#ffb03a" transform="rotate(-20 5 45)" />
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

/** Violet Academic night: a stage arch with one beam of light
 *  falling on a single star — the name being called. */
function StageLight() {
  return (
    <svg viewBox="0 0 110 92" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className={world.stageGlow}>
      <path d="M18 88V44a37 34 0 0 1 74 0v44" opacity=".85" />
      <path d="M30 88V48a25 22 0 0 1 50 0v40" opacity=".4" />
      <path d="M55 14 L38 82h34z" fill="currentColor" opacity=".16" stroke="none" />
      <path d="M55 52l2.6 5.6 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6-4.4-4.2 6-.8z" fill="currentColor" stroke="none" />
      <path d="M12 88h86" strokeLinecap="round" />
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
  if (occasion === "graduation") return null;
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
      {occasion === "engagement" && <RoseSprig />}
      {occasion === "katb-kitab" && <ArchDiamond />}
      {occasion === "henna" && <Paisley />}
      {occasion === "birthday" && <Candles lit={lit} />}
      {occasion === "graduation" && <StageLight />}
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
    // Design40: the ribbon is real — a deep-rose band crossing
    // the whole sheet below the script names, knot at its centre;
    // date and reply sit under the band. No arch outline.
    return (
      <span data-closed={occasion} className={`${styles.closedVeil} relative flex flex-1 flex-col items-center px-6 pb-6 pt-8 text-center`}>
        {eyebrow}
        <span data-part="motif" style={{ color: accentText }} className="mt-3 block w-16">
          <OccasionMotif occasion={occasion} lit={false} />
        </span>
        <span className="mt-2">{names}</span>
        <span aria-hidden data-part="ribbon" className={`${styles.ribbonCross} mt-6`} />
        <span className="mt-6" style={{ color: muted }}>{dateWords}</span>
        <span className="mt-2">{sealedLine}</span>
        {addressee && <span className="mt-2">{addressee}</span>}
        <span className="mt-auto w-full self-stretch pt-6">{tapPill}</span>
      </span>
    );
  }
  if (occasion === "birthday") {
    // Party Poster: poster name on the sunset field, candles
    // unlit, date on the warm ticket at the foot.
    // Design40 poster: start-aligned huge names on the sunset,
    // candles as the one distinct element, date in poster ink —
    // no ticket stub, no cream card stitched underneath.
    return (
      <span data-closed={occasion} className={`${styles.closedVeil} relative flex flex-1 flex-col items-start px-6 pb-6 pt-8 text-start`}>
        {eyebrow}
        <span className="mt-3">{names}</span>
        <span data-part="motif" style={{ color: accentText }} className="mt-4 block w-36">
          <OccasionMotif occasion={occasion} lit={false} />
        </span>
        <span className="mt-5">{dateWords}</span>
        <span className="mt-2">{sealedLine}</span>
        {addressee && <span className="mt-2">{addressee}</span>}
        <span className="mt-auto w-full self-stretch pt-6">{tapPill}</span>
      </span>
    );
  }
  if (occasion === "graduation") {
    // Violet Academic: stage light on violet night, engraved
    // name, date set on the lavender plaque.
    // Design40 certificate: double-rule frame with corner marks,
    // medallion centre, date as a certificate stamp line — never
    // a lavender UI chip.
    return (
      <span data-closed={occasion} className={`${styles.closedVeil} relative flex flex-1 flex-col items-center px-6 pb-6 pt-8 text-center`}>
        <span aria-hidden className={`${styles.corner} ${styles.cornerTL}`} />
        <span aria-hidden className={`${styles.corner} ${styles.cornerTR}`} />
        <span aria-hidden className={`${styles.corner} ${styles.cornerBL}`} />
        <span aria-hidden className={`${styles.corner} ${styles.cornerBR}`} />
        {eyebrow}
        <span data-part="motif" style={{ color: accentText }} className="mt-3 block w-28">
          <OccasionMotif occasion={occasion} lit={false} />
        </span>
        <span className="mt-3">{names}</span>
        <span aria-hidden className={`${styles.folioFold} mt-5 w-full`} />
        <span className={`${styles.dateStamp} mt-5`}>{dateWords}</span>
        <span className="mt-3">{sealedLine}</span>
        {addressee && <span className="mt-3">{addressee}</span>}
        <span className="mt-auto w-full self-stretch pt-6">{tapPill}</span>
      </span>
    );
  }
  return (
    <span className={`${styles.closedVeil} relative flex flex-1 flex-col items-center px-6 pb-6 pt-8`}>
      <span data-part="motif" style={{ color: accentText }} className="block w-24">
        <OccasionMotif occasion={occasion} lit={false} />
      </span>
      <span className="mt-7">{eyebrow}</span>
      <span className="mt-4">{names}</span>
      <span className="mt-4" style={{ color: muted }}>{dateWords}</span>
      <span className="mt-7">{sealedLine}</span>
      {addressee && <span className="mt-3">{addressee}</span>}
      <span className="mt-auto w-full self-stretch pt-6">{tapPill}</span>
    </span>
  );
}
