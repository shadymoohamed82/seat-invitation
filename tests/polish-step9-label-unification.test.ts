/**
 * Step 9 polish (D-C2) — one label for one action.
 *
 * VERIFIED in this tree: /checkin says "Scan with camera"
 * (en.ts:168, used CheckInPage:634) while /door says "Scan QR"
 * (en.ts:284, used DoorView:1078). AR splits the same way
 * (ar.ts:147 "امسح بالكاميرا" vs ar.ts:260 "امسح الرمز"). Same
 * action, two labels — "Scan with camera" wins: it tells a
 * first-time door temp what the button does; "QR" is jargon.
 *
 * FIX: DoorView uses dict.scanCamera; doorScanQr is deleted from
 * BOTH dicts (the Dict type is keyed on en.ts, so deleting from
 * en alone would break ar.ts — and the language-purity
 * key-parity test would break if either side kept it).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { dicts } from "@/lib/i18n";

const readSrc = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), "src", rel), "utf8");

describe("D-C2 — one label for one action", () => {
  it("doorScanQr is gone from both dicts", () => {
    expect(readSrc("lib/i18n/en.ts")).not.toContain("doorScanQr");
    expect(readSrc("lib/i18n/ar.ts")).not.toContain("doorScanQr");
    expect("doorScanQr" in dicts.en).toBe(false);
    expect("doorScanQr" in dicts.ar).toBe(false);
  });

  it("the scan label is 'Scan with camera' in both languages", () => {
    expect(dicts.en.scanCamera).toBe("Scan with camera");
    expect(dicts.ar.scanCamera).toBe("امسح بالكاميرا");
  });

  it("DoorView opens the camera with dict.scanCamera, not a second label", () => {
    const src = readSrc("components/door/door-scan-sections.tsx");
    expect(src).toContain("dict.scanCamera");
    expect(src).not.toContain("dict.doorScanQr");
  });
});
