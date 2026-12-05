/**
 * Demo-reset cron auth — constant-time Bearer compare (S-12 / P2-6).
 *
 * The route used to compare CRON_SECRET with `===`; it now uses
 * crypto.timingSafeEqual on equal-length buffers, keeping the
 * empty-secret guard (an unset CRON_SECRET never matches). Behavioural
 * proof only — a unit test asserting "constant-time" would be
 * overkill (the security report says so); what matters is that the
 * accept/reject boundary is identical: 401 without auth, 401 with a
 * wrong or wrong-length Bearer, 200 with the correct Bearer, and 401
 * whenever CRON_SECRET is unset.
 */
import { describe, expect, it, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { GET, POST } from "@/app/api/demo/reset/route";

await useTempDb();

const CRON = "test-cron-secret-for-s12-only";

function req(
  method: string,
  auth?: string,
): NextRequest {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": "203.0.113.77",
  };
  if (auth !== undefined) headers.authorization = auth;
  return new NextRequest("http://localhost/api/demo/reset", {
    method,
    headers,
  });
}

afterEach(() => {
  delete process.env.CRON_SECRET;
});

describe("demo reset cron auth (S-12)", () => {
  it("GET without auth is 401", async () => {
    process.env.CRON_SECRET = CRON;
    const res = await GET(req("GET"));
    expect(res.status).toBe(401);
  });

  it("GET with a wrong Bearer is 401", async () => {
    process.env.CRON_SECRET = CRON;
    const res = await GET(req("GET", "Bearer not-the-cron-secret"));
    expect(res.status).toBe(401);
  });

  it("GET with a wrong-length Bearer is 401, not a throw", async () => {
    // timingSafeEqual throws on unequal lengths — the length guard
    // must turn that into a plain mismatch (500 would leak that the
    // compare changed shape).
    process.env.CRON_SECRET = CRON;
    const res = await GET(req("GET", `Bearer ${CRON}x`));
    expect(res.status).toBe(401);
    const short = await GET(req("GET", "Bearer short"));
    expect(short.status).toBe(401);
  });

  it("GET with the correct Bearer resets and answers 200", async () => {
    process.env.CRON_SECRET = CRON;
    const res = await GET(req("GET", `Bearer ${CRON}`));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.reset).toBe(true);
  });

  it("POST with the correct Bearer also answers 200 (dashboard button path shares the handler)", async () => {
    process.env.CRON_SECRET = CRON;
    const res = await POST(req("POST", `Bearer ${CRON}`));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });

  it("an unset CRON_SECRET never matches — Bearer anything is 401", async () => {
    delete process.env.CRON_SECRET;
    const res = await GET(req("GET", "Bearer anything-at-all"));
    expect(res.status).toBe(401);
    const bare = await GET(req("GET", "Bearer "));
    expect(bare.status).toBe(401);
  });
});
