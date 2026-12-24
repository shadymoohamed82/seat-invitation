/**
 * AI-cap sibling (Lane D audit, 2026-12-24): hall-photo vision
 * counted toward the shared daily AI budget but never CHECKED the
 * 90% guard, so the most expensive call class (image input, 8,192
 * output tokens) could burn past the whole pool that the guard
 * exists to protect for never-shed host drafting. Every other
 * non-draft AI route sheds on the guard (organize-guests, guest
 * Q&A); vision now sheds the same way, before any provider call,
 * and the free describe-in-words path stands.
 */
import { describe, expect, it, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { getDb, row } from "@/lib/db";
import { budgetCounterKey, countBudgetCall } from "@/features/ai";
import { POST as postVision } from "@/app/api/venues/vision/route";
import { createAccount, createSession } from "@/lib/host-accounts";

await useTempDb();

afterEach(() => {
  vi.unstubAllGlobals();
});

async function budgetCount(): Promise<number> {
  const db = await getDb();
  return (
    row<{ count: number }>(
      await db
        .prepare(`SELECT count FROM rate_limit_counters WHERE key = ?`)
        .get(budgetCounterKey()),
    )?.count ?? 0
  );
}

describe("vision sheds on the shared AI budget guard", () => {
  it("guard tripped → 429 R-QUOTA, provider never called, counter unmoved", async () => {
    const prevBudget = process.env.AI_DAILY_BUDGET_RPD;
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.AI_DAILY_BUDGET_RPD = "10"; // guard trips at 9
    process.env.GEMINI_API_KEY = "test-key-not-real";
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    try {
      const db = await getDb();
      await db
        .prepare(`DELETE FROM rate_limit_counters WHERE key = ?`)
        .run(budgetCounterKey());
      for (let i = 0; i < 9; i++) await countBudgetCall();
      expect(await budgetCount()).toBe(9);

      const { account } = await createAccount(
        "vision-guard@example.com",
        "correct-horse-battery-staple",
      );
      const session = await createSession(account.id);
      const res = await postVision(
        new NextRequest(new URL("http://localhost/api/venues/vision"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-vercel-forwarded-for": "203.0.113.202",
            "x-forwarded-for": "203.0.113.202",
            Cookie: `si_session=${session.token}; si_csrf=${session.csrfToken}`,
            "x-csrf-token": session.csrfToken,
          },
          body: JSON.stringify({ photo: "data:image/jpeg;base64,/9j/4AAQ" }),
        }),
      );
      expect(res.status).toBe(429);
      const body = (await res.json()) as { code?: string };
      expect(body.code).toBe("R-QUOTA");
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(await budgetCount()).toBe(9);
    } finally {
      if (prevBudget === undefined) delete process.env.AI_DAILY_BUDGET_RPD;
      else process.env.AI_DAILY_BUDGET_RPD = prevBudget;
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  });
});
