/**
 * Wave 5 Worker D — P2-13 IP trust.
 *
 * REGRESSION: clientIdentity took the FIRST hop of X-Forwarded-For
 * as the client IP. X-Forwarded-For is client-supplied text: anyone
 * could send `X-Forwarded-For: <fresh-ip>` per request and get a
 * fresh rate-limit bucket each time (or impersonate another IP's
 * bucket). Vercel's own docs (Request headers, fetched 2026-12-03)
 * say the edge OVERWRITES X-Forwarded-For and "do[es] not forward
 * external IPs ... to prevent IP spoofing", and that
 * `x-vercel-forwarded-for` is identical to it but survives a proxy
 * on top of Vercel, while `x-real-ip` is identical too.
 *
 * The contract pinned here — trust ONLY the proxy-written value:
 * 1. `x-vercel-forwarded-for` (Vercel-set, single IP) first;
 * 2. then `x-real-ip` (Vercel-set, single IP);
 * 3. then `x-forwarded-for` ONLY when actually running on Vercel
 *    (`VERCEL` env set), where the edge overwrote it;
 * 4. off Vercel, a bare X-Forwarded-For is untrusted input and the
 *    identity is "unknown" (one shared bucket — fail-safe: stricter,
 *    never looser).
 * A header value must be a single IP literal; a comma-separated
 * chain is never trusted as-is.
 *
 * The window is NOT replaced: the fixed-window atomic counter
 * (v2.8) stays. Its known boundary burst (up to 2x across two
 * adjacent windows) is the accepted trade for exactness at the
 * boundary, and the spoofing hole was in the IDENTITY, not the
 * window — a sliding window or token bucket keyed by a spoofed IP
 * would evade just the same. No gold-plating.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { enforceRateLimit as apiCheckRateLimit } from "@/lib/api";
import { clientIdentity, isRateLimited } from "@/lib/rate-limit";

await useTempDb();

const REAL_IP = "203.0.113.7";
const SPOOFED_IP = "198.51.100.99";

function reqWith(headers: Record<string, string>): NextRequest {
  return new NextRequest(new URL("http://localhost/api/test"), {
    method: "POST",
    headers,
  });
}

describe("P2-13 — clientIdentity trusts only the proxy-written value", () => {
  it("a Vercel header beats a forged X-Forwarded-For", async () => {
    const id = clientIdentity(
      reqWith({
        "x-vercel-forwarded-for": REAL_IP,
        "x-forwarded-for": `${SPOOFED_IP}, ${REAL_IP}`,
      }),
    );
    expect(id.startsWith(`${REAL_IP}:`)).toBe(true);
    expect(id).not.toContain(SPOOFED_IP);
  });

  it("x-real-ip beats a forged X-Forwarded-For when no Vercel header is present", async () => {
    const id = clientIdentity(
      reqWith({ "x-real-ip": REAL_IP, "x-forwarded-for": SPOOFED_IP }),
    );
    expect(id.startsWith(`${REAL_IP}:`)).toBe(true);
    expect(id).not.toContain(SPOOFED_IP);
  });

  it("a bare forged X-Forwarded-For is NOT trusted off Vercel (identity is unknown)", async () => {
    // No Vercel env in this worker, no Vercel-set header: the XFF
    // value is purely client-supplied and must not become the key.
    expect(process.env.VERCEL).toBeUndefined();
    const id = clientIdentity(reqWith({ "x-forwarded-for": SPOOFED_IP }));
    expect(id).not.toContain(SPOOFED_IP);
    expect(id.startsWith("unknown:")).toBe(true);
  });

  it("a multi-hop X-Forwarded-For chain is never trusted as-is off Vercel", async () => {
    const id = clientIdentity(
      reqWith({ "x-forwarded-for": `${SPOOFED_IP}, 10.0.0.1, 10.0.0.2` }),
    );
    expect(id).not.toContain(SPOOFED_IP);
    expect(id.startsWith("unknown:")).toBe(true);
  });

  it("on Vercel (VERCEL env set) the edge-overwritten X-Forwarded-For is trusted", async () => {
    const prev = process.env.VERCEL;
    process.env.VERCEL = "1";
    try {
      const id = clientIdentity(reqWith({ "x-forwarded-for": REAL_IP }));
      expect(id.startsWith(`${REAL_IP}:`)).toBe(true);
    } finally {
      if (prev === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prev;
    }
  });

  it("the extra slot still appends (per-account keying is unaffected)", async () => {
    const id = clientIdentity(
      reqWith({ "x-vercel-forwarded-for": REAL_IP }),
      "account:abc",
    );
    expect(id).toBe(`${REAL_IP}:account:abc`);
  });
});

describe("P2-13 — a forged XFF cannot evade the rate limit (end to end)", () => {
  it("rotating the forged XFF per request still hits the limit for the real client", async () => {
    // authEvent: 5/min. The attacker rotates X-Forwarded-For on
    // every attempt; the real client IP (Vercel header) never
    // changes, so the 6th attempt must still be 429.
    const stamp = Date.now();
    for (let i = 0; i < 5; i++) {
      const res = await apiCheckRateLimit(
        reqWith({
          "x-vercel-forwarded-for": REAL_IP,
          "x-forwarded-for": `198.51.100.${10 + i}`,
        }),
        "authEvent",
        `spoof-${stamp}`,
      );
      expect(res, `attempt ${i + 1} must not be rate-limited`).toBeNull();
    }
    const sixth = await apiCheckRateLimit(
      reqWith({
        "x-vercel-forwarded-for": REAL_IP,
        "x-forwarded-for": "198.51.100.200",
      }),
      "authEvent",
      `spoof-${stamp}`,
    );
    expect(sixth).not.toBeNull();
    expect(sixth!.status).toBe(429);
  });

  it("a different real client is unaffected by the first client's limit", async () => {
    const stamp = Date.now();
    const scope = `spoof-other-${stamp}`;
    for (let i = 0; i < 5; i++) {
      expect(
        await apiCheckRateLimit(
          reqWith({ "x-vercel-forwarded-for": REAL_IP, "x-forwarded-for": SPOOFED_IP }),
          "authEvent",
          scope,
        ),
      ).toBeNull();
    }
    expect(
      await apiCheckRateLimit(
        reqWith({ "x-vercel-forwarded-for": REAL_IP, "x-forwarded-for": SPOOFED_IP }),
        "authEvent",
        scope,
      ),
    ).not.toBeNull();
    // Same forged XFF, different real IP: a fresh bucket.
    const other = await apiCheckRateLimit(
      reqWith({ "x-vercel-forwarded-for": "203.0.113.8", "x-forwarded-for": SPOOFED_IP }),
      "authEvent",
      scope,
    );
    expect(other).toBeNull();
  });

  it("the same spoof at the limiter level: isRateLimited on the forged identity does not share the real bucket", async () => {
    const stamp = Date.now();
    const realKey = `authEvent:spoof-lvl-${stamp}:${clientIdentity(reqWith({ "x-vercel-forwarded-for": REAL_IP, "x-forwarded-for": SPOOFED_IP }))}`;
    for (let i = 0; i < 5; i++) {
      expect((await isRateLimited(realKey, "authEvent")).limited).toBe(false);
    }
    expect((await isRateLimited(realKey, "authEvent")).limited).toBe(true);
  });
});
