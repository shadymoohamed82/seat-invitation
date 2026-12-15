"use client";

/**
 * Countdown tick (slice C): when a unit's value changes, the new
 * digit settles in from above (transform/opacity, 450 ms); units
 * that did not change do not move. Calm over urgency — the
 * countdown still shows no ticking seconds. The parent carries
 * role="timer" + a spoken label, so the digits are aria-hidden
 * and screen readers are never chattered at once a minute.
 * Reduced motion: the digit simply is (CSS still).
 */
import styles from "./motion.module.css";

export default function TickNumber({ text }: { text: string }) {
  return (
    <span aria-hidden className="inline-block overflow-hidden">
      <span key={text} className={styles.tick}>
        {text}
      </span>
    </span>
  );
}
