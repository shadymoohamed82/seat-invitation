/**
 * GET /api/health — liveness + DB reachability, public and safe.
 *
 * Pins: 200/ok when the database answers, 503/degraded (no error
 * text) when the probe fails or times out, commit echoed only for a
 * well-formed SHA, no secret-shaped value ever in the payload,
 * no-store headers, and the memory-first read rate limit answering
 * 429 + Retry-After (it must work while the database is down, so it
 * never touches the shared store).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/health/route";
import { checkHealth, deployedCommit } from "@/lib/health";

function req(ip: string): NextRequest {
  return new NextRequest("http://localhost/api/health", {
    headers: { "x-vercel-forwarded-for": ip },
  });
}

describe("checkHealth", () => {
  it("answers ok when the probe resolves", async () => {
    const result = await checkHealth(async () => {}, {});
    expect(result).toEqual({
      statusCode: 200,
      body: { status: "ok", db: true },
    });
  });

  it("answers degraded 503 when the probe rejects, leaking no reason", async () => {
    const result = await checkHealth(async () => {
      throw new Error("connect ECONNREFUSED db.internal:5432 password=hunter2");
    }, {});
    expect(result.statusCode).toBe(503);
    expect(result.body).toEqual({ status: "degraded", db: false });
    expect(JSON.stringify(result.body)).not.toContain("hunter2");
    expect(JSON.stringify(result.body)).not.toContain("db.internal");
  });

  it("answers degraded when the probe hangs past the timeout", async () => {
    const result = await checkHealth(
      () => new Promise<void>(() => {}),
      {},
      20,
    );
    expect(result).toEqual({
      statusCode: 503,
      body: { status: "degraded", db: false },
    });
  });

  it("echoes only a well-formed commit SHA, shortened", async () => {
    const sha = "c3c0301abcdef0123456789abcdef0123456789";
    expect(deployedCommit({ VERCEL_GIT_COMMIT_SHA: sha })).toBe(
      "c3c0301abcde",
    );
    expect(deployedCommit({})).toBeUndefined();
    expect(
      deployedCommit({ VERCEL_GIT_COMMIT_SHA: "not-a-sha; DROP" }),
    ).toBeUndefined();
    expect(
      deployedCommit({ VERCEL_GIT_COMMIT_SHA: "abc" }),
    ).toBeUndefined();
    const result = await checkHealth(async () => {}, {
      VERCEL_GIT_COMMIT_SHA: sha,
    });
    expect(result.body.commit).toBe("c3c0301abcde");
  });
});

describe("GET /api/health", () => {
  it("answers 200 ok with no-store headers against the test database", async () => {
    const res = await GET(req("203.0.113.10"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.db).toBe(true);
    // Nothing beyond the three documented keys, ever.
    expect(Object.keys(body).sort()).toEqual(
      body.commit ? ["commit", "db", "status"] : ["db", "status"],
    );
  });

  it("never carries secret-shaped values from the environment", async () => {
    const saved = { ...process.env };
    process.env.CRON_SECRET = "test-cron-secret-value";
    process.env.GEMINI_API_KEY = "test-gemini-key-value";
    try {
      const res = await GET(req("203.0.113.11"));
      const text = await res.text();
      expect(text).not.toContain("test-cron-secret-value");
      expect(text).not.toContain("test-gemini-key-value");
    } finally {
      process.env = saved;
    }
  });

  it("rate-limits on the read preset: 429 + Retry-After past 120/min", async () => {
    const ip = "203.0.113.12";
    let last: Response | undefined;
    for (let i = 0; i < 121; i++) {
      last = await GET(req(ip));
    }
    expect(last?.status).toBe(429);
    expect(Number(last?.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(last?.headers.get("cache-control")).toBe("no-store");
    const body = await last?.json();
    expect(body.code).toBe("RATE_LIMITED");
  });
});
