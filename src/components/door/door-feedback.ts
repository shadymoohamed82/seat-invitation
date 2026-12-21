"use client";
/**
 * D4 (Transform4) — door haptics. In a loud zaffa hall the cousin on
 * the door may not hear or even glance at the card between family
 * members, so the phone says it in the hand: one short buzz =
 * entered; a long triple buzz = already entered, stop and look.
 * Best-effort only (iOS Safari has no vibrate) — never throws,
 * never blocks the scan.
 */
export function vibrateDoorResult(alreadyEntered: boolean): void {
  try {
    navigator.vibrate?.(alreadyEntered ? [140, 70, 140, 70, 260] : [70]);
  } catch {
    // No haptics on this device — the card still carries the truth.
  }
}
