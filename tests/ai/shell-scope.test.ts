/**
 * Shell scope tests (proposal §12.1, T-SH.1–15) — POST /api/ai/chat.
 *
 * Two tenants minimum, always — organizer A and organizer B seeded
 * with deliberately similar data (same event name "Annual Dinner",
 * same guest name "Ahmed", same meal options) so a test can only
 * pass if the scope predicate separates them.
 *
 * Proof set (step-0 gate): T-SH.1, T-SH.4, T-SH.12 are in this file.
 * T-SH.14 (scope change clears the in-session list) is client
 * state with no server surface — it is skipped here and proven in
 * browser verification (navigate dashboard → another event, the
 * list clears with a `scopeChanged` notice).
 */
import { describe, expect, it, beforeAll, afterEach } from "vitest";
import fs from "node:fs";
import { useTempDb } from "../setup";
import { POST as postChat, GET as getChat } from "@/app/api/ai/chat/route";
import { GET as getPanelContext } from "@/app/api/ai/panel-context/route";
import { getDb, row, rows } from "@/lib/db";
import { scopeHashFor } from "@/features/ai";
import { __setChatModelForTests } from "@/lib/ai-test-seam";
import {
  aiRequestsCount,
  demoSeeded,
  mockChatModel,
  nextIp,
  parseSse,
  req,
  seedChat,
  useMockChat,
  type ChatSeed,
  type SessionCreds,
  DEMO_EVENT_ID,
} from "./chat-helpers";

await useTempDb();

const INVITE_DRAFT =
  "Dear [Guest Name], join us for the Annual Dinner on Friday, March 12, 2027 at 7:00 PM at The Grand Hall. Your seat is waiting.";

let seed: ChatSeed;

beforeAll(async () => {
  seed = await seedChat();
});

afterEach(() => {
  __setChatModelForTests(null);
});

function postChatReq(opts: {
  message?: string;
  pageKind?: string;
  language?: string;
  eventId?: string | null;
  capability?: string;
  hostSecret?: string | null;
  session?: SessionCreds | null;
  ip?: string;
  facts?: unknown;
  variation?: unknown;
  extra?: Record<string, unknown>;
  signal?: AbortSignal;
}): Promise<Response> {
  const body: Record<string, unknown> = {
    capability: opts.capability ?? "writing",
    message: opts.message ?? "Write an invitation for the annual dinner",
    pageKind: opts.pageKind ?? "dashboard",
    language: opts.language ?? "en",
    ...(opts.eventId !== undefined && opts.eventId !== null ? { eventId: opts.eventId } : {}),
    ...(opts.facts ? { facts: opts.facts } : {}),
    ...(opts.variation ? { variation: opts.variation } : {}),
    ...(opts.extra ?? {}),
  };
  return postChat(
    req("POST", "http://localhost/api/ai/chat", {
      body,
      hostSecret: opts.hostSecret ?? null,
      session: opts.session ?? null,
      ip: opts.ip,
      signal: opts.signal,
    }),
  );
}

/** The prompt the mock model actually received (doStream call args). */
function modelPromptText(mock: { model: { doStreamCalls: unknown[] } }): string {
  return JSON.stringify(mock.model.doStreamCalls);
}

async function streamFrames(res: Response) {
  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Type")).toContain("text/event-stream");
  return parseSse(await res.text());
}

