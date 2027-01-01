/** Occasion scenes + closed objects. Launch worlds are places
 *  (rose garden, sunset party, violet stage); the scene is the
 *  distinct element, names the hero. Non-launch keep one mark. */
import type { ReactNode } from "react";
import type { OccasionCeremonyKey } from "./occasion-ceremony-logic";
import styles from "./occasion-ceremony.module.css";
import world from "./occasion-worlds.module.css";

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

function Candles() {
  const flame = (cx: number, top: number) => (
    <path
      className={styles.flameUnlit}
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
  className,
}: {
  occasion: OccasionCeremonyKey;
  className?: string;
}) {
  return (
    <span aria-hidden className={className} data-occasion-motif={occasion}>
      {occasion === "katb-kitab" && <ArchDiamond />}
      {occasion === "henna" && <Paisley />}
      {occasion === "birthday" && <Candles />}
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
      <span data-closed={occasion} className={`${styles.closedVeil} relative flex flex-1 flex-col items-center justify-center px-6 pb-6 pt-14 text-center`}>
        <OccasionScene occasion={occasion} />
        {eyebrow}
        <span className="mt-2">{names}</span>
        <span aria-hidden data-part="ribbon" className={`${styles.ribbonCross} mt-6`} />
        <span className="mt-8" style={{ color: muted }}>{dateWords}</span>
        <span className="mt-2">{sealedLine}</span>
        {addressee && <span className="mt-2">{addressee}</span>}
        <span className="mt-10 w-full self-stretch">{tapPill}</span>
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
      <span data-closed={occasion} className={`${styles.closedVeil} relative flex flex-1 flex-col items-start justify-center px-6 pb-6 pt-24 text-start`}>
        <OccasionScene occasion={occasion} />
        {eyebrow}
        <span className="mt-3">{names}</span>
        <span data-part="motif" style={{ color: accentText }} className="mt-4 block w-36">
          <OccasionMotif occasion={occasion} />
        </span>
        <span className="mt-8">{dateWords}</span>
        <span className="mt-2">{sealedLine}</span>
        {addressee && <span className="mt-2">{addressee}</span>}
        <span className="mt-10 w-full self-stretch">{tapPill}</span>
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
      <span data-closed={occasion} className={`${styles.closedVeil} relative flex flex-1 flex-col items-center justify-center px-6 pb-6 pt-8 text-center`}>
        <OccasionScene occasion={occasion} />
        {eyebrow}
        <span className="mt-3">{names}</span>
        <span aria-hidden className={`${styles.folioFold} mt-5 w-full`} />
        <span className={`${styles.dateStamp} mt-8`}>{dateWords}</span>
        <span className="mt-3">{sealedLine}</span>
        {addressee && <span className="mt-3">{addressee}</span>}
        <span className="mt-10 w-full self-stretch">{tapPill}</span>
      </span>
    );
  }
  return (
    <span className={`${styles.closedVeil} relative flex flex-1 flex-col items-center justify-center px-6 pb-6 pt-8`}>
      <span data-part="motif" style={{ color: accentText }} className="block w-24">
        <OccasionMotif occasion={occasion} />
      </span>
      <span className="mt-7">{eyebrow}</span>
      <span className="mt-4">{names}</span>
      <span className="mt-4" style={{ color: muted }}>{dateWords}</span>
      <span className="mt-7">{sealedLine}</span>
      {addressee && <span className="mt-3">{addressee}</span>}
      <span className="mt-10 w-full self-stretch">{tapPill}</span>
    </span>
  );
}

/** Product41 scenes — each launch world is a place, not a card:
 *  engagement a rose garden arch, birthday a sunset party with
 *  bunting, graduation a violet stage under beams and stars.
 *  Still, aria-hidden, behind the words. */
