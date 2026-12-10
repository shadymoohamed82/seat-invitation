/**
 * Step 9 polish (D-C3, CheckInPage site) — the /checkin still-outside
 * list shows no seat span at all on a seatless event.
 *
 * The rule (data-driven, Phase 3: venue_id IS NULL = no hall):
 * no seating -> no seat line at all, not even a dash. "No seat yet"
 * stays correct on seated events. The gate is `hasSeating`
 * (eventVenueId !== null), fed by loadEventMeta from the same
 * public event payload the page already fetches.
 *
 * This is a source pin (the platform-feel-step8 / checkin-order
 * pattern): CheckInPage's full render needs the camera + the
 * scoped-event URL + the still-outside poll, so the rendered
 * proof is the browser check on the scratch build (seatless event,
 * list expanded, no "No seat yet" anywhere). The pin below proves
 * the gate is wired in the code and cannot regress silently.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const readSrc = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), "src", rel), "utf8");

describe("Step 9 D-C3 — /checkin still-outside list has no seat span on a seatless event", () => {
  it("the seat span in the still-outside row is gated on hasSeating, fed by loadEventMeta", () => {
    const src = readSrc("components/CheckInPage.tsx");
    // The gate: hasSeating is the unified rule (null venueId =
    // no seats by design), defined once next to the state.
    expect(src).toContain("const hasSeating = eventVenueId !== null;");
    // The plumbing: loadEventMeta reads venueId off the public
    // event payload (null for a no-hall event) into state.
    expect(src).toContain("setEventVenueId(data.event.venueId ?? null);");
    // The row: the seat span renders only when the event has
    // seating — the name + party size render unconditionally.
    const gate = src.indexOf("{hasSeating && (");
    expect(gate, "the still-outside seat span must be gated on hasSeating").toBeGreaterThan(-1);
    const seatLine = src.indexOf("dict.stillOutsideNoTable", gate);
    expect(seatLine, "the gated span must be the seat span").toBeGreaterThan(gate);
    // And the gate sits inside the still-outside list (after the
    // list header, before the pending-approval section).
    const listHeader = src.indexOf("dict.stillOutsideTitle");
    expect(listHeader).toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(listHeader);
  });
});
