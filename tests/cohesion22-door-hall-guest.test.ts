/**
 * Cohesion22 door/hall/guest defects (fail-first):
 * 1. Manual + walk-in offline replay must reuse the SAME operationId
 *    as the online POST (scan path already does, D3) — a lost
 *    response must not double-count a walk-in or re-enter a guest.
 *    Both also need the scan path's hung-POST timeout into queue.
 * 2. Every door verdict buzzes distinctly: entered / already /
 *    not-admitted / queued — colour + word + vibration, never
 *    colour alone in a loud zaffa.
 * 3. Hall 3D has an FPS budget: low-end device or a large hall
 *    drops to dpr 1 + no shadows instead of crawling; the 2D map
 *    remains the static fallback.
 * 4. Arabic table/seat labels are never letter-spaced (tracking
 *    disconnects joined Arabic letters) on ticket or door card.
 * 5. QR generation failure never leaves an endless skeleton on the
 *    guest ticket — the typed entry code is the fallback.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("door offline same operation id (manual + walk-in)", () => {
  it("queueManualCheckIn / queueWalkIn accept a caller operationId", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    const { queueManualCheckIn, queueWalkIn } = await import(
      "@/lib/checkin-queue"
    );
    const manual = queueManualCheckIn("g1", {
      eventId: "e1",
      operationId: "op-manual-1",
    } as never);
    expect(manual.operationId).toBe("op-manual-1");
    const walkin = queueWalkIn(
      "Sara",
      2,
      "e1",
      undefined,
      undefined,
      undefined,
      "op-walkin-1" as never,
    );
    expect(walkin.operationId).toBe("op-walkin-1");
    vi.unstubAllGlobals();
  });

  it("manual + walk-in mint once, time out, and queue the same id", () => {
    const src = read("src/components/door/use-door-guest-actions.ts");
    // One mint per action, shared POST -> queue.
    expect(src).toContain("const operationId = newOperationId();");
    expect(src).not.toContain("operationId: newOperationId(),");
    expect(src).toContain("operationId,");
    // Hung POST aborts into the queue like the scan path.
    expect(src).toContain("AbortController");
    expect(src).toContain("signal: abort.signal");
  });
});

describe("door verdict vibration", () => {
  it("four distinct patterns, best-effort", async () => {
    const patterns: unknown[] = [];
    vi.stubGlobal("navigator", {
      vibrate: (p: unknown) => {
        patterns.push(p);
        return true;
      },
    });
    const mod = (await import("@/components/door/door-feedback")) as Record<
      string,
      unknown
    >;
    const buzz = mod.vibrateDoorVerdict as (v: string) => void;
    expect(typeof buzz).toBe("function");
    for (const v of ["entered", "already-entered", "not-admitted", "queued"]) {
      buzz(v);
    }
    expect(new Set(patterns.map((p) => JSON.stringify(p))).size).toBe(4);
    vi.unstubAllGlobals();
  });

  it("notices and queued cards buzz; entered/already keep theirs", () => {
    const submit = read("src/components/door/use-door-submit.ts");
    const actions = read("src/components/door/use-door-guest-actions.ts");
    expect(submit).toContain('vibrateDoorVerdict("not-admitted")');
    expect(submit).toContain('vibrateDoorVerdict("queued")');
    expect(actions).toContain('vibrateDoorVerdict("not-admitted")');
    expect(actions).toContain('vibrateDoorVerdict("queued")');
  });
});

describe("hall 3D FPS budget", () => {
  it("low-end / large hall degrades, normal keeps quality", async () => {
    const mod = (await import("@/components/hall3d/scene-shared")) as Record<
      string,
      unknown
    >;
    const budget = mod.hall3dRenderBudget as (input: {
      seatCount: number;
      deviceMemory?: number;
      hardwareConcurrency?: number;
    }) => { dpr: [number, number]; shadows: boolean; antialias: boolean };
    expect(typeof budget).toBe("function");
    expect(budget({ seatCount: 120, deviceMemory: 8, hardwareConcurrency: 8 }))
      .toEqual({ dpr: [1, 1.5], shadows: true, antialias: true });
    expect(budget({ seatCount: 120, deviceMemory: 2, hardwareConcurrency: 8 }).shadows)
      .toBe(false);
    expect(budget({ seatCount: 120, deviceMemory: 2, hardwareConcurrency: 8 }).antialias)
      .toBe(false);
    expect(budget({ seatCount: 900, deviceMemory: 8, hardwareConcurrency: 8 }).dpr)
      .toEqual([1, 1]);
    expect(budget({ seatCount: 120, hardwareConcurrency: 2 }).shadows).toBe(false);
  });

  it("Canvas consumes the budget instead of hard-coded quality", () => {
    const src = read("src/components/hall3d/Hall3D.tsx");
    expect(src).toContain("hall3dRenderBudget");
    expect(src).not.toContain("dpr={[1, 1.5]}");
  });
});

describe("Arabic labels + QR failure fallback", () => {
  it("table/seat eyebrows letter-space only in English", () => {
    for (const file of [
      "src/components/invite/EntryCard.tsx",
      "src/components/door/door-scan-sections.tsx",
    ]) {
      const src = read(file);
      expect(src, file).not.toMatch(
        /className="block text-\[11px\] font-bold (uppercase )?tracking-\[0\.25em\]/,
      );
      expect(src, file).toContain('lang === "ar"');
    }
  });

  it("QR failure ends the skeleton; entry code stays the fallback", () => {
    const flow = read("src/components/invite/useInviteFlow.ts");
    const card = read("src/components/invite/EntryCard.tsx");
    expect(flow).toContain("qrFailed");
    expect(card).toContain("qrFailed");
  });
});
