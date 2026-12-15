import type { WorldLayout } from "@/lib/shared/occasion-worlds";

/**
 * Own-SVG motif per occasion world — the one distinct ornament
 * (Waheed: one distinct element per screen). Decorative only;
 * the occasion name beside it carries the meaning. Henna gets a
 * paisley/dot band, graduation a cap over a certificate rule,
 * baby a crescent over clouds — never one envelope recoloured.
 */
export default function WorldMotif({
  layout,
  className = "",
}: {
  layout: WorldLayout;
  className?: string;
}) {
  const common = {
    viewBox: "0 0 120 36",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    "aria-hidden": true as const,
    className,
  };
  switch (layout) {
    case "arch":
      return (
        <svg {...common}><path d="M42 34V18a18 14 0 0 1 36 0v16" /><path d="M50 34V20a10 8 0 0 1 20 0v14" opacity=".55" /><path d="M28 34h64" /></svg>
      );
    case "ribbon":
      return (
        <svg {...common}><circle cx="50" cy="18" r="10" /><circle cx="70" cy="18" r="10" /><path d="M60 4l-4 6h8l-4-6Z" fill="currentColor" stroke="none" /></svg>
      );
    case "curtain":
      return (
        <svg {...common}><path d="M14 4v28M24 4v28M96 4v28M106 4v28" opacity=".7" /><path d="M14 4c14 6 28-2 46 4 18-6 32 2 46-4" /><circle cx="60" cy="22" r="4" /></svg>
      );
    case "pattern":
      return (
        <svg {...common}>
          {[18, 42, 66, 90].map((x) => (
            <g key={x}><path d={`M${x} 6c6 5 6 12 0 17-6-5-6-12 0-17Z`} /><circle cx={x} cy="15" r="1.8" fill="currentColor" stroke="none" /></g>
          ))}
          <path d="M6 30h108" strokeDasharray="1 6" strokeLinecap="round" strokeWidth="2.4" />
        </svg>
      );
    case "numeral":
      return (
        <svg {...common}><path d="M34 8v20M28 14l6-6 6 6" /><circle cx="76" cy="18" r="11" /><path d="M76 7v-3M70 5h12" /></svg>
      );
    case "certificate":
      return (
        <svg {...common}><path d="M38 14l22-8 22 8-22 8-22-8Z" /><path d="M50 19v7c0 3 20 3 20 0v-7" /><path d="M82 14v12" /><circle cx="82" cy="29" r="2.4" fill="currentColor" stroke="none" /></svg>
      );
    case "cloud":
      return (
        <svg {...common}><path d="M70 6a10 10 0 1 0 8 15A12 12 0 0 1 70 6Z" /><path d="M22 30a7 7 0 0 1 6-11 9 9 0 0 1 16 2 6 6 0 0 1 4 9H22Z" opacity=".7" /></svg>
      );
    case "ledger":
      return (
        <svg {...common}><path d="M24 8h72M24 18h72M24 28h44" opacity=".8" /><circle cx="92" cy="28" r="4" /></svg>
      );
    case "agenda":
      return (
        <svg {...common}><path d="M36 8h60M36 18h60M36 28h38" /><circle cx="26" cy="8" r="2" fill="currentColor" stroke="none" /><circle cx="26" cy="18" r="2" fill="currentColor" stroke="none" /><circle cx="26" cy="28" r="2" fill="currentColor" stroke="none" /></svg>
      );
    case "terrace":
      return (
        <svg {...common}><path d="M34 30a26 20 0 0 1 52 0" /><path d="M60 4v6M36 10l4 5M84 10l-4 5M18 30h84" /></svg>
      );
    case "hallframe":
      return (
        <svg {...common}><rect x="34" y="5" width="52" height="26" /><path d="M34 31l14-12 10 8 8-6 20 10" opacity=".7" /><circle cx="76" cy="12" r="3" /></svg>
      );
  }
}
