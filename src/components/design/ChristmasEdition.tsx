import type { CSSProperties } from "react";
import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n-core";
import { localizedHref } from "@/lib/shared/public-lang";
import { winterEditionInSeason } from "@/lib/shared/edition-season";
import ChristmasStartPaths from "./ChristmasStartPaths";

/**
 * Christmas Edition — premium campaign band on the landing,
 * mounted on the landing (organizer stays front-centre;
 * the season is an invitation, never a takeover).
 *
 * Art direction: Seat "Arch & Night" elevated. The brand arch
 * doorway dressed for winter — deep evergreen ground, burgundy
 * depth, ivory type, champagne-foil hairlines, candlelight
 * glow, slow falling snow. No tree cliché, no emoji icons:
 * the scene is own SVG (arch / star / branch / candles) and
 * every colour comes from identity.css tokens — no hex here.
 *
 * Waheed checks: emotion before features (the lit archway is
 * the first thing read; on a phone it leads visually), measured
 * 60-30-10 (evergreen ground / ivory / foil ~10% as hairline,
 * star and eyebrow — never a fill), one distinct element (the
 * arch), one next step (the winter invitation), choice diet
 * (that one primary action; beneath it, quiet start-from links
 * for the season's three real occasions — company party,
 * winter wedding, end-of-year dinner — because Christmas is a
 * template people start from, never a wedding-only poster).
 * Check7-C gold discipline: the landing's one gold fill is the
 * nav's organizer home; this CTA is ivory on evergreen inside a
 * foil hairline, the same quiet-secondary weight as every other
 * landing action. Persona-true note: seasonal design, same one
 * link — hall, seating and door stay the host's choice.
 *
 * Motion: snow / flicker / star are transform+opacity only in
 * identity.css and fully off under prefers-reduced-motion.
 * Copy is dict-only (christmas* keys, coordinator-owned EN/AR);
 * RTL: grid + logical properties mirror the band; arrows flip.
 */

const SNOW = Array.from({ length: 18 }, (_, i) => ({
  x: `${(i * 37 + 11) % 100}%`,
  s: `${2.5 + ((i * 7) % 3)}px`,
  d: `${11 + ((i * 5) % 9)}s`,
  delay: `${-(i * 0.9).toFixed(1)}s`,
  drift: `${i % 2 === 0 ? "" : "-"}${1.2 + ((i * 3) % 4) * 0.6}rem`,
  o: `${0.35 + ((i * 11) % 5) * 0.11}`,
}));

function Arrow() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="M2 8h11M9 3.5 13.5 8 9 12.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StarMark() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M12 1c.9 6.8 4.2 10.1 11 11-6.8.9-10.1 4.2-11 11-.9-6.8-4.2-10.1-11-11C7.8 11.1 11.1 7.8 12 1Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** One evergreen sprig: stem + needles + berries, drawn once,
 *  mirrored by the caller for the opposite corner. */
function Branch({ flip = false }: { flip?: boolean }) {
  const needles = Array.from({ length: 9 }, (_, i) => i);
  return (
    <g
      className="xmas-branch-sway"
      transform={flip ? "translate(400 0) scale(-1 1)" : undefined}
    >
      <path
        className="xmas-svg-branch"
        d="M6 -6 C 44 26, 78 44, 128 52"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {needles.map((i) => {
        const x = 14 + i * 13;
        const y = 2 + i * 6.2;
        return (
          <g key={i} strokeWidth="2" strokeLinecap="round">
            <line className="xmas-svg-needle" x1={x} y1={y} x2={x - 7} y2={y + 17} />
            <line className="xmas-svg-needle" x1={x} y1={y} x2={x + 13} y2={y + 13} />
          </g>
        );
      })}
      <circle className="xmas-svg-berry" cx="38" cy="34" r="5" />
      <circle className="xmas-svg-berry" cx="52" cy="44" r="4" />
      <circle className="xmas-svg-foil-fill" cx="86" cy="54" r="3.2" />
      <circle className="xmas-svg-berry" cx="112" cy="58" r="4.4" />
    </g>
  );
}

