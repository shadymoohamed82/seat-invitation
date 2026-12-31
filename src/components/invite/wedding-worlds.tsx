"use client";

/**
 * Wedding worlds — original material ornaments (Invite35).
 *
 * One distinct material per world, drawn as inline SVG + CSS
 * gradients only (no background photos, no canvas, no copied
 * competitor asset — study-never-copy):
 *   linen     — a pressed-flower sprig taped to the letter;
 *   kosha     — a rose arch with string lights over velvet;
 *   dusk-bank — mashrabiya shadow geometry + one lotus line;
 *   winter    — preserved candlelit arch (snow/glow in CSS).
 * All decoration is aria-hidden and still; the one signature
 * motion per world lives in wedding-ceremony.module.css and
 * stills under prefers-reduced-motion.
 */
import type { WeddingWorldId } from "./ceremony-logic";
import styles from "./wedding-ceremony.module.css";

/** Pressed flower: five blush petals, sage stem, taped corner. */
export function PressedFlower({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 160" className={className} aria-hidden fill="none">
      <path d="M60 158 C58 118 56 92 60 62" stroke="var(--w-muted)" strokeWidth="2.4" strokeLinecap="round" opacity=".75" />
      <path d="M59 118 C44 112 34 100 32 86 C47 88 57 99 59 118Z" fill="var(--w-muted)" opacity=".45" />
      <path d="M60 102 C74 97 83 86 85 73 C71 75 62 86 60 102Z" fill="var(--w-muted)" opacity=".35" />
      {[0, 72, 144, 216, 288].map((deg) => (
        <ellipse key={deg} cx="60" cy="38" rx="13" ry="24"
          fill="var(--w-rose)" opacity=".55"
          transform={`rotate(${deg} 60 56)`} />
      ))}
      <circle cx="60" cy="56" r="9" fill="var(--w-accent)" opacity=".85" />
      <circle cx="60" cy="56" r="4" fill="var(--w-surface)" opacity=".8" />
    </svg>
  );
}

/** Rose arch: two climbing stems meeting over the names. */
export function RoseArch({ className }: { className?: string }) {
  const roses: Array<[number, number, number]> = [
    [26, 150, 11], [20, 108, 9], [30, 68, 10], [58, 38, 9],
    [100, 22, 11], [142, 38, 9], [170, 68, 10], [180, 108, 9], [174, 150, 11],
  ];
  return (
    <svg viewBox="0 0 200 170" className={className} aria-hidden fill="none"
      preserveAspectRatio="xMidYMin meet">
      <path d="M24 170 C18 96 34 30 100 16 C166 30 182 96 176 170"
        stroke="var(--w-muted)" strokeWidth="2.2" opacity=".55" />
      <path d="M38 170 C34 104 48 46 100 32 C152 46 166 104 162 170"
        stroke="var(--w-accent)" strokeWidth="1.2" opacity=".5" />
      {roses.map(([cx, cy, r], i) => (
        <g key={i}>
          {[0, 72, 144, 216, 288].map((deg) => (
            <ellipse key={deg} cx={cx} cy={cy - r * 0.42} rx={r * 0.42} ry={r * 0.72}
              fill="var(--w-rose)" opacity=".72"
              transform={`rotate(${deg} ${cx} ${cy})`} />
          ))}
          <circle cx={cx} cy={cy} r={r * 0.3} fill="var(--w-accent)" opacity=".95" />
        </g>
      ))}
    </svg>
  );
}

/** String lights: two catenary swags, warm still bulbs. */
export function StringLights({ className }: { className?: string }) {
  const swag = (x0: number, x1: number, dip: number, n: number) =>
    Array.from({ length: n }, (_, i) => {
      const t = (i + 0.5) / n;
      const x = x0 + (x1 - x0) * t;
      const y = 6 + dip * 4 * t * (1 - t);
      return [x, y] as const;
    });
  const bulbs = [...swag(4, 196, 26, 7), ...swag(30, 170, 18, 5)];
  return (
    <svg viewBox="0 0 200 52" className={className} aria-hidden fill="none"
      preserveAspectRatio="none">
      <path d="M4 6 Q100 58 196 6" stroke="var(--w-accent)" strokeWidth="1" opacity=".45" />
      <path d="M30 6 Q100 42 170 6" stroke="var(--w-accent)" strokeWidth="1" opacity=".3" />
      {bulbs.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y + 5} r="6.5" fill="var(--w-accent)" opacity=".22" />
          <circle cx={x} cy={y + 5} r="2.6" fill="var(--w-accent)" opacity=".95" />
        </g>
      ))}
    </svg>
  );
}