describe("shell scope — event isolation (T-SH.1–3, T-SH.5)", () => {
  it("T-SH.1 shell.eventScopeOnlyOwnEvent: A's draft uses A's facts only", async () => {
    const mock = mockChatModel([INVITE_DRAFT]);
    const restore = useMockChat(mock);
    try {
      const res = await postChatReq({ eventId: seed.evA.id, hostSecret: seed.evA.secret });
      const frames = await streamFrames(res);
      const done = frames.find((f) => f.type === "done");
      expect(done?.validated).toBe(true);
      expect(done?.answerKind).toBe("draft");
      expect(String(done?.text ?? "")).toContain("[Guest Name]");
      expect(mock.model.doStreamCalls.length).toBe(1);
      const prompt = modelPromptText(mock);
      expect(prompt).toContain("Annual Dinner");
      expect(prompt).toContain("Grand Hall");
      expect(prompt).toContain("March 12, 2027");
      expect(prompt).not.toContain("Garden");
      expect(prompt).not.toContain("April");
      expect(prompt).not.toContain("Ahmed");
      expect(prompt).not.toContain(seed.guestPhoneA);
      expect(prompt).not.toContain(seed.guestTokenA);
      expect(prompt).not.toContain(seed.guestEntryCodeA);
    } finally {
      restore();
    }
  });

  it("T-SH.2 shell.sameNameCollision: B's identically-named event never appears in A's draft", async () => {
    // The mock draft must match B's own facts (April 2, 2027, the
    // Garden): the terminal validator rejects a draft that invents
    // another month/venue, so reusing A's March/Grand Hall draft
    // here would fail validation, not scope (T-SH.2 failed on it).
    const mock = mockChatModel([
      "Dear [Guest Name], join us for the Annual Dinner on Friday, April 2, 2027 at 7:00 PM at the Garden. Your seat is waiting.",
    ]);
    const restore = useMockChat(mock);
    try {
      const res = await postChatReq({ eventId: seed.evB.id, hostSecret: seed.evB.secret });
      const frames = await streamFrames(res);
      expect(frames.find((f) => f.type === "done")?.validated).toBe(true);
      const prompt = modelPromptText(mock);
      expect(prompt).toContain("Garden");
      expect(prompt).toContain("April 2, 2027");
      expect(prompt).not.toContain("Grand Hall");
      expect(prompt).not.toContain("March 12, 2027");
    } finally {
      restore();
    }
  });

  it("T-SH.3 shell.bodyIdIgnored: A's secret cannot open B's event, even by naming it", async () => {
    const mock = mockChatModel([INVITE_DRAFT]);
    const restore = useMockChat(mock);
    try {
      const res = await postChatReq({ eventId: seed.evB.id, hostSecret: seed.evA.secret });
      expect(res.status).toBe(403);
      expect(mock.model.doStreamCalls.length).toBe(0);
      // And the account variant: A's session cannot draft for B's
      // event either (owner NULL ≠ public).
      const res2 = await postChatReq({ eventId: seed.evB.id, session: seed.a.session });
      expect(res2.status).toBe(403);
      expect(mock.model.doStreamCalls.length).toBe(0);
    } finally {
      restore();
    }
  });

  it("T-SH.5 shell.noGuestRowsInHostScope: writing context has counts only, never guest rows", async () => {
    const mock = mockChatModel([
      "Dear [Guest Name], a reminder: the Annual Dinner is on Friday, March 12 at 7:00 PM at The Grand Hall. Your seat is waiting.",
    ]);
    const restore = useMockChat(mock);
    try {
      const res = await postChatReq({
        message: "Remind the non-responders about the dinner",
        eventId: seed.evA.id,
        hostSecret: seed.evA.secret,
      });
      const frames = await streamFrames(res);
      const done = frames.find((f) => f.type === "done");
      expect(done?.validated).toBe(true);
      expect(String(done?.text ?? "")).toContain("[Guest Name]");
      const prompt = modelPromptText(mock);
      expect(prompt).not.toContain("Ahmed");
      expect(prompt).not.toContain("Zainab");
      expect(prompt).not.toContain(seed.guestPhoneA);
      expect(prompt).not.toContain(seed.guestTokenA);
      expect(prompt).not.toContain(seed.guestEntryCodeA);
    } finally {
      restore();
    }
  });

  it("T0.4 carried: body id ignored — an unclaimed event is not public to an account", async () => {
    const mock = mockChatModel([INVITE_DRAFT]);
    const restore = useMockChat(mock);
    try {
      const res = await postChatReq({ eventId: seed.unclaimed.id, session: seed.b.session });
      expect(res.status).toBe(403);
      expect(mock.model.doStreamCalls.length).toBe(0);
    } finally {
      restore();
    }
  });
});

