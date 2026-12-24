/**
 * Cost card 3 — phase-aware invite polling (fail-first).
 * Far from the event a guest tab does not need a 3 s version poll;
 * day-of/live, approval-waiting and seat-selecting keep 3 s;
 * long after the event the poll stops. Unknown date fails fast
 * (3 s) so a parse problem never silently slows live updates.
 * Sibling pins: door (Inventory39), dashboard and separate-halls
 * (Inventory40) pollers are phase-aware urgent (3 s far/live,
 * stops 12 h after start), never slowed in the far phase.
 */
import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  phasePollBaseMs,
  startPoller,
} from "@/lib/shared/poll-schedule";

const H = 3_600_000;
const start = Date.parse("2026-12-30T19:00:00.000Z");
const iso = new Date(start).toISOString();

describe("phasePollBaseMs", () => {
  it("far event (>24h) polls at 30s, day-of/live at 3s", () => {
    expect(phasePollBaseMs(iso, start - 72 * H)).toBe(30_000);
    expect(phasePollBaseMs(iso, start - 24 * H - 1)).toBe(30_000);
    expect(phasePollBaseMs(iso, start - 24 * H)).toBe(3_000);
    expect(phasePollBaseMs(iso, start - 1 * H)).toBe(3_000);
    expect(phasePollBaseMs(iso, start + 2 * H)).toBe(3_000);
  });
  it("urgent (approval wait / seat select) keeps 3s even when far", () => {
    expect(phasePollBaseMs(iso, start - 72 * H, true)).toBe(3_000);
  });
  it("stops 12h after start; urgent does not resurrect a finished event", () => {
    expect(phasePollBaseMs(iso, start + 12 * H)).toBe(3_000);
    expect(phasePollBaseMs(iso, start + 12 * H + 1)).toBeNull();
    expect(phasePollBaseMs(iso, start + 72 * H, true)).toBeNull();
  });
  it("unknown/invalid date fails fast at 3s (no silent slowdown)", () => {
    expect(phasePollBaseMs(null, start)).toBe(3_000);
    expect(phasePollBaseMs(undefined, start)).toBe(3_000);
    expect(phasePollBaseMs("not-a-date", start)).toBe(3_000);
  });
  it("measured saving arithmetic (F14, recomputed)", () => {
    // 300 open invitations, far phase: 300/3=100 req/s -> 300/30=10 req/s.
    expect(300 / (3_000 / 1000)).toBe(100);
    expect(300 / (phasePollBaseMs(iso, start - 72 * H)! / 1000)).toBe(10);
    // Per tab-hour: 1200 -> 120 version requests (-90%).
    expect(3_600_000 / 3_000).toBe(1200);
    expect(3_600_000 / phasePollBaseMs(iso, start - 72 * H)!).toBe(120);
  });
});

describe("startPoller dynamic base", () => {
  it("re-reads the base each cycle and stops when it returns null", async () => {
    vi.useFakeTimers();
    try {
      let base: number | null = 30_000;
      const tick = vi.fn(async () => true);
      const poller = startPoller(tick, {
        baseMs: () => base,
        random: () => 0.5,
      });
      await vi.advanceTimersByTimeAsync(29_999);
      expect(tick).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(tick).toHaveBeenCalledTimes(1);
      base = null; // event finished: no further ticks scheduled
      await vi.advanceTimersByTimeAsync(300_000);
      expect(tick).toHaveBeenCalledTimes(1);
      poller.stop();
    } finally {
      vi.useRealTimers();
    }
  });
  it("failure backoff can exceed a far-phase base (cap follows base)", async () => {
    vi.useFakeTimers();
    try {
      const tick = vi.fn(async () => false);
      const poller = startPoller(tick, {
        baseMs: () => 30_000,
        random: () => 0.5,
      });
      await vi.advanceTimersByTimeAsync(30_000);
      expect(tick).toHaveBeenCalledTimes(1);
      // Next delay = min(cap, 30s*2)=60s, not capped back to 30s.
      await vi.advanceTimersByTimeAsync(59_999);
      expect(tick).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(tick).toHaveBeenCalledTimes(2);
      poller.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("sibling pins + wiring", () => {
  it("dashboard + separate halls + door are urgent phase-aware (3s live, stops +12h)", () => {
    for (const f of [
      "src/components/dashboard/useDashboard.ts",
      "src/components/settings/SeparateHallsSection.tsx",
    ]) {
      const src = fs.readFileSync(f, "utf8");
      expect(src).toContain("phasePollBaseMs(eventDate, Date.now(), true)");
      expect(src).not.toContain("{ baseMs: 3000 }");
    }
    const door = fs.readFileSync("src/features/door/door-view.tsx", "utf8");
    expect(door).toContain(
      "phasePollBaseMs(eventDateRef.current, Date.now(), true)",
    );
    // Urgent keeps 3 s in the far phase and through the night;
    // only the +12 h stop is new (phasePollBaseMs pins above).
    expect(phasePollBaseMs(iso, start - 72 * H, true)).toBe(3_000);
    expect(phasePollBaseMs(iso, start + 2 * H, true)).toBe(3_000);
    expect(phasePollBaseMs(iso, start + 12 * H + 1, true)).toBeNull();
  });
  it("invite poller is phase-aware with urgent override", () => {
    const hook = fs.readFileSync("src/components/invite/useInviteFlow.ts", "utf8");
    expect(hook).toContain("phasePollBaseMs(");
    expect(hook).toContain("pendingRequestRef.current");
  });
});