function Candle({
  x, top, w, flameClass, ribbon = false,
}: {
  x: number; top: number; w: number; flameClass: string; ribbon?: boolean;
}) {
  const base = 472;
  return (
    <g>
      <ellipse cx={x} cy={top - 16} rx={w * 1.15} ry={w * 1.3} fill="url(#xmasGlow)" />
      <g className={`xmas-flame ${flameClass}`}>
        <path
          className="xmas-svg-flame"
          d={`M${x} ${top - 34} C ${x + 8} ${top - 18}, ${x + 7} ${top - 8}, ${x} ${top - 3} C ${x - 7} ${top - 8}, ${x - 8} ${top - 18}, ${x} ${top - 34} Z`}
        />
        <ellipse className="xmas-svg-flame-core" cx={x} cy={top - 11} rx="3.2" ry="6" />
      </g>
      <rect className="xmas-svg-candle" x={x - w / 2} y={top} width={w} height={base - top} rx="4" />
      <line className="xmas-svg-wick" x1={x} y1={top - 6} x2={x} y2={top + 2} strokeWidth="2" strokeLinecap="round" />
      <path className="xmas-svg-candle" d={`M${x - w / 2 + 3} ${top + 2} q3 16 6 2 q2 -10 5 -2 l0 -2 Z`} opacity="0.85" />
      <rect className="xmas-svg-reflection" x={x - w / 3} y={base + 4} width={(w * 2) / 3} height="30" rx="8" />
      <rect
        className="xmas-svg-candle-shade"
        x={x + w / 2 - 7} y={top + 4} width="7" height={base - top - 8} rx="3"
        opacity="0.55"
      />
      <ellipse className="xmas-svg-candle-shade" cx={x} cy={top} rx={w / 2} ry="4.5" />
      {ribbon && (
        <rect className="xmas-svg-burgundy" x={x - w / 2} y={base - 34} width={w} height="13" />
      )}
    </g>
  );
}

function Scene() {
  const garland = [52, 92, 132, 172, 212, 252, 292, 332];
  const snowDots = [
    [46, 150], [88, 96], [140, 196], [262, 168], [318, 104],
    [354, 188], [66, 262], [336, 282], [112, 308], [292, 322],
  ] as const;
  return (
    <svg viewBox="0 0 400 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" role="presentation">
      <defs>
        <linearGradient id="xmasSky" x1="0" y1="0" x2="0" y2="1">
          <stop className="xmas-svg-sky-1" offset="0%" />
          <stop className="xmas-svg-sky-2" offset="55%" />
          <stop className="xmas-svg-sky-3" offset="100%" />
        </linearGradient>
        <radialGradient id="xmasGlow" cx="50%" cy="50%" r="50%">
          <stop className="xmas-svg-glow-1" offset="0%" />
          <stop className="xmas-svg-glow-2" offset="100%" />
        </radialGradient>
      </defs>

      <rect width="400" height="520" fill="url(#xmasSky)" />
      {/* Distant hall arches, receding — the venue behind. */}
      <path className="xmas-svg-arch-far" d="M28 472 V210 a52 52 0 0 1 104 0 V472 Z" />
      <path className="xmas-svg-arch-far" d="M268 472 V210 a52 52 0 0 1 104 0 V472 Z" />
      <path className="xmas-svg-arch-near" d="M118 472 V168 a82 82 0 0 1 164 0 V472 Z" />
      <ellipse cx="200" cy="150" rx="150" ry="120" fill="url(#xmasGlow)" />

      {/* Hanging star over the doorway — the one distinct mark. */}
      <line className="xmas-svg-foil" x1="200" y1="0" x2="200" y2="86" strokeWidth="1.4" />
      <g className="xmas-star">
        <path
          className="xmas-svg-star"
          d="M200 82 c3.4 24 12 32.6 36 36-24 3.4-32.6 12-36 36-3.4-24-12-32.6-36-36 24-3.4 32.6-12 36-36Z"
        />
        <circle className="xmas-svg-foil-fill" cx="200" cy="118" r="4" />
      </g>
      <g className="xmas-svg-foil" strokeWidth="1" opacity="0.4">
        <line x1="200" y1="66" x2="200" y2="52" />
        <line x1="152" y1="118" x2="138" y2="118" />
        <line x1="248" y1="118" x2="262" y2="118" />
        <line x1="166" y1="84" x2="156" y2="74" />
        <line x1="234" y1="84" x2="244" y2="74" />
      </g>

      {/* Garland arc: foil + berries strung across the arch. */}
      <path
        className="xmas-svg-foil"
        d="M36 196 Q 200 268 364 196"
        strokeWidth="1.4"
        opacity="0.75"
      />
      {[72, 112, 152, 192, 232, 272, 312, 352].map((x) => {
        const t = (x - 36) / 328;
        const y = 196 + 144 * t * (1 - t);
        return <circle key={`l${x}`} className="xmas-svg-light" cx={x} cy={y + 7} r="2.1" />;
      })}
      {garland.map((x, i) => {
        const t = (x - 36) / 328; // exact point on the garland curve
        const y = 196 + 144 * t * (1 - t);
        return i % 2 === 0 ? (
          <circle key={x} className="xmas-svg-berry" cx={x} cy={y} r="4.6" />
        ) : (
          <circle key={x} className="xmas-svg-foil-fill" cx={x} cy={y} r="3.4" />
        );
      })}

      <g className="xmas-svg-foil" strokeWidth="1" opacity="0.35">
        <line x1="80" y1="168" x2="80" y2="472" />
        <line x1="320" y1="168" x2="320" y2="472" />
      </g>
      {[58, 342].map((x, i) => (
        <g key={x} className={`xmas-lantern ${i ? "xmas-lantern-2" : ""}`}>
          <line className="xmas-svg-foil" x1={x} y1="0" x2={x} y2="150" strokeWidth="1.2" opacity="0.7" />
          <ellipse cx={x} cy="176" rx="30" ry="34" fill="url(#xmasGlow)" />
          <path className="xmas-svg-lantern" d={`M${x - 13} 196 V164 a13 13 0 0 1 26 0 V196 Z`} />
          <circle className="xmas-svg-flame" cx={x} cy="182" r="4" />
          <line className="xmas-svg-foil" x1={x - 13} y1="196" x2={x + 13} y2="196" strokeWidth="1.6" />
        </g>
      ))}
      <Branch />
      <Branch flip />

      {snowDots.map(([cx, cy], i) => (
        <circle
          key={i}
          className="xmas-svg-snow-dot"
          cx={cx} cy={cy} r={i % 3 === 0 ? 2.6 : 1.7}
          opacity={0.35 + (i % 4) * 0.14}
        />
      ))}

      {/* Hall tables in silhouette, each with its own candle. */}
      {[86, 314].map((x) => (
        <g key={x}>
          <ellipse className="xmas-svg-table" cx={x} cy="402" rx="46" ry="11" />
          <rect className="xmas-svg-table" x={x - 4} y="402" width="8" height="52" />
          <ellipse cx={x} cy="388" rx="22" ry="18" fill="url(#xmasGlow)" />
          <circle className="xmas-svg-flame" cx={x} cy="390" r="3.4" />
        </g>
      ))}

      {/* Floor + candlelight pool. */}
      <rect className="xmas-svg-floor" x="0" y="468" width="400" height="52" />
      <ellipse cx="200" cy="476" rx="138" ry="17" fill="url(#xmasGlow)" />
      <ellipse className="xmas-svg-pool" cx="200" cy="492" rx="104" ry="10" />

      <Candle x={146} top={372} w={32} flameClass="xmas-flame-2" />
      <Candle x={254} top={356} w={32} flameClass="xmas-flame-3" />
      <Candle x={200} top={326} w={40} flameClass="" ribbon />

      {/* Berries + sprig at the candles' foot. */}
      <circle className="xmas-svg-berry" cx="166" cy="470" r="5" />
      <circle className="xmas-svg-berry" cx="180" cy="476" r="4" />
      <circle className="xmas-svg-berry" cx="228" cy="472" r="5" />
      <circle className="xmas-svg-foil-fill" cx="242" cy="477" r="3.2" />

      {/* Foil arch hairlines framing the whole scene. */}
      <path
        className="xmas-svg-foil"
        d="M16 504 V196 a184 184 0 0 1 368 0 V504"
        strokeWidth="1.6"
        opacity="0.9"
      />
      <path
        className="xmas-svg-foil"
        d="M28 504 V200 a172 172 0 0 1 344 0 V504"
        strokeWidth="1"
        opacity="0.45"
      />
    </svg>
  );
}

