/**
 * Poll-identity churn: the 3 s seat poll hands the scene brand-new
 * table/seat objects (and InviteFlow a brand-new my-seat Set) even
 * when nothing changed. Every derived memo in Scene is keyed on
 * those identities, so each unchanged poll re-ran all seven
 * instance-writing layout effects (round/other/crown tables, seats,
 * chair backs, centrepieces, hero rings/beams), rewrote every
 * instance matrix/colour, flagged the full GPU buffers for
 * re-upload, and invalidated a demand frame — a full scene render
 * every 3 s while the guest is just reading, defeating
 * frameloop="demand". Simulation (lab arithmetic, not a phone
 * measurement): a 600-seat / 60-round-table hall re-uploads
 * seats 600x(64+12)B + backs 600x64B + round 60x(64+12)B +
 * centrepieces 60x64B = 92,400 B per unchanged poll, plus ~1,900
 * short-lived objects (flat seats, bridge points, signature maps).
 *
 * The fix stabilises tables + seat-id sets by CONTENT signature
 * before any derived memo, so an unchanged poll is identity-stable
 * and no instance effect runs. A real change (status, position,
 * kind, scale, orientation, straight row, VIP, seat label, my /
 * selected membership) must still change the signature — the
 * scene may never freeze on stale truth.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import type { TableWithSeats } from "@/lib/types";

function table(over: Partial<TableWithSeats> = {}): TableWithSeats {
  return {
    id: "t1", eventId: "e1", label: "T-01", kind: "round",
    x: 25, y: 40, vip: false,
    seats: [
      { id: "s1", tableId: "t1", eventId: "e1", label: "1", status: "FREE",
        heldByGuestId: null, holdExpiresAt: null, bookedByGuestId: null,
        tableLabel: "T-01", tableKind: "round", tableVip: false, tableX: 25, tableY: 40 },
      { id: "s2", tableId: "t1", eventId: "e1", label: "2", status: "BOOKED",
        heldByGuestId: null, holdExpiresAt: null, bookedByGuestId: "g1",
        tableLabel: "T-01", tableKind: "round", tableVip: false, tableX: 25, tableY: 40 },
    ],
    ...over,
  } as TableWithSeats;
}

describe("hall 3D poll identity — unchanged poll rewrites no instance buffers", () => {
  it("tables signature is stable across poll identities, exact on change", async () => {
    const mod = await import("@/components/hall3d/scene-shared");
    const sig = (mod as { hall3dTablesSignature?: unknown }).hall3dTablesSignature;
    expect(typeof sig).toBe("function");
    const fn = sig as (t: TableWithSeats[]) => string;
    const base = [table()];
    // New arrays/objects, same truth (the poll): same signature.
    expect(fn(JSON.parse(JSON.stringify(base)))).toBe(fn(base));
    // Every field the scene reads must break the signature.
    const seatFlip = table();
    seatFlip.seats = seatFlip.seats.map((s) =>
      s.id === "s1" ? { ...s, status: "HELD" as const } : s);
    expect(fn([seatFlip])).not.toBe(fn(base));
    expect(fn([table({ x: 26 })])).not.toBe(fn(base));
    expect(fn([table({ kind: "square" })])).not.toBe(fn(base));
    expect(fn([table({ vip: true })])).not.toBe(fn(base));
    expect(fn([table({ scale: 0.7 })])).not.toBe(fn(base));
    expect(fn([table({ kind: "long", orient: "h", hPct: 20 })]))
      .not.toBe(fn([table({ kind: "long", orient: "v", hPct: 20 })]));
    expect(fn([table({ kind: "row", straight: true })]))
      .not.toBe(fn([table({ kind: "row", straight: false })]));
    const relabel = table();
    relabel.seats = relabel.seats.map((s) => ({ ...s, label: `${s.label}x` }));
    expect(fn([relabel])).not.toBe(fn(base));
    expect(fn([table(), table({ id: "t2", label: "T-02" })])).not.toBe(fn(base));
  });

  it("seat-id set signature ignores Set identity and order, not membership", async () => {
    const mod = await import("@/components/hall3d/scene-shared");
    const sig = (mod as { hall3dSeatIdsSignature?: unknown }).hall3dSeatIdsSignature;
    expect(typeof sig).toBe("function");
    const fn = sig as (s?: Set<string>) => string;
    expect(fn(new Set(["s2", "s1"]))).toBe(fn(new Set(["s1", "s2"])));
    expect(fn(new Set(["s1"]))).not.toBe(fn(new Set(["s1", "s2"])));
    expect(fn(undefined)).toBe(fn(new Set()));
  });

  it("Scene stabilises tables and seat-id sets before derived memos", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/hall3d/Hall3D.tsx"), "utf8");
    expect(src).toContain("hall3dTablesSignature");
    expect(src).toContain("hall3dSeatIdsSignature");
    // Stabilisation happens before flatSeats is derived from tables.
    expect(src.indexOf("hall3dTablesSignature"))
      .toBeLessThan(src.indexOf("const flatSeats"));
    // Characterisation: demand rendering and the seat tap rule stay.
    expect(src).toContain('frameloop="demand"');
    expect(src).toContain('fs.seat.status !== "FREE" && !mine && !selected');
  });
});
