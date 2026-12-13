/**
 * Stage 1 AI — per-project daily budget guard (brief §4c, D-AI2).
 *
 * The guard trips at 90% of AI_DAILY_BUDGET_RPD (450 at the default
 * 500). Stage 1 never sheds host drafting — the guard only marks
 * the response degraded — but the counter must see the WHOLE pool:
 * every Gemini call, draft or vision, increments it once. The
 * vision-route test below pins the vision half; the write route
 * counts in src/app/api/ai/write/route.ts (covered by the draft
 * lifecycle tests in write.test.ts via ai_requests, and here
 * directly through countBudgetCall).
 *
 * Pure counter logic, no model, no guest data. Scratch SQLite only.
 */
import { describe, expect, it, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "../setup";
import { getDb, row } from "@/lib/db";
import {
  aiBudgetGuardThreshold,
  budgetCounterKey,
  budgetGuardTripped,
  countBudgetCall,
} from "@/features/ai";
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

describe("budget guard (brief §4c)", () => {
  it("trips at 90% of AI_DAILY_BUDGET_RPD and counts one call per increment", async () => {
    const prev = process.env.AI_DAILY_BUDGET_RPD;
    process.env.AI_DAILY_BUDGET_RPD = "10";
    try {
      expect(aiBudgetGuardThreshold()).toBe(9);
      const db = await getDb();
      await db
        .prepare(`DELETE FROM rate_limit_counters WHERE key = ?`)
        .run(budgetCounterKey());
      expect(await budgetGuardTripped()).toBe(false);
      for (let i = 0; i < 8; i++) await countBudgetCall();
      expect(await budgetCount()).toBe(8);
      expect(await budgetGuardTripped()).toBe(false);
      await countBudgetCall();
      expect(await budgetCount()).toBe(9);
      expect(await budgetGuardTripped()).toBe(true);
    } finally {
      if (prev === undefined) delete process.env.AI_DAILY_BUDGET_RPD;
      else process.env.AI_DAILY_BUDGET_RPD = prev;
    }
  });

  it("defaults to a 500/day budget (450 trip point) when the env var is absent", async () => {
    const prev = process.env.AI_DAILY_BUDGET_RPD;
    delete process.env.AI_DAILY_BUDGET_RPD;
    try {
      expect(aiBudgetGuardThreshold()).toBe(450);
    } finally {
      if (prev !== undefined) process.env.AI_DAILY_BUDGET_RPD = prev;
    }
  });
});

describe("vision calls count toward the shared budget", () => {
  // Same known-good layout the vision unit tests use
  // (tests/vision.test.ts fakeLayout): it passes parseVisionLayout
  // and the checkLayout gate, so the route answers 200.
  const fakeLayout = {
    tables: [
      { kind: "round", seats: 10, position: "front-left", confidence: "clear" },
      { kind: "round", seats: 10, position: "front-right", confidence: "clear" },
      { kind: "round", seats: 8, position: "middle-left", confidence: "partial", note: "partly behind a pillar" },
      { kind: "long", seats: 12, position: "back-left", confidence: "guessed" },
    ],
    features: ["stage", "dance-floor"],
    couldNotShow: ["seat counts on the far tables"],
    peopleVisible: false,
    provider: "fake",
    model: "fake-1",
  };

  it("a successful vision suggestion increments the aiBudgetDaily counter by exactly one", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "test-key-for-ai-stage1";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(fakeLayout) }] } }],
          }),
          { status: 200 },
        ),
      ),
    );
    try {
      const before = await budgetCount();
      // W2-05: vision is host-gated — call as a signed-in host.
      const { account } = await createAccount(
        "budget-vision@example.com",
        "correct-horse-battery-staple",
      );
      const session = await createSession(account.id);
      const res = await postVision(
        new NextRequest(new URL("http://localhost/api/venues/vision"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-vercel-forwarded-for": "203.0.113.201",
            "x-forwarded-for": "203.0.113.201",
            Cookie: `si_session=${session.token}; si_csrf=${session.csrfToken}`,
            "x-csrf-token": session.csrfToken,
          },
          body: JSON.stringify({ photo: "data:image/jpeg;base64,/9j/4AAQ" }),
        }),
      );
      expect(res.status).toBe(200);
      expect(await budgetCount()).toBe(before + 1);
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  });
});
