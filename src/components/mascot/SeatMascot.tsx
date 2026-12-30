/**
 * The little teddy — Seat Invitation's companion. He has no name
 * (Shady, 2026-12-15: names were not liked); never give him one in copy.
 *
 * Original hand-authored SVG. The idea in one silhouette: a small
 * teddy whose body IS the brand arch — round ears over an arched
 * evergreen waistcoat, champagne bow tie, one gold star pin (the
 * Arch-in-the-Night star). Premium, not childish: muted cocoa fur,
 * cream muzzle/belly, no outline cartooning, no big glossy eyes,
 * gold kept to the 10% accent (bow tie + pin + prop detail).
 *
 * He is a companion, never a logo and never a seal. The removed
 * brand monogram stays removed; the wedding envelope seal with the
 * couple's initials is a separate ritual and stays untouched.
 *
 * Usage rules (binding, see README.md beside this file):
 * - Appears: landing welcome, organizer empty states, success /
 *   confirmation celebration, door-team friendly moments, and —
 *   only as a subtle companion — beside the invitation opening.
 * - Never: on the formal wedding invitation face unless the couple
 *   opts in, blocking door operations, beside errors, payment,
 *   security or apology copy, or as a second distinct element on a
 *   screen that already has one (Waheed: one distinct element).
 * - Decorative by default (aria-hidden); pass `label` only when he
 *   carries meaning the surrounding text does not.
 * - Motion is a slow bob / wave, transform-only, and still under
 *   prefers-reduced-motion (identity.css mascot block).
 */

export type MascotState = "welcome" | "seal" | "door" | "empty" | "success";

export const MASCOT_STATES: readonly MascotState[] = [
  "welcome",
  "seal",
  "door",
  "empty",
  "success",
];

const FUR = "var(--mascot-fur, #a97c50)";
const FUR_DEEP = "var(--mascot-fur-deep, #8a5f3a)";
const CREAM = "var(--mascot-cream, #f3e5cf)";
const VEST = "var(--mascot-vest, #1c3d29)";
const VEST_DEEP = "var(--mascot-vest-deep, #122a1c)";
const GOLD = "var(--mascot-gold, #c9a227)";
const GOLD_LIGHT = "var(--mascot-gold-light, #e7c873)";
const INK = "var(--mascot-ink, #2a1d13)";
const BLUSH = "var(--mascot-blush, #d99a7c)";

function Eyes({ state }: { state: MascotState }) {
  if (state === "seal" || state === "empty") {
    // Calm closed arcs — the seal moment stays reverent, the empty
    // state stays sleepy-quiet rather than sad.
    return (
      <g stroke={INK} strokeWidth="3.4" strokeLinecap="round" fill="none">
        <path d="M70 88 q8 7 16 0" />
        <path d="M114 88 q8 7 16 0" />
      </g>
    );
  }
  const happy = state === "success";
  return (
    <g fill={INK} className="mascot-eyes">
      <ellipse cx="78" cy="86" rx="4.6" ry={happy ? 6 : 5.4} />
      <ellipse cx="122" cy="86" rx="4.6" ry={happy ? 6 : 5.4} />
      <circle cx="79.6" cy="84" r="1.5" fill="#fff8ea" />
      <circle cx="123.6" cy="84" r="1.5" fill="#fff8ea" />
    </g>
  );
}

function Mouth({ state }: { state: MascotState }) {
  if (state === "success") {
    return <path d="M88 108 q12 12 24 0 q-3 12 -12 12 q-9 0 -12 -12 Z" fill={INK} />;
  }
  if (state === "empty") {
    return (
      <path d="M94 110 q6 5 12 0" stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none" />
    );
  }
  return (
    <path d="M90 108 q10 8 20 0" stroke={INK} strokeWidth="3.2" strokeLinecap="round" fill="none" />
  );
}

