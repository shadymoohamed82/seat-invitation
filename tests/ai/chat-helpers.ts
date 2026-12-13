/**
 * Shared harness for the chat-route tests (shell step, 2026-12-11).
 *
 * Two tenants minimum, always — organizer A and organizer B seeded
 * with deliberately similar data (same event name "Annual Dinner",
 * same guest name "Ahmed", same meal options) so a test can only
 * pass if the scope predicate separates them. The model is a
 * MockLanguageModelV4 from `ai/test`, injected through the
 * `__setChatModelForTests` seam — the real Google provider is never
 * called from these tests.
 *
 * Each file that imports this helper calls `await useTempDb()` at
 * its own top level (vitest runs files in separate workers, each
 * with its own temp DB), then `seedChat()` in `beforeAll`.
 */
import { expect } from "vitest";
import { NextRequest } from "next/server";
import { MockLanguageModelV4 } from "ai/test";
import { POST as postRegister } from "@/app/api/auth/register/route";
import { createEventWithHostSecret } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { provisionDeputy } from "@/lib/host-recovery";
import { claimEvent } from "@/lib/host-accounts";
import { ensureDemoSeeded, DEMO_EVENT_ID } from "@/features/events";
import { getDb, row, rows } from "@/lib/db";
import { __setChatModelForTests } from "@/lib/ai-test-seam";

const PASSWORD = "correct-horse-battery-staple";

let ipCounter = 1;
export function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

export interface SessionCreds {
  token: string;
  csrf: string;
}

export function req(
  method: string,
  url: string,
  opts: {
    ip?: string;
    body?: unknown;
    session?: SessionCreds | null;
    hostSecret?: string | null;
    lang?: string;
    signal?: AbortSignal;
  } = {},
): NextRequest {
  const ip = opts.ip ?? nextIp();
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": ip,
    "x-forwarded-for": ip,
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.session) {
    headers.Cookie = `si_session=${opts.session.token}; si_csrf=${opts.session.csrf}`;
    headers["x-csrf-token"] = opts.session.csrf;
  }
  if (opts.lang) headers.Cookie = `${headers.Cookie ? `${headers.Cookie}; ` : ""}seat-invitation-lang=${opts.lang}`;
  const fullUrl =
    opts.hostSecret !== undefined && opts.hostSecret !== null
      ? `${url}${url.includes("?") ? "&" : "?"}host=${encodeURIComponent(opts.hostSecret)}`
      : url;
  return new NextRequest(new URL(fullUrl), {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal,
  });
}

export function parseCookies(res: Response): SessionCreds {
  const setCookie = res.headers.getSetCookie();
  const token = setCookie.find((c) => c.startsWith("si_session="))?.split(";")[0].slice("si_session=".length);
  const csrf = setCookie.find((c) => c.startsWith("si_csrf="))?.split(";")[0].slice("si_csrf=".length);
  if (!token || !csrf) throw new Error(`no session cookies in ${res.status}`);
  return { token, csrf };
}

export async function registerAccount(email: string): Promise<{ id: string; session: SessionCreds }> {
  const res = await postRegister(
    req("POST", "http://localhost/api/auth/register", { body: { email, password: PASSWORD } }),
  );
  expect(res.status, `register ${email}`).toBe(201);
  const data = await res.json();
  return { id: data.account.id, session: parseCookies(res) };
}

export interface ChatSeed {
  a: { id: string; session: SessionCreds };
  b: { id: string; session: SessionCreds };
  evA: { id: string; secret: string };
  evB: { id: string; secret: string };
  evC: { id: string; secret: string };
  unclaimed: { id: string; secret: string };
  deputySecret: string;
  guestTokenA: string;
  guestEntryCodeA: string;
  guestPhoneA: string;
}

