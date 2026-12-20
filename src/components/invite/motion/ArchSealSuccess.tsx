/**
 * The ONE watched moment (Transform3): on confirmation success the
 * Arch-in-the-Night draws itself and the seal stamps down inside
 * it — original SVG/CSS, no library, ~1.2s total. Decorative only
 * (aria-hidden): the success itself is text in an aria-live region
 * beside it, never motion alone. Reduced motion: the finished
 * arch + seal, static, from the first frame.
 */
import styles from "./arch-seal.module.css";

export default function ArchSealSuccess({ color }: { color: string }) {
  return (
    <svg
      aria-hidden
      focusable="false"
      data-arch-seal-success
      className={styles.root}
      viewBox="0 0 120 96"
      width="120"
      height="96"
      style={{ color }}
    >
      {/* The arch: two pillars and the night curve between them. */}
      <path
        className={styles.arch}
        d="M22 88 V46 C22 24 38 10 60 10 C82 10 98 24 98 46 V88"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        pathLength={100}
      />
      <path
        className={styles.archInner}
        d="M32 88 V48 C32 30 44 19 60 19 C76 19 88 30 88 48 V88"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.55"
        pathLength={100}
      />
      {/* The seal: stamps into the arch's heart and settles. */}
      <g className={styles.seal}>
        <circle cx="60" cy="56" r="15" fill="currentColor" opacity="0.14" />
        <circle
          cx="60"
          cy="56"
          r="15"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path
          className={styles.tick}
          d="M52.5 56.5 L57.5 61.5 L68 50.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={100}
        />
      </g>
      {/* Ground line the pillars stand on. */}
      <path
        className={styles.ground}
        d="M12 88 H108"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.6"
        pathLength={100}
      />
    </svg>
  );
}