/** The prop each state holds — his job, not decoration. */
function Prop({ state }: { state: MascotState }) {
  switch (state) {
    case "seal":
      // A sealed envelope held with both paws, gold wax dot.
      return (
        <g>
          <rect x="66" y="150" width="68" height="46" rx="6" fill={CREAM} stroke={GOLD} strokeWidth="2" />
          <path d="M68 154 L100 180 L132 154" fill="none" stroke={GOLD} strokeWidth="2" />
          <circle cx="100" cy="178" r="7" fill={GOLD} />
          <path d="M100 173 l1.8 3.6 4 .6 -2.9 2.8 .7 4 -3.6 -1.9 -3.6 1.9 .7 -4 -2.9 -2.8 4 -.6 Z" fill={CREAM} />
        </g>
      );
    case "door":
      // A candle lantern — he lights the doorway, never blocks it.
      return (
        <g>
          <path d="M148 128 q10 -14 20 0" fill="none" stroke={GOLD} strokeWidth="3" strokeLinecap="round" />
          <rect x="142" y="128" width="32" height="44" rx="9" fill={VEST_DEEP} stroke={GOLD} strokeWidth="2.4" />
          <ellipse cx="158" cy="150" rx="7" ry="11" fill={GOLD_LIGHT} />
          <ellipse cx="158" cy="153" rx="3.4" ry="6" fill="#fdf3d8" />
          <rect x="150" y="120" width="16" height="8" rx="3" fill={GOLD} />
        </g>
      );
    case "empty":
      // A blank invitation card, waiting to be written.
      return (
        <g transform="rotate(-6 100 172)">
          <rect x="72" y="148" width="56" height="48" rx="7" fill={CREAM} stroke={GOLD} strokeWidth="2" />
          <path d="M84 166 h32 M84 178 h22" stroke={GOLD} strokeWidth="3" strokeLinecap="round" opacity="0.65" />
        </g>
      );
    case "success":
      return (
        <g fill={GOLD} className="mascot-sparkles">
          <path d="M30 70 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 Z" />
          <path d="M170 58 l2.4 6.4 6.4 2.4 -6.4 2.4 -2.4 6.4 -2.4 -6.4 -6.4 -2.4 6.4 -2.4 Z" />
          <path d="M176 116 l2 5.4 5.4 2 -5.4 2 -2 5.4 -2 -5.4 -5.4 -2 5.4 -2 Z" fill={GOLD_LIGHT} />
          <circle cx="24" cy="118" r="3" fill={GOLD_LIGHT} />
        </g>
      );
    default:
      return null;
  }
}

function Arms({ state }: { state: MascotState }) {
  const paw = (cx: number, cy: number) => (
    <g>
      <ellipse cx={cx} cy={cy} rx="13" ry="11" fill={FUR} />
      <ellipse cx={cx} cy={cy + 2} rx="6" ry="4.6" fill={CREAM} opacity="0.85" />
      <path d={`M${cx - 5} ${cy - 7} v4 M${cx + 5} ${cy - 7} v4`} stroke={FUR_DEEP} strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
    </g>
  );
  if (state === "welcome") {
    return (
      <g>
        <path d="M52 158 q-22 6 -24 26" stroke={FUR_DEEP} strokeWidth="17" strokeLinecap="round" fill="none" />
        {paw(28, 188)}
        <g className="mascot-wave">
          <path d="M148 152 q24 -12 26 -36" stroke={FUR_DEEP} strokeWidth="17" strokeLinecap="round" fill="none" />
          {paw(176, 112)}
        </g>
      </g>
    );
  }
  if (state === "success") {
    return (
      <g>
        <path d="M54 150 q-24 -10 -28 -34" stroke={FUR_DEEP} strokeWidth="17" strokeLinecap="round" fill="none" />
        {paw(25, 112)}
        <path d="M146 150 q24 -10 28 -34" stroke={FUR_DEEP} strokeWidth="17" strokeLinecap="round" fill="none" />
        {paw(175, 112)}
      </g>
    );
  }
  if (state === "door") {
    return (
      <g>
        <path d="M52 158 q-20 8 -20 28" stroke={FUR_DEEP} strokeWidth="17" strokeLinecap="round" fill="none" />
        {paw(32, 190)}
        <path d="M148 156 q16 2 14 16" stroke={FUR_DEEP} strokeWidth="17" strokeLinecap="round" fill="none" />
      </g>
    );
  }
  // seal / empty: both paws forward, holding the prop.
  return (
    <g>
      <path d="M54 156 q14 16 24 20" stroke={FUR_DEEP} strokeWidth="17" strokeLinecap="round" fill="none" />
      <path d="M146 156 q-14 16 -24 20" stroke={FUR_DEEP} strokeWidth="17" strokeLinecap="round" fill="none" />
      {paw(70, 182)}
      {paw(130, 182)}
    </g>
  );
}

