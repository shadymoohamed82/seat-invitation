"use client";

/** Wedding worlds — one scene per world, still, aria-hidden.
 *  Linen botanical letter, kosha stage arch, dusk
 *  palm horizon, winter snow. One distinct element per
 *  world, not a motif stack. */
import type { WeddingWorldId } from "./ceremony-logic";
import styles from "./wedding-ceremony.module.css";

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
  if (world === "kosha") return <StageArch className={styles.sceneArch} />;
  if (world === "dusk-bank") {
    return (
      <>
        <PalmHorizon className={styles.sceneFoot} />
      </>
    );
  }
  if (world === "winter") {
    return (
      <>
        <span aria-hidden className={`${styles.winterSnow} absolute inset-0`} />
      </>
    );
  }
  return (
    <>
      <LinenFlap opening={opening} />
      <BotanicalCorners className={styles.sceneFoot} />
    </>
  );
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

/** Linen Letter scene: botanical sprigs pressed into both lower
 *  corners of the letter — the sheet is a garden page, not a
 *  beige void with one flower. Still, aria-hidden. */
export function BotanicalCorners({ className }: { className?: string }) {
  const sprig = (flip: boolean) => (
    <g transform={flip ? "translate(400 0) scale(-1 1)" : undefined}>
      <path d="M6 150 C26 104 44 70 84 38" stroke="var(--w-muted)" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity=".65" />
      <path d="M18 118 C4 108 -2 94 0 80 C16 84 26 98 18 118Z" fill="var(--w-muted)" opacity=".4" />
      <path d="M38 84 C26 70 24 54 30 40 C44 50 48 68 38 84Z" fill="var(--w-muted)" opacity=".32" />
      <path d="M58 58 C50 42 52 26 62 14 C72 28 70 46 58 58Z" fill="var(--w-muted)" opacity=".26" />
      {[0, 72, 144, 216, 288].map((deg) => (
        <ellipse key={deg} cx="92" cy="26" rx="9" ry="17" fill="var(--w-rose)" opacity=".5"
          transform={`rotate(${deg} 92 40)`} />
      ))}
      <circle cx="92" cy="40" r="6.5" fill="var(--w-accent)" opacity=".9" />
      {[0, 72, 144, 216, 288].map((deg) => (
        <ellipse key={deg} cx="34" cy="128" rx="6" ry="11" fill="var(--w-rose)" opacity=".38"
          transform={`rotate(${deg} 34 138)`} />
      ))}
      <circle cx="34" cy="138" r="4.5" fill="var(--w-accent)" opacity=".8" />
    </g>
  );
  return (
    <svg viewBox="0 0 400 150" className={className} aria-hidden fill="none"
      preserveAspectRatio="xMidYMax slice">
      {sprig(false)}
      {sprig(true)}
    </svg>
  );
}

/** Dusk Bank scene: palm silhouettes + water lines on the
 *  horizon — a Nile bank at maghrib, drawn once, still. */
export function PalmHorizon({ className }: { className?: string }) {
  const palm = (x: number, h: number, lean: number) => (
    <g transform={`translate(${x} 120)`} stroke="var(--w-ink)" fill="none" strokeLinecap="round">
      <path d={`M0 0 C${lean} ${-h * 0.5} ${lean * 1.6} ${-h * 0.8} ${lean * 2} ${-h}`}
        strokeWidth="4" opacity=".55" />
      {[-52, -28, -6, 18, 42].map((a) => (
        <path key={a} d={`M${lean * 2} ${-h} q${a} ${-14 - Math.abs(a) * 0.12} ${a * 1.7} ${6 + Math.abs(a) * 0.35}`}
          strokeWidth="3" opacity=".5" />
      ))}
    </g>
  );
  return (
    <svg viewBox="0 0 400 150" className={className} aria-hidden fill="none"
      preserveAspectRatio="xMidYMax slice">
      {palm(38, 92, 7)}
      {palm(356, 78, -6)}
      {palm(322, 54, -4)}
      <g stroke="var(--w-accent)" strokeLinecap="round" opacity=".65">
        <path d="M20 128 h120 M170 128 h90 M290 128 h90" strokeWidth="2.4" />
        <path d="M60 140 h90 M200 140 h130" strokeWidth="2" opacity=".7" />
      </g>
      <path d="M0 120 H400" stroke="var(--w-ink)" strokeWidth="2" opacity=".35" />
    </svg>
  );
}

/** Kosha scene: the stage arch itself — a tall gold aperture
 *  the names stand inside. */
export function StageArch({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 520" className={className} aria-hidden fill="none"
      preserveAspectRatio="xMidYMin slice">
      <path d="M36 520 V210 a164 190 0 0 1 328 0 V520" stroke="var(--w-accent)" strokeWidth="2" opacity=".55" />
      <path d="M58 520 V216 a142 168 0 0 1 284 0 V520" stroke="var(--w-accent)" strokeWidth="1.2" opacity=".35" />
    </svg>
  );
}

/** The opened hero's scene backdrop — same world, same scene as
 *  the sealed object, so opening reveals rather than replaces. */
export function WorldHeroScene({ world }: { world: WeddingWorldId }) {
  if (world === "linen") return <BotanicalCorners className={styles.sceneFoot} />;
  if (world === "dusk-bank") return <PalmHorizon className={styles.sceneFoot} />;
  if (world === "kosha") return <StageArch className={styles.sceneArch} />;
  return null;
}