export async function seedChat(): Promise<ChatSeed> {
  process.env.GEMINI_API_KEY = "test-key-for-ai-chat";
  const a = await registerAccount(`chat-a-${Date.now()}@example.com`);
  const b = await registerAccount(`chat-b-${Date.now()}@example.com`);
  const createdA = await createEventWithHostSecret({
    name: "Annual Dinner",
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
    mealOptions: ["Meat", "Fish"],
  });
  const evA = { id: createdA.event.id, secret: createdA.hostSecret };
  expect(await claimEvent(evA.id, a.id)).toEqual({ outcome: "claimed" });
  const createdB = await createEventWithHostSecret({
    name: "Annual Dinner",
    date: "2027-04-02T19:00:00",
    venueId: "garden-hall",
    mealOptions: ["Meat", "Fish"],
  });
  const evB = { id: createdB.event.id, secret: createdB.hostSecret };
  expect(await claimEvent(evB.id, b.id)).toEqual({ outcome: "claimed" });
  // A third event for the daily-cap test (T-SH.13) — its bucket is
  // seeded to 99, so the other tests' calls can never trip it.
  const createdC = await createEventWithHostSecret({
    name: "Annual Dinner",
    date: "2027-05-07T19:00:00",
    venueId: "grand-hall",
    mealOptions: ["Meat", "Fish"],
  });
  const evC = { id: createdC.event.id, secret: createdC.hostSecret };
  expect(await claimEvent(evC.id, a.id)).toEqual({ outcome: "claimed" });
  const createdU = await createEventWithHostSecret({
    name: "Annual Dinner",
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  const unclaimed = { id: createdU.event.id, secret: createdU.hostSecret };
  const deputySecret = (await provisionDeputy(evA.id, "Dana Deputy")).deputySecret;
  const [ahmed] = await saveGuests(evA.id, [{ name: "Ahmed", partySize: 1 }]);
  const [zainab] = await saveGuests(evA.id, [{ name: "Zainab", partySize: 1, phone: "+201001234567" }]);
  expect(zainab.phone).toBe("+201001234567");
  await saveGuests(evB.id, [{ name: "Ahmed", partySize: 1 }]);
  return {
    a,
    b,
    evA,
    evB,
    evC,
    unclaimed,
    deputySecret,
    guestTokenA: ahmed.token ?? "",
    guestEntryCodeA: ahmed.entryCode ?? "",
    guestPhoneA: "+201001234567",
  };
}

// ---------------------------------------------------------------------------
// Mock model
// ---------------------------------------------------------------------------

export interface MockChat {
  model: MockLanguageModelV4;
  /** Set when the SDK's doStream abort signal fires (T-ST.5). */
  aborted: { current: boolean };
  /** Set when the mock stream's cancel() runs. */
  cancelled: { current: boolean };
  doStreamCalls: () => number;
}

function streamParts(chunks: string[]): unknown[] {
  const parts: unknown[] = [{ type: "text-start", id: "t1" }];
  for (const c of chunks) parts.push({ type: "text-delta", id: "t1", delta: c });
  parts.push({ type: "text-end", id: "t1" });
  parts.push({
    type: "finish",
    finishReason: "stop",
    usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
  });
  return parts;
}

/** A model that streams the given chunks, then finishes cleanly. */
export function mockChatModel(chunks: string[]): MockChat {
  const aborted = { current: false };
  const cancelled = { current: false };
  const model = new MockLanguageModelV4({
    doStream: async (options: { abortSignal?: AbortSignal }) => {
      options.abortSignal?.addEventListener("abort", () => {
        aborted.current = true;
      });
      return {
        stream: new ReadableStream({
          start(controller) {
            for (const part of streamParts(chunks)) controller.enqueue(part as never);
            controller.close();
          },
          cancel() {
            cancelled.current = true;
          },
        }),
        rawCall: { rawPrompt: null, rawSettings: {} },
      };
    },
  });
  return { model, aborted, cancelled, doStreamCalls: () => model.doStreamCalls.length };
}

/**
 * A model that streams `chunks`, then fails the stream with an error
 * carrying `statusCode` (T-ST.7: a mid-stream provider 429).
 */
export function mockChatModelErrorAfter(chunks: string[], statusCode: number): MockChat {
  const aborted = { current: false };
  const cancelled = { current: false };
  const model = new MockLanguageModelV4({
    doStream: async (options: { abortSignal?: AbortSignal }) => {
      options.abortSignal?.addEventListener("abort", () => {
        aborted.current = true;
      });
      return {
        stream: new ReadableStream({
          async start(controller) {
            controller.enqueue({ type: "text-start", id: "t1" } as never);
            for (const c of chunks) controller.enqueue({ type: "text-delta", id: "t1", delta: c } as never);
            // The error arrives on a later turn, not in the same
            // synchronous burst: a real provider stream delivers its
            // chunks over time, and the SDK drops any delta the
            // consumer has not read yet when the source errors (the
            // TransformStream error discards its queued output). A
            // synchronous enqueue+error therefore delivers NO partial
            // at all — the test's "kept partial" would be empty even
            // though the runner is correct (T-ST.7).
            await new Promise((r) => setTimeout(r, 10));
            const err = new Error(`provider error ${statusCode}`) as Error & { statusCode?: number };
            err.statusCode = statusCode;
            controller.error(err);
          },
          cancel() {
            cancelled.current = true;
          },
        }),
        rawCall: { rawPrompt: null, rawSettings: {} },
      };
    },
  });
  return { model, aborted, cancelled, doStreamCalls: () => model.doStreamCalls.length };
}

/**
 * A model whose chunks arrive after the given delays (ms) — for the
 * inactivity-timeout tests (T-ST.12). `delays[i]` is the wait before
 * chunk `i` (delay 0 = immediately).
 */
export function mockChatModelDelayed(chunks: string[], delays: number[]): MockChat {
  const aborted = { current: false };
  const cancelled = { current: false };
  const model = new MockLanguageModelV4({
    doStream: async (options: { abortSignal?: AbortSignal }) => {
      options.abortSignal?.addEventListener("abort", () => {
        aborted.current = true;
      });
      return {
        stream: new ReadableStream({
          async start(controller) {
            controller.enqueue({ type: "text-start", id: "t1" } as never);
            for (let i = 0; i < chunks.length; i++) {
              if (delays[i] > 0) await new Promise((r) => setTimeout(r, delays[i]));
              if (options.abortSignal?.aborted) return;
              controller.enqueue({ type: "text-delta", id: "t1", delta: chunks[i] } as never);
            }
            controller.enqueue({ type: "text-end", id: "t1" } as never);
            controller.enqueue({
              type: "finish",
              finishReason: "stop",
              usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
            } as never);
            controller.close();
          },
          cancel() {
            cancelled.current = true;
          },
        }),
        rawCall: { rawPrompt: null, rawSettings: {} },
      };
    },
  });
  return { model, aborted, cancelled, doStreamCalls: () => model.doStreamCalls.length };
}

/** A model that never emits — the stream stays open until aborted (T-ST.5). */
export function mockChatModelHanging(): MockChat {
  const aborted = { current: false };
  const cancelled = { current: false };
  const model = new MockLanguageModelV4({
    doStream: async (options: { abortSignal?: AbortSignal }) => {
      options.abortSignal?.addEventListener("abort", () => {
        aborted.current = true;
      });
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "text-start", id: "t1" } as never);
            // No deltas, no finish: the call hangs until the abort
            // signal fires (the SDK cancels the stream then).
          },
          cancel() {
            cancelled.current = true;
          },
        }),
        rawCall: { rawPrompt: null, rawSettings: {} },
      };
    },
  });
  return { model, aborted, cancelled, doStreamCalls: () => model.doStreamCalls.length };
}

