"use client";
/**
 * D4 (Transform4) + Cohesion22 — door haptics for EVERY verdict.
 * In a loud zaffa hall the cousin on the door may not hear or even
 * glance at the card between family members, so the phone says it
 * in the hand, and each verdict feels different — colour + word +
 * vibration, never colour alone:
 *   entered       one short buzz
 *   already       long triple buzz — stop and look
 *   not-admitted  one long buzz — this guest does not walk in
 *   queued        double short buzz — saved on this phone, syncs
 * Best-effort only (iOS Safari has no vibrate) — never throws,
 * never blocks the scan.
 */
export type DoorVerdict = "entered" | "already-entered" | "not-admitted" | "queued";

const PATTERNS: Record<DoorVerdict, number | number[]> = {
  entered: [70],
  "already-entered": [140, 70, 140, 70, 260],
  "not-admitted": [320],
  queued: [60, 60, 60],
};

export function vibrateDoorVerdict(verdict: DoorVerdict): void {
  try {
    navigator.vibrate?.(PATTERNS[verdict]);
  } catch {
    // No haptics on this device — the card still carries the truth.
  }
}

export function vibrateDoorResult(alreadyEntered: boolean): void {
  vibrateDoorVerdict(alreadyEntered ? "already-entered" : "entered");
}

/** Hung-POST ceiling before a door action queues offline (D3).
 *  One budget for scan, manual and walk-in: the cousin's thumb
 *  never waits on dead venue Wi-Fi with a spinner. */
export const DOOR_POST_TIMEOUT_MS = 8000;
