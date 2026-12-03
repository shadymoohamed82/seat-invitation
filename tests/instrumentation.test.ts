/**
 * The instrumentation hook (src/instrumentation.ts) seeds the demo event
 * on server start. A seed failure — database unreachable, worker slow
 * to start — must never take the site down: register() catches it and
 * the server still starts.
 *
 * Regression test for the first live deploy (2026-12-02): a 5s bridge
 * ping timeout threw inside register() and made EVERY request 500.
 * This file runs WITHOUT the pg-mem test adapter (postgres.test.ts
 * installs one), so getDb() takes the real DATABASE_URL path.
 */
import { afterEach, describe, expect, it } from "vitest";
import { __setDbForTests, closeDb } from "@/lib/db";
import { register } from "@/instrumentation";

const OLD_URL = process.env.DATABASE_URL;

afterEach(async () => {
  if (OLD_URL === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = OLD_URL;
  await __setDbForTests(null);
  await closeDb();
});

describe("instrumentation register()", () => {
  it("resolves (does not throw) when the database is unreachable", async () => {
    await __setDbForTests(null);
    // Port 1 refuses instantly; nothing listens there.
    process.env.DATABASE_URL = "postgresql://127.0.0.1:1/nowhere";
    await expect(register()).resolves.toBeUndefined();
  });

  it("does nothing without DATABASE_URL", async () => {
    await __setDbForTests(null);
    delete process.env.DATABASE_URL;
    await expect(register()).resolves.toBeUndefined();
  });
});