/** Install a mock as the chat model; returns a restore function. */
export function useMockChat(mock: MockChat): () => void {
  __setChatModelForTests(mock.model);
  return () => __setChatModelForTests(null);
}

// ---------------------------------------------------------------------------
// SSE frames + telemetry
// ---------------------------------------------------------------------------

export interface SseFrame {
  type: string;
  [key: string]: unknown;
}

export function parseSse(text: string): SseFrame[] {
  const frames: SseFrame[] = [];
  for (const block of text.split("\n\n")) {
    // The route emits `event: <type>\ndata: {...}` per frame, so a
    // block starts with the event line — the JSON lives on the
    // data: line(s), never at the block start.
    let data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("data:")) data += line.slice("data:".length).trim();
    }
    if (!data) continue;
    try {
      frames.push(JSON.parse(data) as SseFrame);
    } catch {
      // Malformed frame — the allow-list test (T-ST.9) would catch it.
    }
  }
  return frames;
}

export async function aiRequestsCount(): Promise<number> {
  return (
    row<{ n: number }>(
      await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM ai_requests`).get(),
    )?.n ?? 0
  );
}

export async function aiRequestsRows(): Promise<Record<string, unknown>[]> {
  return (await rows(
    await (await getDb()).prepare(`SELECT * FROM ai_requests ORDER BY created_at DESC`).all(),
  )) as Record<string, unknown>[];
}

export async function demoSeeded(): Promise<void> {
  await ensureDemoSeeded();
}

export { DEMO_EVENT_ID };