/** One lotus line — the Dusk Bank signature, drawn once. */
export function LotusLine({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 44" className={className} aria-hidden fill="none">
      <path d="M80 6 C88 16 88 28 80 36 C72 28 72 16 80 6Z"
        fill="var(--w-rose)" opacity=".75" />
      <path d="M52 14 C64 18 72 27 74 37 C62 35 54 27 52 14Z"
        fill="var(--w-rose)" opacity=".5" />
      <path d="M108 14 C96 18 88 27 86 37 C98 35 106 27 108 14Z"
        fill="var(--w-rose)" opacity=".5" />
      <path d="M18 38 C48 46 112 46 142 38" stroke="var(--w-accent)"
        strokeWidth="1.6" strokeLinecap="round" opacity=".8" />
    </svg>
  );
}

/** Mashrabiya shadow screen — geometric lattice, CSS-drawn. */
export function MashrabiyaShadow({ opening }: { opening?: boolean }) {
  return (
    <span aria-hidden data-part="mashrabiya"
      className={`${styles.mashrabiya} ${opening ? styles.mashrabiyaOpening : ""}`} />
  );
}

/** Velvet curtain panels that part on opening (Kosha). */
export function VelvetPanels({ opening }: { opening?: boolean }) {
  return (
    <>
      <span aria-hidden data-part="velvet-start"
        className={`${styles.velvetPanel} ${styles.velvetStart} ${opening ? styles.velvetOpening : ""}`} />
      <span aria-hidden data-part="velvet-end"
        className={`${styles.velvetPanel} ${styles.velvetEnd} ${opening ? styles.velvetOpening : ""}`} />
    </>
  );
}

/** Linen envelope flap — lifts on opening. */
export function LinenFlap({ opening }: { opening?: boolean }) {
  return (
    <span aria-hidden data-part="linen-flap"
      className={`${styles.linenFlap} ${opening ? styles.linenFlapOpening : ""}`} />
  );
}

/** The sealed object's world material, behind the words. */
export function WorldSealedMaterial({
  world,
  opening,
}: {
  world: WeddingWorldId;
  opening: boolean;
}) {
  if (world === "kosha") {
    return (
      <>
        <VelvetPanels opening={opening} />
        <StringLights className={styles.stringLights} />
        <RoseArch className={styles.roseArch} />
      </>
    );
  }
  if (world === "dusk-bank") {
    return (
      <>
        <MashrabiyaShadow opening={opening} />
        <span aria-hidden className={styles.duskSun} />
        <span aria-hidden className={styles.duskHorizon} />
      </>
    );
  }
  if (world === "winter") {
    return (
      <>
        <span aria-hidden className={`${styles.winterSnow} absolute inset-0`} />
        <span aria-hidden className={`${styles.candleGlow} absolute inset-0`} />
      </>
    );
  }
  return <LinenFlap opening={opening} />;
}

/** Divider between names and date — each world's own gesture. */
export function WorldDivider({ world }: { world: WeddingWorldId }) {
  if (world === "dusk-bank") return <LotusLine className={styles.lotusDivider} />;
  if (world === "kosha") {
    return (
      <span aria-hidden className={styles.roseDivider}>
        <span className={styles.dividerLine} />
        <span className={styles.roseDot} />
        <span className={styles.dividerLine} />
      </span>
    );
  }
  if (world === "linen") {
    return (
      <span aria-hidden className={styles.roseDivider}>
        <span className={styles.dividerLine} />
        <span className={styles.pressedDot} />
        <span className={styles.dividerLine} />
      </span>
    );
  }
  return (
    <span aria-hidden className={styles.roseDivider}>
      <span className={styles.dividerLine} />
      <span className={styles.winterStar}>✦</span>
      <span className={styles.dividerLine} />
    </span>
  );
}