export function OccasionScene({ occasion }: { occasion: OccasionCeremonyKey }) {
  if (occasion === "engagement") {
    const roses: Array<[number, number, number]> = [
      [30, 300, 13], [22, 220, 11], [34, 140, 12], [70, 76, 11],
      [140, 36, 13], [200, 24, 11], [260, 36, 13], [330, 76, 11],
      [366, 140, 12], [378, 220, 11], [370, 300, 13],
    ];
    return (
      <svg viewBox="0 0 400 340" className={world.sceneTop} aria-hidden fill="none"
        preserveAspectRatio="xMidYMin slice">
        <path d="M28 340 C18 190 60 40 200 22 C340 40 382 190 372 340"
          stroke="#9C1C4E" strokeWidth="2.4" opacity=".4" />
        <path d="M52 340 C46 204 82 66 200 48 C318 66 354 204 348 340"
          stroke="#9C1C4E" strokeWidth="1.4" opacity=".28" />
        {roses.map(([cx, cy, r], i) => (
          <g key={i}>
            {[0, 72, 144, 216, 288].map((deg) => (
              <ellipse key={deg} cx={cx} cy={cy - r * 0.42} rx={r * 0.44} ry={r * 0.74}
                fill="#E87AA5" opacity=".75" transform={`rotate(${deg} ${cx} ${cy})`} />
            ))}
            <circle cx={cx} cy={cy} r={r * 0.3} fill="#9C1C4E" opacity=".9" />
          </g>
        ))}
        <g fill="#7A9B6D" opacity=".55">
          <ellipse cx="48" cy="262" rx="16" ry="7" transform="rotate(-38 48 262)" />
          <ellipse cx="352" cy="262" rx="16" ry="7" transform="rotate(38 352 262)" />
          <ellipse cx="96" cy="92" rx="14" ry="6" transform="rotate(-30 96 92)" />
          <ellipse cx="304" cy="92" rx="14" ry="6" transform="rotate(30 304 92)" />
        </g>
      </svg>
    );
  }
  if (occasion === "birthday") {
    const flags = ["#FFE45E", "#FF8AC2", "#FFF8EC", "#FFB03A"];
    const row = (y: number, dip: number, n: number, off: number) =>
      Array.from({ length: n }, (_, i) => {
        const t = (i + 0.5) / n;
        const x = 400 * t;
        const yy = y + dip * 4 * t * (1 - t);
        return (
          <path key={`${y}-${i}`} d={`M${x - 13} ${yy} h26 l-13 24z`}
            fill={flags[(i + off) % flags.length]} opacity=".92" />
        );
      });
    return (
      <svg viewBox="0 0 400 220" className={world.sceneTop} aria-hidden fill="none"
        preserveAspectRatio="xMidYMin slice">
        <circle cx="330" cy="52" r="40" fill="#FFE45E" opacity=".9" />
        <circle cx="330" cy="52" r="58" fill="#FFE45E" opacity=".28" />
        <path d="M0 8 Q200 84 400 8" stroke="#FFF8EC" strokeWidth="2" opacity=".7" />
        <path d="M0 44 Q200 116 400 44" stroke="#FFF8EC" strokeWidth="2" opacity=".5" />
        {row(10, 34, 9, 0)}
        {row(46, 30, 9, 2)}
        <g opacity=".9">
          <circle cx="36" cy="150" r="4" fill="#FFE45E" />
          <circle cx="368" cy="168" r="4" fill="#FF8AC2" />
          <rect x="58" y="186" width="10" height="4" rx="2" fill="#FFF8EC" transform="rotate(24 63 188)" />
          <rect x="330" y="196" width="10" height="4" rx="2" fill="#FFE45E" transform="rotate(-20 335 198)" />
        </g>
      </svg>
    );
  }
  if (occasion === "graduation") {
    const stars: Array<[number, number, number]> = [
      [40, 60, 3], [92, 34, 2.4], [150, 74, 2], [250, 40, 2.6],
      [318, 70, 2], [362, 38, 3], [66, 128, 2], [340, 132, 2.2],
      [200, 26, 2.2], [118, 110, 1.8], [286, 112, 1.8],
    ];
    return (
      <svg viewBox="0 0 400 300" className={world.sceneTop} aria-hidden fill="none"
        preserveAspectRatio="xMidYMin slice">
        <path d="M200 0 L96 300 h72 L200 60 L232 300 h72z" fill="#C9B8FF" opacity=".14" />
        <path d="M52 300 V150 a148 138 0 0 1 296 0 V300" stroke="#C9B8FF" strokeWidth="2" opacity=".45" />
        <path d="M74 300 V156 a126 118 0 0 1 252 0 V300" stroke="#C9B8FF" strokeWidth="1.2" opacity=".3" />
        {stars.map(([cx, cy, r], i) => (
          <path key={i} fill="#E6DCFF" opacity=".9"
            d={`M${cx} ${cy - r * 2.4} l${r * 0.8} ${r * 1.6} ${r * 1.7} ${r * 0.3} -${r * 1.3} ${r * 1.2} ${r * 0.4} ${r * 1.7} -${r * 1.6} -${r * 0.9} -${r * 1.6} ${r * 0.9} ${r * 0.4} -${r * 1.7} -${r * 1.3} -${r * 1.2} ${r * 1.7} -${r * 0.3}z`} />
        ))}
        <ellipse cx="200" cy="292" rx="130" ry="10" fill="#C9B8FF" opacity=".22" />
      </svg>
    );
  }
  return null;
}
