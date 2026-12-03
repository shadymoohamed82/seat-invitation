import { describe, expect, it } from "vitest";
import { newEntryCode, newToken } from "@/lib/tokens";
import { sanitizeText } from "@/lib/sanitize";
import { isRateLimited } from "@/lib/rate-limit";

describe("security primitives", () => {
  it("invitation tokens are long, random and unique", async () => {
    const tokens = new Set(Array.from({ length: 1000 }, () => newToken()));
    expect(tokens.size).toBe(1000);
    expect(newToken().length).toBeGreaterThanOrEqual(32);
  });

  it("entry codes use an unambiguous alphabet (no 0/O, 1/I)", async () => {
    const codes = Array.from({ length: 200 }, () => newEntryCode("Meridian Labs"));
    for (const code of codes) {
      expect(code).toMatch(/^ML-[A-Z0-9]{4}-[A-Z0-9]{2}$/);
      expect(code).not.toMatch(/[01IO]/);
    }
    expect(new Set(codes).size).toBe(200);
  });

  it("sanitizeText strips markup, scripts and control characters", async () => {
    expect(sanitizeText('<script>alert("x")</script> Omar', 80)).toBe("Omar");
    expect(sanitizeText('<img src=x onerror=alert(1)>Sara', 80)).toBe("Sara");
    expect(sanitizeText("  Omar   Hassan  ", 80)).toBe("Omar Hassan");
    expect(sanitizeText("A".repeat(200), 80).length).toBe(80);
    expect(sanitizeText("Omar\u0000Hassan", 80)).toBe("OmarHassan");
  });

  it("rate limit blocks after the window is exhausted and reports retry-after", async () => {
    const key = `test:${Date.now()}-${Math.random()}`;
    let limited = false;
    let retryAfter = 0;
    for (let i = 0; i < 30; i++) {
      const r = await isRateLimited(key, "booking");
      if (r.limited) {
        limited = true;
        retryAfter = r.retryAfterSeconds;
        break;
      }
    }
    expect(limited).toBe(true);
    expect(retryAfter).toBeGreaterThan(0);
  });
});