export default function ChristmasEdition({ dict, lang }: { dict: Dict; lang: Lang }) {
  if (!winterEditionInSeason()) return null;
  return (
    <section aria-label={dict.christmasEyebrow} data-christmas-edition className="xmas-band">
      <div className="xmas-snow" aria-hidden="true">
        {SNOW.map((f, i) => (
          <i
            key={i}
            style={
              {
                "--x": f.x, "--s": f.s, "--d": f.d,
                "--delay": f.delay, "--drift": f.drift, "--o": f.o,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="xmas-inner">
        <div className="xmas-copy">
          <div className="xmas-eyebrow-row">
            <p className="eyebrow xmas-eyebrow">{dict.christmasEyebrow}</p>
          </div>
          <h2 className="xmas-title">{dict.christmasTitle}</h2>
          <p className="xmas-body">{dict.christmasBody}</p>
          <div className="xmas-actions">
            <Link href={localizedHref("/templates/sample/wedding?design=winter-arch", lang)} className="xmas-cta" data-christmas-cta>
              {dict.christmasCta}
              <Arrow />
            </Link>
          </div>
          <p className="xmas-note">
            <StarMark />
            <span>{dict.christmasNote}</span>
          </p>
          <ChristmasStartPaths dict={dict} lang={lang} />
        </div>
        <div className="xmas-scene-wrap" aria-hidden="true">
          <div className="xmas-scene">
            <Scene />
          </div>
        </div>
      </div>
    </section>
  );
}
