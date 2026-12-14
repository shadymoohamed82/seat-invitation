/**
 * Atmosphere — own-SVG night art (design-lead rebuild).
 * Licence: this code; zero external imagery, zero network bytes,
 * graceful by construction (it IS the fallback). One composition,
 * four persona-true palettes: weddings romantic burgundy/rose,
 * halls amber showcase, conferences crisp slate-ink, companies
 * calm gold. Arch + sun/moon disc + dune curves + star lattice —
 * the region's geometry, abstracted; study-never-copy.
 */
export type AtmospherePersona =
  | "weddings"
  | "halls"
  | "conferences"
  | "companies"
  | "hero"
  // Occasion worlds (market2 slice B): each occasion its own
  // palette + motif, so a baby shower never opens on a ballroom.
  | "engagement"
  | "katb-kitab"
  | "henna"
  | "birthday"
  | "graduation"
  | "baby-shower";

const PALETTES: Record<
  AtmospherePersona,
  { sky: [string, string]; disc: string; dune: [string, string, string]; arch: string }
> = {
  hero: {
    sky: ["#f3e5c8", "#e8cf9f"], disc: "#c9a227",
    dune: ["#d9b878", "#b98d4f", "#6d4c2a"], arch: "#8a6d1b",
  },
  weddings: {
    sky: ["#f6e3e0", "#eec9c4"], disc: "#b76e79",
    dune: ["#d9a0a6", "#a34a5c", "#6d1a2d"], arch: "#6d1a2d",
  },
  halls: {
    sky: ["#f7e8c9", "#eccd8f"], disc: "#d99a2b",
    dune: ["#e0b96a", "#b97f35", "#7a4d1c"], arch: "#8a5a1b",
  },
  conferences: {
    sky: ["#e3e7ec", "#c3ccd6"], disc: "#5b6b7d",
    dune: ["#9fb0c0", "#64788c", "#2e3d4d"], arch: "#2e3d4d",
  },
  companies: {
    sky: ["#f1ead9", "#e2d3ac"], disc: "#c9a227",
    dune: ["#cbb37e", "#9a7f45", "#4d3d1e"], arch: "#6e5613",
  },
  engagement: {
    sky: ["#f6e8e4", "#eed3c8"], disc: "#c08a6d",
    dune: ["#dfb49c", "#b97f5f", "#7a4a33"], arch: "#7a4a33",
  },
  "katb-kitab": {
    sky: ["#f3ecd9", "#e7d9b8"], disc: "#b08d3c",
    dune: ["#d3bd8a", "#a8894f", "#5f4a24"], arch: "#5f4a24",
  },
  henna: {
    sky: ["#f7e6d4", "#f0cfa8"], disc: "#b45f2e",
    dune: ["#dfa06b", "#b96a35", "#6d3517"], arch: "#6d3517",
  },
  birthday: {
    sky: ["#fdeeda", "#fbd9ae"], disc: "#e08a3c",
    dune: ["#f2b879", "#dd8a4a", "#8a4f24"], arch: "#8a4f24",
  },
  graduation: {
    sky: ["#e8ebf0", "#ccd4e0"], disc: "#8a6d3b",
    dune: ["#a8b4c6", "#6d7f99", "#2e3d55"], arch: "#2e3d55",
  },
  "baby-shower": {
    sky: ["#f7ecec", "#f0dcd8"], disc: "#c99a94",
    dune: ["#e3c2bc", "#c4938c", "#7d554e"], arch: "#7d554e",
  },
};

/** One quiet motif per occasion, drawn in the arch's own geometry:
 *  twin rings (engagement), an open book line (katb kitab),
 *  paisley dots (henna), bunting arcs (birthday), rising steps
 *  (graduation), soft moons (baby). Abstract, never clip-art. */
function OccasionMotif({ persona, colour }: { persona: AtmospherePersona; colour: string }) {
  const common = { fill: "none", stroke: colour, strokeWidth: 2, opacity: 0.7 } as const;
  switch (persona) {
    case "engagement":
      return (<g {...common}><circle cx="372" cy="215" r="46" /><circle cx="428" cy="215" r="46" /></g>);
    case "katb-kitab":
      return (<path {...common} d="M310 255 Q355 232 400 255 Q445 232 490 255 V300 Q445 277 400 300 Q355 277 310 300 Z M400 255 V300" />);
    case "henna":
      return (<g fill={colour} opacity="0.65">{[0,1,2,3,4].map((i)=>(<circle key={i} cx={320+i*40} cy={215+((i%2)*22-11)} r={i===2?9:6} />))}</g>);
    case "birthday":
      return (<g {...common}><path d="M280 150 Q400 215 520 150" />{[0,1,2,3,4].map((i)=>(<path key={i} d={`M${312+i*44} ${168+Math.sin(i/4*Math.PI)*16} l11 26 l11 -26`} />))}</g>);
    case "graduation":
      return (<path {...common} d="M290 300 H350 V262 H410 V224 H470 V186 H530" />);
    case "baby-shower":
      return (<g {...common}><path d="M425 160 A62 62 0 1 0 425 272 A48 48 0 1 1 425 160" /><circle cx="478" cy="182" r="4" fill={colour} /></g>);
    default:
      return null;
  }
}

export default function Atmosphere({
  persona = "hero",
  className,
}: {
  persona?: AtmospherePersona;
  className?: string;
}) {
  const p = PALETTES[persona];
  const gid = `atmo-${persona}`;
  return (
    <svg
      viewBox="0 0 800 500"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      className={className}
      role="presentation"
    >
      <defs>
        <linearGradient id={`${gid}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.sky[0]} />
          <stop offset="100%" stopColor={p.sky[1]} />
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill={`url(#${gid}-sky)`} />
      {/* Star lattice: eight-point rhythm as quiet dots. */}
      {Array.from({ length: 9 }, (_, r) =>
        Array.from({ length: 16 }, (_, c) => (
          <circle
            key={`${r}-${c}`}
            cx={25 + c * 50 + (r % 2) * 25}
            cy={28 + r * 34}
            r="1.6"
            fill={p.arch}
            opacity="0.28"
          />
        )),
      )}
      {/* Arch: the doorway every persona walks through. */}
      <path
        d="M250 500 V240 Q250 90 400 40 Q550 90 550 240 V500"
        fill="none"
        stroke={p.arch}
        strokeWidth="2"
        opacity="0.55"
      />
      <path
        d="M285 500 V255 Q285 125 400 82 Q515 125 515 255 V500"
        fill="none"
        stroke={p.arch}
        strokeWidth="1"
        opacity="0.35"
      />
      <g className="ds-drift">
        <circle cx="400" cy="215" r="72" fill={p.disc} opacity="0.9" />
        <circle cx="400" cy="215" r="96" fill="none" stroke={p.disc} strokeWidth="1" opacity="0.45" />
      </g>
      <OccasionMotif persona={persona} colour={p.arch} />
      {/* Dunes / hall floor curves. */}
      <path d="M0 360 Q200 310 420 355 T800 340 V500 H0 Z" fill={p.dune[0]} opacity="0.85" />
      <path d="M0 405 Q240 360 480 400 T800 390 V500 H0 Z" fill={p.dune[1]} opacity="0.9" />
      <path d="M0 452 Q260 415 520 448 T800 440 V500 H0 Z" fill={p.dune[2]} />
    </svg>
  );
}
