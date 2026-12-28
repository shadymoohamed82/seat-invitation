/**
 * Recovery5 Lane C — model-facing privacy/cost/failure.
 * Hard gate: no guest data/names/phones/entry codes in model
 * prompts ever; organizer-pasted guest lines are an open owner
 * decision, so organize-guests must not send them (no-send).
 * Fake fetch/providers only — never a live model.
 */
import { describe, expect, it, beforeAll, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import { POST as postOrganize } from "@/app/api/ai/organize-guests/route";
import {
  GeminiTextProvider,
  budgetGuardTripped,
  buildSafeCreatePrompt,
  phraseOrganizerAnswer,
} from "@/features/ai";
import { sanitizeModelProposal } from "@/lib/agent-brain";
import type { TextProvider } from "@/lib/ai-types";

await useTempDb();

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GEMINI_API_KEY;
});

let actor: { accountId: string; token: string; csrf: string };
let eventId: string;

beforeAll(async () => {
  const { account } = await createAccount(
    "lane-c@example.com",
    "correct-horse-battery-staple",
  );
  const s = await createSession(account.id);
  actor = { accountId: account.id, token: s.token, csrf: s.csrfToken };
  const ev = await makeEvent("Lane C Night");
  eventId = ev.id;
  await claimEvent(eventId, actor.accountId);
});

describe("organize-guests never sends guest lines to a model", () => {
  it("refuses no-send with zero fetch calls, even with a key set", async () => {
    process.env.GEMINI_API_KEY = "test-key-not-real";
    const fetchSpy = vi.fn(async () => {
      throw new Error("model must not be called");
    });
    vi.stubGlobal("fetch", fetchSpy);
    const res = await postOrganize(
      new NextRequest(new URL("http://x/api/ai/organize-guests"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-vercel-forwarded-for": "203.0.113.77",
          "x-forwarded-for": "203.0.113.77",
          Cookie: `si_session=${actor.token}; si_csrf=${actor.csrf}`,
          "x-csrf-token": actor.csrf,
        },
        body: JSON.stringify({
          eventId,
          lines: [{ index: 0, text: "Mona Ali +2 Family Chicken" }],
        }),
      }),
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.suggestions).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("Mona Ali");
  });
});

describe("provider failure honesty", () => {
  it("does not echo provider error detail (may embed prompt data)", async () => {
    process.env.GEMINI_API_KEY = "test-key-not-real";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 400,
        text: async () => "bad prompt: Mona Ali 01012345678 ML-7K2Q-48",
        json: async () => ({}),
      })),
    );
    const err = await new GeminiTextProvider()
      .generateText("hello")
      .catch((e: Error) => e) as Error;
    expect(err.message).not.toContain("Mona Ali");
    expect(err.message).not.toContain("01012345678");
    expect(err.message).not.toContain("ML-7K2Q-48");
  });
});

describe("budget guard fails closed for sheddable classes", () => {
  it("trips when the counter cannot be read", async () => {
    const db = await getDb();
    await db.prepare(`ALTER TABLE rate_limit_counters RENAME TO rlc_hidden`).run();
    try {
      expect(await budgetGuardTripped()).toBe(true);
    } finally {
      await db.prepare(`ALTER TABLE rlc_hidden RENAME TO rate_limit_counters`).run();
    }
  });
});

describe("query phrasing budget counting", () => {
  it("does not count a budget call when phrasing never reaches the model", async () => {
    let providerCalls = 0;
    let counted = 0;
    const provider: TextProvider = {
      name: "fake",
      model: "fake",
      generateText: async () => {
        providerCalls += 1;
        return { text: "Confirmed: 4 guests.", latencyMs: 1 };
      },
    };
    const out = await phraseOrganizerAnswer(
      {
        text: "Call 01012345678: 4 confirmed.",
        body: "Call 01012345678: 4 confirmed.",
        sources: [],
        protectedTerms: [],
      },
      "en",
      provider,
      async () => {
        counted += 1;
      },
    );
    expect(out.phrased).toBe(false);
    expect(providerCalls).toBe(0);
    expect(counted).toBe(0);
  });

  it("counts exactly once when the model is actually called", async () => {
    let counted = 0;
    const provider: TextProvider = {
      name: "fake",
      model: "fake",
      generateText: async () => ({
        text: "Confirmed: 4 guests.",
        latencyMs: 1,
      }),
    };
    const out = await phraseOrganizerAnswer(
      {
        text: "Confirmed: 4 guests.",
        body: "Confirmed: 4 guests.",
        sources: [],
        protectedTerms: [],
      },
      "en",
      provider,
      async () => {
        counted += 1;
      },
    );
    expect(out.phrased).toBe(true);
    expect(counted).toBe(1);
  });
});

describe("create prompt minimisation funnel", () => {
  it("strips phone/entry-code shapes from prior slots and context names", () => {
    const prompt = buildSafeCreatePrompt(
      "A wedding in June, call 01012345678",
      { name: "Gala 01012345678", templateName: "T ML-7K2Q-48" },
      {
        venues: [{ id: "v1", name: "Hall 01012345678", capacity: 100 } as never],
        defaultVenueId: "v1",
        templateNames: ["Mine 01012345678"],
        organizerName: "Org ML-7K2Q-48",
        now: new Date("2026-12-28T12:00:00Z"),
      },
      "en",
    );
    expect(prompt).not.toContain("01012345678");
    expect(prompt).not.toContain("ML-7K2Q-48");
    expect(prompt).toContain("Gala");
  });
});

describe("model proposal sanitisation", () => {
  it("strips phone/entry-code shapes from a model-proposed rename", () => {
    const out = sanitizeModelProposal(
      { tool: "events.rename", name: "Gala 01012345678 ML-7K2Q-48" },
      "event-1",
    );
    expect(out.kind).toBe("proposal");
    if (out.kind === "proposal") {
      const name = String(out.proposal.input.name);
      expect(name).not.toContain("01012345678");
      expect(name).not.toContain("ML-7K2Q-48");
      expect(name).toContain("Gala");
    }
  });
});
