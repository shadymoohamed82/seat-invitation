"use client";

/**
 * RSVP confirmation celebration (slice C) — tasteful, per occasion,
 * once per session. Pure CSS particles (transform/opacity), zero
 * dependencies: canvas-confetti (ISC) was checked and declined —
 * ~7 kB gzip for a 1.9 s moment inside the invite budget.
 * Persona-true: wedding diamonds, henna petals, birthday confetti,
 * graduation stars, baby soft dots; a company/conference
 * confirmation gets one quiet gold ring pulse and no rain.
 * Reduced motion: nothing falls, nothing pulses — the confirmed
 * card itself is the celebration. Decorative only: aria-hidden,
 * pointer-events none, never delays or covers the confirmation.
 */
import { useEffect, useState } from "react";
import { celebrationFor, celebrationKey, particles } from "./motion-logic";
import { prefersReducedMotion } from "./useReveal";
import styles from "./motion.module.css";

export default function Celebration({
  eventType,
  eventId,
  guestId,
  color,
  /** Sample/preview only: play even if this session already did. */
  force = false,
}: {
  eventType: string | null | undefined;
  eventId: string;
  guestId: string;
  /** Theme gold — the 10% accent, never a rainbow. */
  color: string;
  force?: boolean;
}) {
  const [play, setPlay] = useState(false);
  const spec = celebrationFor(eventType);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    if (!force) {
      try {
        const key = celebrationKey(eventId, guestId);
        if (window.sessionStorage.getItem(key)) return;
        window.sessionStorage.setItem(key, "1");
      } catch {
        /* private mode: celebrate once this mount */
      }
    }
    setPlay(true);
    const id = setTimeout(() => setPlay(false), 2600);
    return () => clearTimeout(id);
  }, [eventId, guestId, force]);

  if (!play) return null;
  return (
    <div aria-hidden className={styles.celebration} style={{ color }}>
      {spec.particles === 0 ? (
        <span className={styles.ringPulse} />
      ) : (
        particles(spec.particles).map((p, i) => (
          <span
            key={i}
            data-motif={spec.motif}
            className={styles.particle}
            style={
              {
                left: `${p.left}%`,
                background: i % 3 === 0 ? "transparent" : color,
                border: i % 3 === 0 ? `1.5px solid ${color}` : undefined,
                animationDelay: `${p.delay}ms`,
                "--p-fall": `${p.fall}px`,
                "--p-drift": `${p.drift}px`,
                "--p-rotate": `${p.rotate}deg`,
                "--p-scale": p.scale,
              } as React.CSSProperties
            }
          />
        ))
      )}
    </div>
  );
}
