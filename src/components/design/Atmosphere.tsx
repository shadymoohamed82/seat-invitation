/**
 * Atmosphere — own-SVG fallback art, ONE COMPOSITION PER WORLD
 * (slice D, Shady 2026-12-15: "templates all same shape under
 * different occasion names"). Licence: this code; zero external
 * imagery, zero network bytes. This art sits under every
 * PersonaPhoto: while the photo loads, and forever if it fails,
 * the card still wears its own occasion — a henna night never
 * falls back to a wedding arch recoloured, a conference never
 * to dunes. Palettes follow occasion-worlds.ts (measured
 * 60 ground / 30 ink / 10 accent); study-never-copy.
 *
 * Scenes: hero arch-night · organizer command rows under the
 * arch (own art, no borrowed photo) · weddings twin arch + rings · halls
 * framed room, columns + chandelier · conferences agenda lines
 * + podium steps · companies top-down ledger of round tables ·
 * engagement interlocked rings · katb-kitab curtains + open
 * book · henna paisley band on burgundy · birthday bunting +
 * cake tiers · graduation certificate frame + cap · baby
 * scallop clouds + crescent.
 */
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";

export type AtmospherePersona =
  | "organizer"
  | "weddings"
  | "halls"
  | "conferences"
  | "companies"
  | "hero"
  | "engagement"
  | "katb-kitab"
  | "henna"
  | "birthday"
  | "graduation"
  | "baby-shower";

interface Scene {
  ground: [string, string];
  ink: string;
  accent: string;
  soft: string;
}

/* Design46 token audit: where a scene field IS the world token
 * (same value, same job — 60 ground / 30 ink / 10 accent / soft),
 * it derives from OCCASION_WORLDS, the one palette truth the
 * [data-palette] tokens in tokens.css mirror — no second copy to
 * drift, zero recolour. What stays literal, deliberately:
 *  - `soft` hill/band tones: deeper art shades with no world
 *    token (the world soft already serves as ground[1]);
 *  - hero/halls/companies night grounds: gradient art stops,
 *    not the flat world ground;
 *  - engagement/birthday/graduation whole palettes: warmer art
 *    variants whose accent hue differs from the world accent
 *    (copper vs rose, terracotta vs teal, brass vs navy) —
 *    migrating them would recolour the world, so they stay
 *    named art, not tokens. Gold appears only where the world
 *    itself carries it (hero/halls/companies night + henna). */
const worldScene = (
  key: keyof typeof OCCASION_WORLDS,
  soft: string,
  flipGround = false,
): Scene => {
  const p = OCCASION_WORLDS[key].palette;
  return {
    ground: flipGround ? [p.soft, p.ground] : [p.ground, p.soft],
    ink: p.ink,
    accent: p.accent,
    soft,
  };
};
const night = OCCASION_WORLDS["annual-dinner"].palette;
const hallsPalette = OCCASION_WORLDS.halls.palette;

const SCENES: Record<AtmospherePersona, Scene> = {
  organizer: { ground: ["#0a1440", "#060d2e"], ink: "#f4f7ff", accent: "#c8f542", soft: "#16265e" },
  hero: { ground: ["#241a10", "#16110c"], ink: night.ink, accent: night.accent, soft: "#3a2c1a" },
  weddings: worldScene("wedding", "#e3cfa3"),
  halls: { ground: ["#241c13", night.ground], ink: hallsPalette.ink, accent: hallsPalette.accent, soft: "#3d2f1d" },
  conferences: worldScene("conference", "#b9c6cf"),
  companies: { ground: ["#211a13", night.ground], ink: night.ink, accent: night.accent, soft: "#38301f" },
  engagement: { ground: ["#fff6ec", "#f7dfc8"], ink: "#3a2418", accent: "#9e5426", soft: "#eec39e" },
  "katb-kitab": worldScene("katb-kitab", "#c9bd96"),
  henna: worldScene("henna", "#7a2a3e", true),
  birthday: { ground: ["#fff8e8", "#fbe3bc"], ink: "#33241a", accent: "#b34e1f", soft: "#f2c184" },
  graduation: { ground: ["#f4f1e6", "#e2d9be"], ink: "#1e2a3a", accent: "#85621f", soft: "#b6c0cf" },
  "baby-shower": worldScene("baby-shower", "#b9d2c2"),
};

