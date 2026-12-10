/**
 * R13a: signed-in devices show "Chrome on Linux", not the raw
 * user-agent string. Table-driven: one real-world UA per browser/OS
 * pair the panel will actually see, plus the fallbacks.
 */
import { describe, expect, it } from "vitest";
import { formatDeviceLabel } from "@/lib/device-label";

describe("formatDeviceLabel (R13a)", () => {
  it.each([
    // The exact UA from the Step 8 dashboard screenshot (headless Chrome on Linux).
    [
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
      "Chrome on Linux",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Chrome on Windows",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
      "Safari on macOS",
    ],
    [
      "Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0",
      "Firefox on Linux",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      "Edge on Windows",
    ],
    [
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      "Chrome on Android",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
      "Safari on iOS",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1",
      "Chrome on iOS",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/116.0.0.0",
      "Opera on Windows",
    ],
  ])("parses %s as %s", (ua, expected) => {
    expect(formatDeviceLabel(ua)).toBe(expected);
  });

  it("leaves a custom label such as 'door' untouched", () => {
    expect(formatDeviceLabel("door")).toBe("door");
  });

  it("falls back to the raw string, truncated, when nothing matches", () => {
    const weird = "SomeBot/9.9 (unknown device; testing)";
    expect(formatDeviceLabel(weird)).toBe(weird);
    const long = `WeirdAgent/${"x".repeat(200)}`;
    const out = formatDeviceLabel(long);
    expect(out.length).toBeLessThanOrEqual(81);
    expect(out.endsWith("…")).toBe(true);
  });

  it("returns '' for null / undefined / blank, so the caller falls back to the session id", () => {
    expect(formatDeviceLabel(null)).toBe("");
    expect(formatDeviceLabel(undefined)).toBe("");
    expect(formatDeviceLabel("   ")).toBe("");
  });
});
