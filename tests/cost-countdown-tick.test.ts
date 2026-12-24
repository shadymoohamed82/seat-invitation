/**
 * Cost card: FilmCountdown ticked setNow every 1 s, but it displays
 * only days/hours/minutes (calm over urgency — no ticking seconds),
 * so 59 of 60 renders a minute produced identical digits, and the
 * interval ran forever after the event / in a hidden tab.
 *
 * The fix schedules one wake-up at the next displayed-minute flip
 * (the event start itself in the final minute), pauses while the
 * tab is hidden, and never ticks again once the event has begun.
 * countdownTickDelayMs is the pure cadence; these tests pin it
 * against countdownParts so the flip is neither early nor late.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { countdownTickDelayMs } from "@/components/wedding-film/WeddingFilmSection";
import { countdownParts } from "@/components/wedding-film/film-sections";

const NOW = Date.parse("2027-05-30T18:00:00.000Z");
const at = (diffMs: number) => new Date(NOW + diffMs).toISOString();
/** What the guest actually sees: days/hours/minutes, never seconds. */
const shown = (diffMs: number, afterMs = 0) => {
  const p = countdownParts(at(diffMs), new Date(NOW + afterMs));
  return p && { days: p.days, hours: p.hours, minutes: p.minutes };
};

describe("countdown tick cadence", () => {
  it("far phase: wakes exactly at the next minute flip, not every second", () => {
    const diff = 2 * 86_400_000 + 3 * 3_600_000 + 4 * 60_000 + 30_500;
    expect(countdownTickDelayMs(at(diff), NOW)).toBe(30_501);
    expect(shown(diff)).toEqual({ days: 2, hours: 3, minutes: 4 });
    expect(shown(diff, 30_499)).toEqual({ days: 2, hours: 3, minutes: 4 });
    expect(shown(diff, 30_501)).toEqual({ days: 2, hours: 3, minutes: 3 });
  });

  it("exact minute boundary flips immediately after, never a minute late", () => {
    expect(countdownTickDelayMs(at(120_000), NOW)).toBe(1);
    expect(shown(120_000)).toEqual({ days: 0, hours: 0, minutes: 2 });
    expect(shown(120_000, 1)).toEqual({ days: 0, hours: 0, minutes: 1 });
  });

  it("final minute: last wake is the event start, then it disappears", () => {
    expect(countdownTickDelayMs(at(30_500), NOW)).toBe(30_501);
    expect(shown(30_500)).toEqual({ days: 0, hours: 0, minutes: 0 });
    expect(shown(30_500, 30_501)).toBeNull();
  });

  it("never ticks again once begun or on an unparseable date (no ghost)", () => {
    expect(countdownTickDelayMs(at(0), NOW)).toBeNull();
    expect(countdownTickDelayMs(at(-60_000), NOW)).toBeNull();
    expect(countdownTickDelayMs("not-a-date", NOW)).toBeNull();
  });

  it("delay is always within (0, 60s] and lands on a real flip", () => {
    for (const diff of [61_000, 90_000, 3_599_000, 86_399_500, 30 * 86_400_000 + 1]) {
      const delay = countdownTickDelayMs(at(diff), NOW);
      expect(delay).not.toBeNull();
      expect(delay!).toBeGreaterThan(0);
      expect(delay!).toBeLessThanOrEqual(60_000);
      expect(shown(diff, delay! - 2)).toEqual(shown(diff));
      expect(shown(diff, delay!)).not.toEqual(shown(diff));
    }
  });

  it("component wires the cadence: no 1 s interval, hidden tab pauses", () => {
    // Design44 extract: countdown lives in film-countdown.tsx,
    // re-exported by WeddingFilmSection (import above unchanged).
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/wedding-film/film-countdown.tsx"),
      "utf8",
    );
    expect(src).not.toContain("setInterval(() => setNow");
    expect(src).toContain("countdownTickDelayMs(eventDate, Date.now())");
    expect(src).toContain('addEventListener("visibilitychange"');
    expect(src).toContain('removeEventListener("visibilitychange"');
  });
});
