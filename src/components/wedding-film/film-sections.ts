/**
 * Wedding film — pure presentation rules (premium slice 2).
 *
 * Which sections each phase of the ONE link may show, the countdown
 * arithmetic, and the envelope seal initials. Pure and client-safe so
 * the phase law is unit-tested, not eyeballed: a save-the-date is
 * names + date + countdown only (the night rows and programme used
 * to leak into it), a thank-you is memory only.
 */
import type { WeddingPhase } from "@/lib/shared/wedding-film";

export interface FilmSections {
  /** "The night" practical rows + directions. */
  night: boolean;
  programme: boolean;
  story: boolean;
  gifts: boolean;
  hall: boolean;
  countdown: boolean;
}

export function filmSections(phase: WeddingPhase): FilmSections {
  switch (phase) {
    case "save-the-date":
      return { night: false, programme: false, story: false, gifts: false, hall: false, countdown: true };
    case "thank-you":
      return { night: false, programme: false, story: true, gifts: false, hall: false, countdown: false };
    case "invitation":
      return { night: true, programme: true, story: true, gifts: true, hall: true, countdown: true };
  }
}

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

/** Whole units until the event; null once it has begun (never negative). */
export function countdownParts(eventDateIso: string, now: Date): CountdownParts | null {
  const target = new Date(eventDateIso).getTime();
  if (Number.isNaN(target)) return null;
  const diff = target - now.getTime();
  if (diff <= 0) return null;
  const seconds = Math.floor(diff / 1000);
  return {
    days: Math.floor(seconds / 86_400),
    hours: Math.floor((seconds % 86_400) / 3_600),
    minutes: Math.floor((seconds % 3_600) / 60),
    seconds: seconds % 60,
  };
}

/**
 * Envelope seal initials from the event name: "Sara & Omar" -> "S · O",
 * "سارة وعمر" -> "س · ع". Falls back to a diamond when the name has no
 * usable letters — the seal never invents a monogram.
 */
export function sealInitials(eventName: string): string {
  const parts = eventName
    .split(/&|\+|\band\b|\s+و/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const initials = parts
    .slice(0, 2)
    .map((p) => [...p].find((ch) => /\p{L}/u.test(ch))?.toUpperCase())
    .filter(Boolean);
  return initials.length > 0 ? initials.join(" · ") : "◆";
}