export default function SeatMascot({
  state = "welcome",
  size = 120,
  label,
  className,
}: {
  state?: MascotState;
  size?: number;
  /** Accessible name. Omit = decorative (aria-hidden). */
  label?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 200 224"
      width={size}
      height={Math.round(size * 1.12)}
      className={`mascot mascot--${state}${className ? ` ${className}` : ""}`}
      data-mascot-state={state}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <ellipse cx="100" cy="220" rx="52" ry="6" fill={INK} opacity="0.14" />
      <g className="mascot-bob">
        {/* Ears */}
        <circle cx="56" cy="46" r="21" fill={FUR_DEEP} />
        <circle cx="144" cy="46" r="21" fill={FUR_DEEP} />
        <circle cx="56" cy="46" r="10.5" fill={CREAM} />
        <circle cx="144" cy="46" r="10.5" fill={CREAM} />
        <circle cx="59" cy="49" r="7" fill={BLUSH} opacity="0.35" />
        <circle cx="141" cy="49" r="7" fill={BLUSH} opacity="0.35" />
        {/* Body: the arch itself, evergreen waistcoat */}
        <path d="M44 216 L44 150 A56 56 0 0 1 156 150 L156 216 Q100 226 44 216 Z" fill={VEST} />
        {/* Cream belly, a smaller inner arch */}
        <path d="M68 216 L68 168 A32 32 0 0 1 132 168 L132 216 Q100 222 68 216 Z" fill={CREAM} />
        {/* Lapels: the waistcoat is tailored, not a bib */}
        <path d="M68 168 A32 32 0 0 1 92 140 L84 176 A32 32 0 0 0 68 168 Z" fill={VEST_DEEP} opacity="0.85" />
        <path d="M132 168 A32 32 0 0 0 108 140 L116 176 A32 32 0 0 1 132 168 Z" fill={VEST_DEEP} opacity="0.85" />
        <path d="M74 214 L74 172 A26 26 0 0 1 126 172 L126 214" fill="none" stroke={GOLD} strokeWidth="1.6" strokeDasharray="3 4" opacity="0.45" />
        {/* Waistcoat opening + gold buttons */}
        <path d="M68 168 A32 32 0 0 1 132 168" fill="none" stroke={GOLD} strokeWidth="2" opacity="0.7" />
        <circle cx="60" cy="186" r="3" fill={GOLD} />
        <circle cx="140" cy="186" r="3" fill={GOLD} />
        {/* Feet */}
        <ellipse cx="66" cy="218" rx="17" ry="7" fill={FUR_DEEP} />
        <ellipse cx="134" cy="218" rx="17" ry="7" fill={FUR_DEEP} />
        <ellipse cx="66" cy="217" rx="8" ry="3.4" fill={CREAM} opacity="0.7" />
        <ellipse cx="134" cy="217" rx="8" ry="3.4" fill={CREAM} opacity="0.7" />
        {/* Head */}
        <circle cx="100" cy="88" r="54" fill={FUR} />
        <path d="M52 66 A54 54 0 0 1 148 66 A60 60 0 0 0 52 66 Z" fill="#fff4dd" opacity="0.28" />
        <path d="M48 104 A54 54 0 0 0 152 104 A58 58 0 0 1 48 104 Z" fill={FUR_DEEP} opacity="0.22" />
        {/* Muzzle */}
        <ellipse cx="100" cy="106" rx="27" ry="20" fill={CREAM} />
        <path d="M92 98 q8 -6 16 0 q-2 8 -8 8 q-6 0 -8 -8 Z" fill={INK} />
        <ellipse cx="96" cy="99" rx="3" ry="1.8" fill="#fff8ea" opacity="0.55" />
        <path d="M100 106 v5" stroke={INK} strokeWidth="2" strokeLinecap="round" opacity="0.5" />
        <Eyes state={state} />
        <Mouth state={state} />
        {/* Blush, kept faint — warmth, not cartoon */}
        <ellipse cx="62" cy="104" rx="7" ry="4.2" fill={BLUSH} opacity="0.34" />
        <ellipse cx="138" cy="104" rx="7" ry="4.2" fill={BLUSH} opacity="0.34" />
        {/* Champagne bow tie */}
        <g fill={GOLD}>
          <path d="M100 140 L76 129 q-6 11 0 22 Z" />
          <path d="M100 140 L124 129 q6 11 0 22 Z" />
          <path d="M84 134 l12 6 -12 6 M116 134 l-12 6 12 6" fill="none" stroke={INK} strokeWidth="1.6" opacity="0.22" strokeLinecap="round" />
          <circle cx="100" cy="140" r="6" fill={GOLD_LIGHT} />
        </g>
        {/* Star pin — the Arch-in-the-Night star, his one signature */}
        <path
          d="M132 162 l2.2 4.6 5 .7 -3.6 3.5 .9 5 -4.5 -2.4 -4.5 2.4 .9 -5 -3.6 -3.5 5 -.7 Z"
          fill="var(--vivid)"
        />
        <Arms state={state} />
        <Prop state={state} />
      </g>
    </svg>
  );
}
