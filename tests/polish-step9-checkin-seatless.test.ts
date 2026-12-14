/**
 * Step 9 polish (D-C3) — the door still-outside list shows no seat
 * span at all on a seatless event. W3-01: DoorView is the one door
 * runtime, so the pin lives there. Rule (Phase 3: venue_id IS NULL
 * = no hall): no seating -> no seat line, not even a dash.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const readSrc = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), "src", rel), "utf8");

describe("Step 9 D-C3 — door still-outside list has no seat span on a seatless event", () => {
  it("hasSeating gates the seat line, fed by the public event payload", () => {
    const src =
      readSrc("features/door/door-view.tsx") +
      readSrc("components/door/use-door-meta.ts");
    expect(src).toContain("const hasSeating = eventVenueId !== null;");
    expect(src).toContain("setEventVenueId(data.event.venueId");
    const gate = src.indexOf("if (!hasSeating) return null;");
    expect(gate, "seat line must be gated on hasSeating").toBeGreaterThan(-1);
    const seatLine = src.indexOf("dict.stillOutsideNoTable", gate);
    expect(seatLine).toBeGreaterThan(gate);
  });
});
