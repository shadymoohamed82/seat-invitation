/**
 * Step 9 polish (item 9 + D-C1) — door order: scan first, result
 * follows, list last. W3-01: DoorView is the ONE door runtime
 * (/checkin redirects to /door), so the pin lives on DoorView's
 * block assembly: scan -> typed code -> notice/result -> search ->
 * list, and the bare-door picker is a separate export that never
 * renders on a scoped door. Original probe evidence (35 invited,
 * expanded list buried the scan 1,060px below the fold) is why the
 * scan must stay above the list.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const readSrc = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), "src", rel), "utf8");

describe("Step 9 items 9 + D-C1 — scan first, result follows, list last", () => {
  it("scan block above typed code above result above search above list; picker separate", () => {
    const src =
      readSrc("components/door/door-scan-sections.tsx") +
      readSrc("components/door/door-guest-sections.tsx") +
      readSrc("features/door/door-picker.tsx") +
      readSrc("components/door/door-shell.tsx");
    const scan = src.indexOf("const scanBlock");
    const typedCode = src.indexOf("const typeCodeBlock");
    const result = src.indexOf("const resultBlock");
    const search = src.indexOf("const searchBlock");
    const list = src.indexOf("const listBlock");
    const picker = src.indexOf("export function DoorEventPicker");
    for (const [name, i] of [
      ["scan", scan],
      ["typed code", typedCode],
      ["result", result],
      ["search", search],
      ["list", list],
      ["picker", picker],
    ] as const) {
      expect(i, `${name} marker missing`).toBeGreaterThan(-1);
    }
    expect(scan).toBeLessThan(typedCode);
    expect(typedCode).toBeLessThan(result);
    expect(result).toBeLessThan(search);
    expect(search).toBeLessThan(list);
    expect(picker).toBeGreaterThan(list);
    // Slice B deleted the how-to line (scanner/search is the
    // instruction); the mode-aware what-sentence stays, and no
    // numbered list ever returns.
    expect(src).not.toContain("dict.checkInHowTo");
    expect(src).toContain("dict.doorCheckInWhat");
    expect(src).toContain("dict.doorCheckInWhatNameList");
    expect(src).not.toContain("<ol");
  });
});
