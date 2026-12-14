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
  | "hero";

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
};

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
      {/* Dunes / hall floor curves. */}
      <path d="M0 360 Q200 310 420 355 T800 340 V500 H0 Z" fill={p.dune[0]} opacity="0.85" />
      <path d="M0 405 Q240 360 480 400 T800 390 V500 H0 Z" fill={p.dune[1]} opacity="0.9" />
      <path d="M0 452 Q260 415 520 448 T800 440 V500 H0 Z" fill={p.dune[2]} />
    </svg>
  );
}