function Stars({ s }: { s: Scene }) {
  return (
    <g fill={s.accent} opacity="0.35">
      {Array.from({ length: 5 }, (_, r) =>
        Array.from({ length: 12 }, (_, c) => (
          <circle key={`${r}-${c}`} cx={40 + c * 66 + (r % 2) * 30} cy={34 + r * 40} r="1.7" />
        )),
      )}
    </g>
  );
}

function SceneArt({ persona, s }: { persona: AtmospherePersona; s: Scene }) {
  const line = { fill: "none", stroke: s.accent, strokeWidth: 3 } as const;
  switch (persona) {
    case "hero":
      return (
        <g>
          <Stars s={s} />
          <path d="M250 500 V240 Q250 90 400 40 Q550 90 550 240 V500" {...line} opacity="0.8" />
          <path d="M292 500 V258 Q292 128 400 86 Q508 128 508 258 V500" {...line} strokeWidth={1.5} opacity="0.5" />
          <g className="ds-drift">
            <circle cx="400" cy="218" r="66" fill={s.accent} opacity="0.92" />
            <circle cx="400" cy="218" r="90" {...line} strokeWidth={1.5} opacity="0.5" />
          </g>
          <path d="M0 392 Q220 338 440 384 T800 368 V500 H0 Z" fill={s.soft} />
          <path d="M0 448 Q260 406 520 442 T800 432 V500 H0 Z" fill={s.ground[1]} opacity="0.75" />
        </g>
      );
    case "organizer":
      return (
        <g>
          <path d="M250 500 V240 Q250 90 400 40 Q550 90 550 240 V500" {...line} opacity="0.7" />
          {[190, 262, 334].map((y, i) => (
            <g key={y}>
              <rect x="300" y={y - 26} width="200" height="52" rx="26" fill={s.soft} stroke={s.accent} strokeWidth="2" opacity={0.95 - i * 0.15} />
              <circle cx="336" cy={y} r="9" fill={s.accent} />
              <path d={`M364 ${y} H${i === 2 ? 440 : 468}`} stroke={s.ink} strokeWidth="7" strokeLinecap="round" opacity="0.85" />
            </g>
          ))}
          <path d="M0 452 Q400 410 800 452 V500 H0 Z" fill={s.soft} opacity="0.8" />
        </g>
      );
    case "weddings":
      return (
        <g>
          <path d="M210 500 V250 Q210 105 400 52 Q590 105 590 250 V500" {...line} />
          <path d="M252 500 V262 Q252 140 400 96 Q548 140 548 262 V500" {...line} strokeWidth={1.5} opacity="0.55" />
          <circle cx="362" cy="272" r="62" {...line} strokeWidth={5} />
          <circle cx="440" cy="272" r="62" {...line} strokeWidth={5} opacity="0.75" />
          <path d="M401 196 l-16 24 h32 Z" fill={s.accent} />
          <path d="M0 440 Q400 396 800 440 V500 H0 Z" fill={s.soft} opacity="0.8" />
        </g>
      );
    case "halls":
      return (
        <g>
          <rect x="120" y="52" width="560" height="396" {...line} strokeWidth={2} />
          <rect x="142" y="74" width="516" height="352" {...line} strokeWidth={1.2} opacity="0.55" />
          {[196, 604].map((x) => (
            <g key={x} stroke={s.accent} strokeWidth="3" opacity="0.85">
              <path d={`M${x} 110 V410 M${x - 18} 110 H${x + 18} M${x - 18} 410 H${x + 18}`} fill="none" />
            </g>
          ))}
          <path d="M400 74 V132" stroke={s.accent} strokeWidth="2" />
          {[0, 1, 2].map((i) => (
            <circle key={i} cx={400} cy={150 + i * 26} r={44 - i * 12} {...line} strokeWidth={1.6} opacity={0.9 - i * 0.22} />
          ))}
          {[300, 400, 500].map((x) => (
            <g key={x}>
              <ellipse cx={x} cy="402" rx="52" ry="17" fill={s.soft} stroke={s.accent} strokeWidth="1.6" />
              <circle cx={x} cy="396" r="5" fill={s.accent} />
            </g>
          ))}
        </g>
      );
    case "conferences":
      return (
        <g>
          {[150, 218, 286].map((y, i) => (
            <g key={y}>
              <circle cx="170" cy={y} r="9" fill={s.accent} />
              <path d={`M212 ${y} H${i === 2 ? 470 : 620}`} stroke={s.ink} strokeWidth="7" strokeLinecap="round" opacity={0.82 - i * 0.18} />
            </g>
          ))}
          <path d="M120 448 H300 V404 H480 V360 H680" {...line} strokeWidth={4} />
          <circle cx="660" cy="120" r="42" fill={s.accent} opacity="0.9" />
          <path d="M120 96 H420" stroke={s.accent} strokeWidth="3" opacity="0.6" />
        </g>
      );
    case "companies":
      return (
        <g>
          {[
            [210, 160], [400, 130], [590, 160],
            [300, 330], [500, 330],
          ].map(([x, y]) => (
            <g key={`${x}-${y}`}>
              <circle cx={x} cy={y} r="62" fill={s.soft} stroke={s.accent} strokeWidth="2" />
              <circle cx={x} cy={y} r="10" fill={s.accent} />
              {Array.from({ length: 8 }, (_, i) => {
                const a = (i / 8) * Math.PI * 2;
                return <circle key={i} cx={x + Math.cos(a) * 80} cy={y + Math.sin(a) * 80} r="7" fill={s.ink} opacity="0.75" />;
              })}
            </g>
          ))}
          <path d="M90 452 H710" stroke={s.accent} strokeWidth="2" opacity="0.55" />
        </g>
      );
    case "engagement":
      return (
        <g>
          <path d="M60 120 Q400 250 740 110" {...line} strokeWidth={2.4} opacity="0.65" />
          <circle cx="338" cy="282" r="104" {...line} strokeWidth={7} />
          <circle cx="466" cy="282" r="104" {...line} strokeWidth={7} opacity="0.72" />
          <path d="M402 150 l-24 36 h48 Z" fill={s.accent} />
          <path d="M0 452 Q400 410 800 452 V500 H0 Z" fill={s.soft} opacity="0.85" />
        </g>
      );
    case "katb-kitab":
      return (
        <g>
          {[70, 116, 162, 638, 684, 730].map((x, i) => (
            <path key={x} d={`M${x} 0 V500`} stroke={s.accent} strokeWidth={i % 3 === 1 ? 5 : 2.4} opacity={0.5 + (i % 3) * 0.18} />
          ))}
          <path d="M60 44 Q400 96 740 44" {...line} strokeWidth={2.4} opacity="0.7" />
          <path
            d="M252 318 Q326 282 400 318 Q474 282 548 318 V408 Q474 374 400 408 Q326 374 252 408 Z M400 318 V408"
            fill={s.ground[0]} stroke={s.accent} strokeWidth="3.4"
          />
          <circle cx="400" cy="196" r="40" {...line} strokeWidth={2.4} />
          <circle cx="400" cy="196" r="7" fill={s.accent} />
        </g>
      );
    case "henna":
      return (
        <g>
          {[96, 208, 320].map((y, row) =>
            [110, 240, 370, 500, 630].map((x, col) => (
              <g key={`${x}-${y}`} transform={`translate(${x + (row % 2) * 58} ${y})`}>
                <path d="M0 -52 C34 -18 34 30 0 58 C-34 30 -34 -18 0 -52 Z" {...line} strokeWidth={2.6} opacity="0.92" />
                <circle r="8" fill={col % 2 ? "#3f7a5c" : s.accent} />
                <circle cy="-30" r="3.4" fill={s.ink} opacity="0.85" />
              </g>
            )),
          )}
          <path d="M30 448 H770" stroke={s.accent} strokeWidth="4" strokeDasharray="2 18" strokeLinecap="round" />
        </g>
      );
    case "birthday":
      return (
        <g>
          <path d="M40 84 Q400 196 760 84" {...line} strokeWidth={2.6} />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const x = 108 + i * 98;
            const y = 112 + Math.sin((i / 6) * Math.PI) * 44;
            return <path key={i} d={`M${x - 26} ${y} H${x + 26} L${x} ${y + 52} Z`} fill={i % 2 ? s.soft : s.accent} opacity="0.92" />;
          })}
          <rect x="272" y="356" width="256" height="76" rx="10" fill={s.soft} stroke={s.accent} strokeWidth="2.6" />
          <rect x="312" y="292" width="176" height="64" rx="10" fill={s.ground[0]} stroke={s.accent} strokeWidth="2.6" />
          {[348, 400, 452].map((x) => (
            <g key={x}>
              <path d={`M${x} 292 V252`} stroke={s.ink} strokeWidth="5" strokeLinecap="round" />
              <circle cx={x} cy="238" r="11" fill={s.accent} />
            </g>
          ))}
        </g>
      );
    case "graduation":
      return (
        <g>
          <rect x="128" y="66" width="544" height="368" fill={s.ground[0]} stroke={s.accent} strokeWidth="3" />
          <rect x="150" y="88" width="500" height="324" {...line} strokeWidth={1.4} opacity="0.65" />
          <path d="M400 158 L540 214 L400 270 L260 214 Z" fill={s.ink} />
          <path d="M322 242 V306 Q400 340 478 306 V242" fill="none" stroke={s.ink} strokeWidth="7" />
          <path d="M540 214 V310" stroke={s.accent} strokeWidth="5" strokeLinecap="round" />
          <circle cx="540" cy="330" r="13" fill={s.accent} />
          <path d="M300 374 H500" stroke={s.ink} strokeWidth="5" strokeLinecap="round" opacity="0.55" />
        </g>
      );
    case "baby-shower":
      return (
        <g>
          <path d="M508 92 A92 92 0 1 0 508 276 A72 72 0 1 1 508 92 Z" fill={s.accent} opacity="0.88" />
          <circle cx="586" cy="128" r="8" fill={s.accent} />
          <circle cx="622" cy="188" r="5" fill={s.accent} opacity="0.7" />
          {[
            [170, 330, 150], [400, 382, 190], [640, 336, 150],
          ].map(([x, y, r]) => (
            <g key={x} fill={s.ground[0]} stroke={s.accent} strokeWidth="2.4">
              <circle cx={x - r * 0.42} cy={y} r={r * 0.34} />
              <circle cx={x} cy={y - r * 0.2} r={r * 0.44} />
              <circle cx={x + r * 0.44} cy={y} r={r * 0.32} />
              <rect x={x - r * 0.72} y={y} width={r * 1.44} height={r * 0.34} stroke="none" />
            </g>
          ))}
        </g>
      );
  }
}

export default function Atmosphere({
  persona = "hero",
  className,
}: {
  persona?: AtmospherePersona;
  className?: string;
}) {
  const s = SCENES[persona];
  const gid = `atmo-${persona}`;
  return (
    <svg
      viewBox="0 0 800 500"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      className={className}
      role="presentation"
      data-atmosphere={persona}
    >
      <defs>
        <linearGradient id={`${gid}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={s.ground[0]} />
          <stop offset="100%" stopColor={s.ground[1]} />
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill={`url(#${gid}-sky)`} />
      <SceneArt persona={persona} s={s} />
    </svg>
  );
}
