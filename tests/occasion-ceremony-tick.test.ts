/**
 * OccasionCeremony tick defect: the ceremony re-rendered the whole
 * card on an unaligned 30 s setInterval — the displayed minute could
 * sit stale for just under 30 s, half the renders showed identical
 * digits, and the interval ran forever after the event (and on an
 * unreadable date). Worse, quiet-days (katb-kitab) and none
 * (baby-shower) never ticked at all: `now` froze at mount, so a card
 * left open across midnight kept yesterday's day count, and one left
 * open past the event kept its calendar link and reply verb until a
 * reload. A guest who dwelt on the sealed card opened onto the same
 * stale `now`. The wedding film already fixed its half of this
 * (countdownTickDelayMs); the occasion ceremony never got the same
 * cadence.
 *
 * ceremonyTickDelayMs is the pure cadence: one wake at the next
 * instant something rendered from `now` actually changes — the
 * minute flip (full), local midnight or the event start, whichever
 * first (quiet-days), the event start (none: calendar link drops) —
 * then one final wake a day after the event, when replies close and
 * the lifecycle notice replaces the reply verb. After that, and on
 * an unreadable date, it never ticks again. Far wakes are capped at
 * a day: a raw multi-month setTimeout overflows 2^31-1 ms and fires
 * immediately, which would spin the whole ceremony.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ceremonyTickDelayMs,
  daysUntil,
} from "@/components/invite/occasion-ceremony-logic";
import { countdownParts } from "@/components/wedding-film/film-sections";

const DAY = 86_400_000;
/** Local wall-clock instant -> ISO, so midnight cases hold in any TZ. */
const local = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0, ms = 0) =>
  new Date(y, mo, d, h, mi, s, ms);

describe("ceremony tick cadence", () => {
  it("full: wakes exactly at the next displayed-minute flip, not every 30 s", () => {
    const now = local(2027, 4, 1, 12, 0, 0);
    const event = new Date(now.getTime() + 2 * DAY + 3 * 3_600_000 + 4 * 60_000 + 30_500);
    const iso = event.toISOString();
    expect(ceremonyTickDelayMs("full", iso, now.getTime())).toBe(30_501);
    const shown = (afterMs: number) => {
      const p = countdownParts(iso, new Date(now.getTime() + afterMs));
      return p && { days: p.days, hours: p.hours, minutes: p.minutes };
    };
    expect(shown(30_499)).toEqual(shown(0));
    expect(shown(30_501)).not.toEqual(shown(0));
  });

  it("full: exact minute boundary flips immediately after, never late", () => {
    const now = local(2027, 4, 1, 12, 0, 0).getTime();
    const iso = new Date(now + 120_000).toISOString();
    expect(ceremonyTickDelayMs("full", iso, now)).toBe(1);
  });

  it("quiet-days: wakes at local midnight, when the day count drops", () => {
    const now = local(2027, 4, 1, 23, 30);
    const event = local(2027, 4, 15, 19, 0);
    const delay = ceremonyTickDelayMs("quiet-days", event.toISOString(), now.getTime());
    expect(delay).toBe(30 * 60_000 + 1);
    expect(daysUntil(event.toISOString(), now)).toBe(14);
    expect(daysUntil(event.toISOString(), new Date(now.getTime() + delay!))).toBe(13);
  });

  it("quiet-days: on the event day the event start wins over midnight", () => {
    const now = local(2027, 4, 15, 18, 0);
    const event = local(2027, 4, 15, 19, 0);
    expect(ceremonyTickDelayMs("quiet-days", event.toISOString(), now.getTime()))
      .toBe(3_600_000 + 1);
  });

  it("none: no countdown theatre, but the calendar link still drops on time", () => {
    const now = local(2027, 4, 1, 12, 0).getTime();
    expect(ceremonyTickDelayMs("none", new Date(now + 2 * 3_600_000).toISOString(), now))
      .toBe(2 * 3_600_000 + 1);
    // Months away: capped at a day, never past the setTimeout ceiling.
    expect(ceremonyTickDelayMs("none", new Date(now + 90 * DAY).toISOString(), now))
      .toBe(DAY);
  });

  it("after the event: one final wake when replies close, then silence", () => {
    const event = local(2027, 4, 15, 19, 0).getTime();
    const iso = new Date(event).toISOString();
    for (const mode of ["full", "quiet-days", "none"] as const) {
      // An hour into the night: wake a day after the start (+1 ms),
      // when the lifecycle notice replaces the reply verb.
      expect(ceremonyTickDelayMs(mode, iso, event + 3_600_000))
        .toBe(DAY - 3_600_000 + 1);
      // At/after that boundary, and long past: never ticks again.
      expect(ceremonyTickDelayMs(mode, iso, event + DAY)).toBeNull();
      expect(ceremonyTickDelayMs(mode, iso, event + 40 * DAY)).toBeNull();
      // Unreadable date: no ghost tick in any mode.
      expect(ceremonyTickDelayMs(mode, "not-a-date", event)).toBeNull();
    }
  });

  it("delay is always within (0, 1 day] — no overflow, no busy loop", () => {
    const now = local(2027, 4, 1, 12, 0, 0, 123).getTime();
    for (const mode of ["full", "quiet-days", "none"] as const) {
      for (const diff of [1, 999, 61_000, 3_599_000, DAY - 1, 30 * DAY, 365 * DAY]) {
        const delay = ceremonyTickDelayMs(mode, new Date(now + diff).toISOString(), now);
        expect(delay).not.toBeNull();
        expect(delay!).toBeGreaterThan(0);
        expect(delay!).toBeLessThanOrEqual(DAY);
      }
    }
  });

  it("component wires the cadence: no 30 s interval, hidden tab pauses, fresh on open", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/invite/OccasionCeremony.tsx"),
      "utf8",
    );
    expect(src).not.toContain("setInterval(() => setNow");
    expect(src).not.toContain("30_000");
    // Quiet/none are no longer excluded from ticking.
    expect(src).not.toContain('config.countdown !== "full"');
    expect(src).toContain("ceremonyTickDelayMs(config.countdown, event.date, Date.now())");
    expect(src).toContain('addEventListener("visibilitychange"');
    expect(src).toContain('removeEventListener("visibilitychange"');
    // The opening timer is cleared on unmount — no setState after it.
    expect(src).toContain("clearTimeout(openingTimer.current)");
  });
});