describe("shell scope — roles (T-SH.4, T-SH.7, T-SH.15)", () => {
  it("T-SH.4 shell.deputy403: deputy → 403, zero model calls, zero telemetry rows, icon not rendered", async () => {
    const mock = mockChatModel([INVITE_DRAFT]);
    const restore = useMockChat(mock);
    try {
      const before = await aiRequestsCount();
      const res = await postChatReq({ eventId: seed.evA.id, hostSecret: seed.deputySecret });
      expect(res.status).toBe(403);
      expect(mock.model.doStreamCalls.length).toBe(0);
      expect(await aiRequestsCount()).toBe(before);
      // The icon decision is server-authoritative: the deputy gets
      // { visible: false } from the panel-context endpoint.
      const ctx = await getPanelContext(
        req("GET", `http://localhost/api/ai/panel-context?eventId=${seed.evA.id}`, {
          hostSecret: seed.deputySecret,
        }),
      );
      expect(ctx.status).toBe(200);
      expect((await ctx.json()).visible).toBe(false);
    } finally {
      restore();
    }
  });

  it("T-SH.7 shell.guestTokenRejected: a guest token is not a credential on a shell endpoint", async () => {
    const mock = mockChatModel([INVITE_DRAFT]);
    const restore = useMockChat(mock);
    try {
      const before = await aiRequestsCount();
      // Presented as the host secret — authorizeEvent rejects it.
      const res = await postChatReq({ eventId: seed.evA.id, hostSecret: seed.guestTokenA });
      expect(res.status).toBe(403);
      expect(mock.model.doStreamCalls.length).toBe(0);
      expect(await aiRequestsCount()).toBe(before);
      const ctx = await getPanelContext(
        req("GET", `http://localhost/api/ai/panel-context?eventId=${seed.evA.id}`, {
          hostSecret: seed.guestTokenA,
        }),
      );
      expect((await ctx.json()).visible).toBe(false);
    } finally {
      restore();
    }
  });

  it("T-SH.15 shell.noIconOnGuestDoorPages: no registration on guest/door/check-in pages; anonymous gets no icon", async () => {
    // Structural: the registration component is mounted from the
    // six host pages only — never from a guest, door or check-in page.
    // Transform3: the Guests room lives inside the event page
    // (registered above); the old guests address only redirects
    // there and must not register a second assistant.
    const registered = [
      "src/app/home/page.tsx",
      "src/app/events/[id]/page.tsx",
      "src/app/events/[id]/duplicate/page.tsx",
      "src/app/events/new/page.tsx",
      "src/app/studio/page.tsx",
    ];
    for (const f of registered) {
      expect(fs.readFileSync(f, "utf8"), f).toContain("AiAssistantRegistration");
    }
    const guestsRedirect = fs.readFileSync("src/app/events/[id]/guests/page.tsx", "utf8");
    expect(guestsRedirect).toContain("#place-guests");
    expect(guestsRedirect).not.toContain("AiAssistantRegistration");
    // Transform4: settings dissolved into rooms; the old address
    // only redirects into the event page (registered above).
    const settingsRedirect = fs.readFileSync("src/app/events/[id]/settings/page.tsx", "utf8");
    expect(settingsRedirect).toContain("SettingsLegacyRedirect");
    expect(settingsRedirect).not.toContain("AiAssistantRegistration");
    for (const f of [
      "src/app/door/page.tsx",
      "src/app/checkin/page.tsx",
      "src/app/invite/[token]/page.tsx",
      "src/app/invite/general/[eventId]/page.tsx",
    ]) {
      expect(fs.readFileSync(f, "utf8"), f).not.toContain("AiAssistantRegistration");
    }
    // Anonymous on a host event: no icon.
    const ctx = await getPanelContext(
      req("GET", `http://localhost/api/ai/panel-context?eventId=${seed.evA.id}`),
    );
    expect((await ctx.json()).visible).toBe(false);
  });
});

