/**
 * Day-count alignment (micro-step, 2026-12-12) — the dashboard
 * headline and the assistant panel must agree on days-to-go.
 *
 * Live repro: 2026-12-12 01:38 EET, demo event 2027-03-12 — the
 * dashboard said "90 days" (calendar-day difference) while the
 * panel said "91 days to go" (Math.ceil of elapsed milliseconds,
 * computed on a UTC server where it was still 2026-12-11).
 *
 * The shared helper (src/lib/shared/days-to-go.ts) counts calendar
 * days at the venue (Africa/Cairo), so the count is identical in
 * the host's browser and on the server, at any hour. These tests
 * pin the boundaries: today / tonight, tomorrow, partial days,
 * the exact repro hour, past dates, and unparseable input.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { calendarDaysUntil, daysToGo } from "@/lib/shared/days-to-go";
import { nightHeadline } from "@/components/dashboard/StatsSection";

/** An instant named in Cairo wall time (EET = UTC+2 in December). */
const cairo = (iso: string) => new Date(`${iso}+02:00`).getTime();

describe("daysToGo / calendarDaysUntil (shared calendar-day count)", () => {
  it("the live repro: 01:38 EET, event 90 calendar days out reads 90, not 91", () => {
    const now = cairo("2026-12-12T01:38:00");
    expect(daysToGo("2027-03-12T19:00:00", now)).toBe(90);
    expect(calendarDaysUntil("2027-03-12T19:00:00", now)).toBe(90);
  });

  it("same count all day: just after midnight and just before it", () => {
    expect(daysToGo("2027-03-12T19:00:00", cairo("2026-12-12T00:01:00"))).toBe(90);
    expect(daysToGo("2027-03-12T19:00:00", cairo("2026-12-12T23:59:00"))).toBe(90);
    // One minute into the next Cairo day the count steps down once.
    expect(daysToGo("2027-03-12T19:00:00", cairo("2026-12-13T00:01:00"))).toBe(89);
  });

  it("event later today is 0 (tonight), however many hours remain", () => {
    expect(daysToGo("2026-12-12T19:00:00", cairo("2026-12-12T01:38:00"))).toBe(0);
    expect(daysToGo("2026-12-12T19:00:00", cairo("2026-12-12T18:59:00"))).toBe(0);
    expect(calendarDaysUntil("2026-12-12T19:00:00", cairo("2026-12-12T23:30:00"))).toBe(0);
  });

  it("event tomorrow morning is 1, even under 24 hours away", () => {
    expect(daysToGo("2026-12-13T09:00:00", cairo("2026-12-12T23:30:00"))).toBe(1);
    expect(daysToGo("2026-12-13T09:00:00", cairo("2026-12-12T01:38:00"))).toBe(1);
  });

  it("past dates: signed count goes negative, display count clamps at 0", () => {
    const now = cairo("2026-12-12T12:00:00");
    expect(calendarDaysUntil("2026-12-11T19:00:00", now)).toBe(-1);
    expect(daysToGo("2026-12-11T19:00:00", now)).toBe(0);
    expect(daysToGo("2026-01-01T19:00:00", now)).toBe(0);
  });

  it("unparseable input is null, never NaN", () => {
    const now = cairo("2026-12-12T12:00:00");
    expect(daysToGo("not-a-date", now)).toBeNull();
    expect(daysToGo("", now)).toBeNull();
    expect(daysToGo("2027-02-30T19:00:00", now)).toBeNull();
    expect(daysToGo("2027-03-12T19:00:00", Number.NaN)).toBeNull();
    expect(calendarDaysUntil("2027-13-01T19:00:00", now)).toBeNull();
  });

  it("an offset/Z event string is read as that instant's venue date", () => {
    const now = cairo("2026-12-12T01:38:00");
    // 2027-03-12T19:00 Cairo = 17:00Z (EET, UTC+2).
    expect(daysToGo("2027-03-12T17:00:00.000Z", now)).toBe(90);
    // 23:30Z on Mar 11 is already Mar 12 at the venue.
    expect(daysToGo("2027-03-11T23:30:00.000Z", now)).toBe(90);
  });

  it("dashboard headline and panel count agree at the repro hour", () => {
    const now = cairo("2026-12-12T01:38:00");
    const headline = nightHeadline({
      invited: 120,
      arrived: 0,
      declined: 0,
      eventDate: "2027-03-12T19:00:00",
      hasSeating: true,
      now,
    });
    expect(headline).toEqual({ key: "nightBeginsIn", days: 90 });
    expect(daysToGo("2027-03-12T19:00:00", now)).toBe(90);
  });

  it("dashboard tonight/tomorrow/past states are unchanged", () => {
    const base = {
      invited: 120,
      arrived: 0,
      declined: 0,
      eventDate: "2026-12-12T19:00:00",
      hasSeating: true,
    };
    expect(nightHeadline({ ...base, now: cairo("2026-12-12T09:00:00") })).toEqual({
      key: "nightBeginsTonight",
    });
    expect(nightHeadline({ ...base, now: cairo("2026-12-11T09:00:00") })).toEqual({
      key: "nightBeginsTomorrow",
    });
    expect(nightHeadline({ ...base, now: cairo("2026-12-13T09:00:00") })).toBeNull();
  });
});

describe("one definition: both surfaces call the shared helper", () => {
  const read = (rel: string) =>
    fs.readFileSync(path.resolve(rel), "utf8");

  it("panel route uses daysToGo and carries no ceil day-count of its own", () => {
    const route = read("src/app/api/ai/panel-context/route.ts");
    expect(route).toContain('from "@/lib/shared/days-to-go"');
    expect(route).toContain("daysToGo(event.date)");
    expect(route).not.toContain("Math.ceil");
    expect(route).not.toContain("ceiling of days");
  });

  it("dashboard headline uses calendarDaysUntil and no startOfDay copy", () => {
    const stats = read("src/components/dashboard/StatsSection.tsx");
    expect(stats).toContain('from "@/lib/shared/days-to-go"');
    expect(stats).toContain("calendarDaysUntil(input.eventDate");
    expect(stats).not.toContain("startOfDay");
  });
});
