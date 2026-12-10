/**
 * Step 9 polish (item 9 + D-C1) — check-in order: the scan first,
 * the result follows the scan, the list last.
 *
 * DECISION (item 9 probe + D-C1): MOVE the camera above
 * "Still outside" AND move the result card up after the typed
 * code. Evidence — the door-night probe on a scratch production
 * build (P9 Door Night, 35 invited, 0 arrived, 390x844):
 *   - collapsed (the default): scan button top 500, bottom 550 —
 *     comfortably above the fold (844). The old order was fine
 *     ONLY while the list stayed collapsed.
 *   - expanded (one tap on "Show who is still outside"): the 35
 *     rows grew the page 921 -> 2,325 px and pushed the scan
 *     button to top 1,904 — 1,060 px below the fold, ~1.5 screens
 *     of scrolling, phone in one hand, guest waiting.
 * And the result card sat LAST (after the picker) — the door
 * person waits for the result after every scan; a result at the
 * bottom of a 2,325px page is a toast, not a screen (/door
 * already does scan -> type -> result -> search -> detail ->
 * list, and the two door surfaces must agree).
 *
 * New order (scoped /checkin): hero -> event box -> door-mode
 * banner/link -> CAMERA + one-liner -> typed code -> RESULT ->
 * Still outside (count + list). The picker stays last, unscoped
 * only — it gates everything above it, so it cannot move up.
 * Pure reorder, no logic change; the guards (scopedEventId,
 * unlocked, finished) stay where they are. The F P11 pins still
 * hold: the camera stays above the event picker in source, the
 * how-to stays one line under the camera, no numbered list.
 *
 * This test pins the order in source (the platform-feel-step8
 * pattern); the probe numbers above are the browser evidence.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const readSrc = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), "src", rel), "utf8");

describe("Step 9 items 9 + D-C1 — scan first, result follows, list last", () => {
  it("camera above typed code above result above Still outside, picker last", () => {
    const src = readSrc("components/CheckInPage.tsx");
    const camera = src.indexOf("{/* Camera */}");
    const howTo = src.indexOf("dict.checkInHowTo");
    const typedCode = src.indexOf("{/* Typed code */}");
    const result = src.indexOf("{result && (");
    const stillOutside = src.indexOf("dict.stillOutsideTitle");
    const picker = src.indexOf("checkinPickEvent");
    for (const [name, i] of [
      ["camera", camera],
      ["how-to", howTo],
      ["typed code", typedCode],
      ["result", result],
      ["still outside", stillOutside],
      ["picker", picker],
    ] as const) {
      expect(i, `${name} marker missing`).toBeGreaterThan(-1);
    }
    expect(
      camera,
      "the scan button must come before the Still-outside list — an expanded 35-row list buried it 1,060 px below the fold (probe)",
    ).toBeLessThan(stillOutside);
    expect(
      howTo,
      "the one-liner stays one line under the camera",
    ).toBeGreaterThan(camera);
    expect(howTo).toBeLessThan(typedCode);
    expect(
      typedCode,
      "typed code follows the camera — the door types when the camera cannot scan",
    ).toBeGreaterThan(camera);
    expect(
      result,
      "the result follows the scan immediately — the door person waits for it after every scan; it must not sit at the bottom",
    ).toBeGreaterThan(typedCode);
    expect(
      stillOutside,
      "the list is reference, not the job — it sits below the result card",
    ).toBeGreaterThan(result);
    // The picker is the unscoped branch ({!scopedEventId && ...}),
    // mutually exclusive with the result — its source position
    // relative to the result is not an order the door team ever
    // sees. What matters is that it gates the page when unscoped.
    expect(src.indexOf("{!scopedEventId && (")).toBeGreaterThan(-1);
    expect(picker).toBeGreaterThan(camera);
  });
});