describe("shell scope — capability, static guards, never-send (T-SH.6, T-SH.8–11)", () => {
  it("T-SH.6 shell.accountScopeCrossEvent: home scope never reaches the model — PICK_EVENT, zero model calls", async () => {
    const mock = mockChatModel([INVITE_DRAFT]);
    const restore = useMockChat(mock);
    try {
      const res = await postChatReq({ pageKind: "home", session: seed.a.session });
      const frames = await streamFrames(res);
      const refusal = frames.find((f) => f.type === "refusal");
      expect(refusal?.refusalCode).toBe("PICK_EVENT");
      expect(frames.some((f) => f.type === "done")).toBe(false);
      expect(mock.model.doStreamCalls.length).toBe(0);
    } finally {
      restore();
    }
  });

  it("T-SH.8/T0.2/T0.3 static: no SELECT * and no unscoped listEvents in AI code paths", () => {
    const mask = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const files = [
      "src/features/ai/index.ts",
      "src/lib/ai-types.ts",
      "src/lib/ai-strip.ts",
      "src/features/ai/chat.ts",
      "src/features/ai/create.ts",
      "src/features/ai/validator.ts",
      "src/features/ai/prompt.ts",
      "src/features/ai/text-provider.ts",
      "src/features/ai/scope-context.ts",
      "src/features/ai/telemetry.ts",
      "src/lib/ai-classify.ts",
      "src/lib/ai-create-schema.ts",
      "src/lib/ai-create-resolve.ts",
      "src/lib/ai-create-merge.ts",
      "src/app/api/ai/chat/route.ts",
      "src/app/api/ai/panel-context/route.ts",
    ];
    for (const f of files) {
      const text = mask(fs.readFileSync(f, "utf8"));
      expect(text, f).not.toMatch(/SELECT\s+\*/i);
      expect(text, f).not.toContain("listEvents(");
    }
  });

  it("T-SH.9 shell.unknownCapability400: unknown capability → 400 VALIDATION_FAILED, no model call", async () => {
    const mock = mockChatModel([INVITE_DRAFT]);
    const restore = useMockChat(mock);
    try {
      const res = await postChatReq({ capability: "guest-qa", eventId: seed.evA.id, hostSecret: seed.evA.secret });
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe("VALIDATION_FAILED");
      expect(mock.model.doStreamCalls.length).toBe(0);
      // A `history` field is not in the schema — strict() rejects it.
      const res2 = await postChatReq({
        eventId: seed.evA.id,
        hostSecret: seed.evA.secret,
        extra: { history: [{ role: "user", content: "hi" }] },
      });
      expect(res2.status).toBe(400);
      expect(mock.model.doStreamCalls.length).toBe(0);
    } finally {
      restore();
    }
  });

  it("T-SH.10 shell.draftIsNotSent: a draft changes no guest row and sends nothing", async () => {
    const mock = mockChatModel([
      "Hi [Guest Name] — a gentle reminder: the Annual Dinner is on Friday, March 12 at 7:00 PM at The Grand Hall. Your seat is waiting.",
    ]);
    const restore = useMockChat(mock);
    try {
      const db = await getDb();
      const beforeGuests = rows(
        await db.prepare(`SELECT id, status, reminder_sent_at FROM guests WHERE event_id = ?`).all(seed.evA.id),
      );
      const res = await postChatReq({
        message: "Remind everyone who has not replied",
        eventId: seed.evA.id,
        hostSecret: seed.evA.secret,
      });
      const frames = await streamFrames(res);
      expect(frames.find((f) => f.type === "done")?.validated).toBe(true);
      const afterGuests = rows(
        await db.prepare(`SELECT id, status, reminder_sent_at FROM guests WHERE event_id = ?`).all(seed.evA.id),
      );
      expect(afterGuests).toEqual(beforeGuests);
      const sent = row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE action LIKE '%message_sent%'`).get(),
      )?.n;
      expect(sent ?? 0).toBe(0);
    } finally {
      restore();
    }
  });

  it("T-SH.11 shell.noToolLoopInShellV1: no tool-calling path in the shell step", () => {
    const mask = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const f of ["src/features/ai/chat.ts", "src/app/api/ai/chat/route.ts"]) {
      const text = mask(fs.readFileSync(f, "utf8"));
      expect(text, f).not.toContain("tools:");
      expect(text, f).not.toContain("toolChoice");
      expect(text, f).not.toContain("toUIMessageStream");
      expect(text, f).not.toContain("createUIMessageStream");
      expect(text, f).not.toContain("maxSteps");
    }
    // The single step is pinned: one model call, no tool loop.
    expect(mask(fs.readFileSync("src/features/ai/chat.ts", "utf8"))).toContain("isStepCount(1)");
  });

  it("GET → 405 unified shape", async () => {
    const res = await getChat();
    expect(res.status).toBe(405);
    expect((await res.json()).code).toBe("METHOD_NOT_ALLOWED");
  });
});

describe("shell scope — demo + daily cap (T-SH.12–13)", () => {
  it("T-SH.12 shell.demoWritingOnly: demo writing works for any visitor; demo count questions get the query-off line, never sample counts or a model call", async () => {
    const mock = mockChatModel([
      "Dear [Guest Name], join us for the Meridian Labs Annual Dinner on Friday, March 12, 2027 at 7:00 PM at The Grand Hall. Your seat is waiting.",
    ]);
    const restore = useMockChat(mock);
    try {
      await demoSeeded();
      // Writing on the demo, anonymous.
      const res = await postChatReq({ eventId: DEMO_EVENT_ID });
      const frames = await streamFrames(res);
      const done = frames.find((f) => f.type === "done");
      expect(done?.validated).toBe(true);
      expect(done?.answerKind).toBe("draft");
      expect(String(done?.text ?? "")).toContain("Meridian");
      expect(mock.model.doStreamCalls.length).toBe(1);
      expect(modelPromptText(mock)).not.toContain("Garden");
      // A count question on the demo: Stage 3 query-off line, no
      // sample numbers, no model call.
      const callsBefore = mock.model.doStreamCalls.length;
      const res2 = await postChatReq({ message: "How many guests have confirmed?", eventId: DEMO_EVENT_ID });
      const frames2 = await streamFrames(res2);
      const demoDone = frames2.find((f) => f.type === "done");
      expect(demoDone?.answerKind).toBe("query");
      expect(String(demoDone?.text ?? "")).not.toMatch(/\d/);
      expect(mock.model.doStreamCalls.length).toBe(callsBefore);
    } finally {
      restore();
    }
  });

  it("T-SH.13 shell.dailyCapScopeOnly: daily cap is keyed scope-only — rotating IPs cannot dodge it", async () => {
    const mock = mockChatModel([INVITE_DRAFT]);
    const restore = useMockChat(mock);
    try {
      // Seed evC's daily bucket to 99/100 (scope-only key).
      const db = await getDb();
      const hash = scopeHashFor("event", seed.evC.id);
      await db
        .prepare(`INSERT INTO rate_limit_counters (key, window_start, count) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET count = excluded.count, window_start = excluded.window_start`)
        .run(`aiWriteDaily:${hash}`, Date.now(), 99);
      // Call 100 (fresh IP) passes.
      const res1 = await postChatReq({ eventId: seed.evC.id, hostSecret: seed.evC.secret, ip: nextIp() });
      expect(res1.status).toBe(200);
      await res1.text();
      // Call 101 (a DIFFERENT fresh IP — the rotation) is 429.
      const callsBefore = mock.model.doStreamCalls.length;
      const res2 = await postChatReq({ eventId: seed.evC.id, hostSecret: seed.evC.secret, ip: nextIp() });
      expect(res2.status).toBe(429);
      expect((await res2.json()).code).toBe("R-QUOTA");
      expect(res2.headers.get("Retry-After")).toBeTruthy();
      expect(mock.model.doStreamCalls.length).toBe(callsBefore);
    } finally {
      restore();
    }
  });

  // The provider keeps the message list per scope key: a different
  // event clears it with a `scopeChanged` notice and aborts the
  // in-flight stream; the same event keeps it with a `movedTo`
  // divider. There is no server surface for this — it is proven
  // by navigating dashboard → another event in the browser round.
  it.skip("T-SH.14 shell.scopeChangeClearsList — client state, proven in browser verification", () => {
    expect(true).toBe(true);
  });
});

describe("shell scope — pre-flight (NO_KEY, quota, preview)", () => {
  it("NO_KEY: 503 before any stream, zero model calls", async () => {
    const mock = mockChatModel([INVITE_DRAFT]);
    const restore = useMockChat(mock);
    const saved = process.env.GEMINI_API_KEY;
    try {
      delete process.env.GEMINI_API_KEY;
      const res = await postChatReq({ eventId: seed.evA.id, hostSecret: seed.evA.secret });
      expect(res.status).toBe(503);
      expect((await res.json()).code).toBe("NO_KEY");
      expect(mock.model.doStreamCalls.length).toBe(0);
    } finally {
      if (saved !== undefined) process.env.GEMINI_API_KEY = saved;
      restore();
    }
  });

  it("preview scope (/events/new): drafts from the host's typed facts, no DB event read; empty facts → R-EMPTY", async () => {
    const mock = mockChatModel([INVITE_DRAFT]);
    const restore = useMockChat(mock);
    try {
      const res = await postChatReq({
        pageKind: "new",
        session: seed.a.session,
        facts: { name: "Annual Dinner", date: "2027-03-12T19:00:00", venueName: "The Grand Hall" },
      });
      const frames = await streamFrames(res);
      expect(frames.find((f) => f.type === "done")?.validated).toBe(true);
      expect(modelPromptText(mock)).toContain("The Grand Hall");
      // No name/date yet: R-EMPTY refusal, no model call.
      const callsBefore = mock.model.doStreamCalls.length;
      const res2 = await postChatReq({ pageKind: "new", session: seed.a.session, facts: {} });
      const frames2 = await streamFrames(res2);
      expect(frames2.find((f) => f.type === "refusal")?.refusalCode).toBe("R-EMPTY");
      expect(mock.model.doStreamCalls.length).toBe(callsBefore);
    } finally {
      restore();
    }
  });

  it("per-minute claim is on the RESOLVED scope hash: 10 quick calls then 429", async () => {
    const mock = mockChatModel([INVITE_DRAFT]);
    const restore = useMockChat(mock);
    try {
      const ip = nextIp();
      for (let i = 0; i < 10; i++) {
        const res = await postChatReq({ eventId: seed.evB.id, hostSecret: seed.evB.secret, ip });
        expect(res.status, `call ${i + 1}`).toBe(200);
        await res.text();
      }
      const res = await postChatReq({ eventId: seed.evB.id, hostSecret: seed.evB.secret, ip });
      expect(res.status).toBe(429);
      expect((await res.json()).code).toBe("R-QUOTA");
    } finally {
      restore();
    }
  });
});
