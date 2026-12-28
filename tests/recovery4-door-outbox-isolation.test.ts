/**
 * Recovery Phase 4, Card C — offline outbox isolation + recovery.
 *
 * Proven defects in drainOutbox (src/lib/checkin-queue.ts):
 * 1. A per-entry TRANSIENT rejection returned from the drain at once,
 *    so entries in later batches (201+) were never even attempted
 *    while a poison head entry kept failing transiently — one failed
 *    op blocked every op behind it, drain after drain.
 * 2. The whole FIFO batch went in ONE request, so one event's
 *    batch-level refusal (403 credential/PIN) refused other events'
 *    entries in the same batch too, and they re-blocked every drain.
 * 3. The drain fetch had no timeout: a hung connection (venue Wi-Fi
 *    flap) wedged the single-flight drain forever, so every later
 *    sync trigger shared the hung promise and nothing recovered.
 * 4. A malformed ack naming one operation as BOTH accepted and
 *    rejected deleted the entry — success without a clean server
 *    confirmation.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { drainOutbox, loadOutbox, queueCheckIn } from "@/lib/checkin-queue";

function installStorage(store = new Map<string, string>()) {
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    },
  };
  return store;
}

const CODE = "QW-XR95-PP";
type SentEvent = { operationId: string; eventId?: string };
const acceptAll = (events: SentEvent[]) => ({
  ok: true, status: 200,
  json: async () => ({
    accepted: events.map((e) => ({ operationId: e.operationId, result: { ok: true } })),
    rejected: [],
  }),
});

describe("recovery4 card C: one failed op never blocks the others", () => {
  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("a transiently rejected head entry does not block later batches in the same drain", async () => {
    installStorage();
    const queued = Array.from({ length: 201 }, () => queueCheckIn(CODE, "door"));
    const poison = queued[0]!.operationId;
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      const events = JSON.parse(init.body).events as SentEvent[];
      sent.push(...events.map((e) => e.operationId));
      return {
        ok: true, status: 200,
        json: async () => ({
          accepted: events
            .filter((e) => e.operationId !== poison)
            .map((e) => ({ operationId: e.operationId, result: { ok: true } })),
          rejected: events
            .filter((e) => e.operationId === poison)
            .map((e) => ({ operationId: e.operationId, reason: "boom", error: "ERROR", permanent: false })),
        }),
      };
    });
    const res = await drainOutbox();
    // Every entry was attempted exactly once this drain — the 201st
    // entry behind the poison head included.
    expect(sent).toHaveLength(201);
    expect(new Set(sent).size).toBe(201);
    expect(res.accepted).toBe(200);
    expect(res.failed).toBe(1);
    const left = loadOutbox();
    expect(left.map((e) => e.operationId)).toEqual([poison]);
    expect(left[0]!.state).toBe("failed");
    expect(left[0]!.attempts).toBe(1);
  });

  it("one event's batch refusal (403) does not block another event's entries", async () => {
    installStorage();
    const a = queueCheckIn(CODE, "door", "evt-a");
    const b = queueCheckIn(CODE, "door", "evt-b");
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      const events = JSON.parse(init.body).events as SentEvent[];
      if (events.some((e) => e.eventId === "evt-a")) {
        return { ok: false, status: 403, json: async () => ({}) };
      }
      return acceptAll(events);
    });
    // Partial failure is still signalled (caller backs off)…
    await expect(drainOutbox()).rejects.toThrow(/403/);
    // …but evt-b's entry was acked and deleted; only evt-a's stays.
    const left = loadOutbox();
    expect(left.map((e) => e.operationId)).toEqual([a.operationId]);
    expect(left[0]!.state).toBe("failed");
    expect(b.operationId).not.toBe(a.operationId);
  });

  it("a hung drain fetch times out, keeps the entry, and the next drain recovers with the same operation id", async () => {
    installStorage();
    const queued = queueCheckIn(CODE, "door");
    vi.useFakeTimers();
    vi.stubGlobal("fetch", (_url: string, init: { signal?: AbortSignal }) => {
      if (!init.signal) throw new Error("drain fetch carries no signal");
      return new Promise((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => reject(new Error("aborted")));
      });
    });
    const hung = drainOutbox();
    const assertion = expect(hung).rejects.toThrow(/timed out|aborted/);
    await vi.advanceTimersByTimeAsync(31_000);
    await assertion;
    vi.useRealTimers();
    const left = loadOutbox();
    expect(left.map((e) => e.operationId)).toEqual([queued.operationId]);
    expect(left[0]!.state).toBe("failed");

    // Network back: the SAME operation id replays and is acked.
    const replayed: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      const events = JSON.parse(init.body).events as SentEvent[];
      replayed.push(...events.map((e) => e.operationId));
      return acceptAll(events);
    });
    const res = await drainOutbox();
    expect(replayed).toEqual([queued.operationId]);
    expect(res.accepted).toBe(1);
    expect(loadOutbox()).toHaveLength(0);
  });

  it("a malformed ack (same op accepted AND rejected) deletes nothing", async () => {
    installStorage();
    const queued = queueCheckIn(CODE, "door");
    vi.stubGlobal("fetch", async () => ({
      ok: true, status: 200,
      json: async () => ({
        accepted: [{ operationId: queued.operationId, result: { ok: true } }],
        rejected: [{ operationId: queued.operationId, reason: "x", error: "ERROR", permanent: true }],
      }),
    }));
    await expect(drainOutbox()).rejects.toThrow();
    const left = loadOutbox();
    expect(left.map((e) => e.operationId)).toEqual([queued.operationId]);
    expect(left[0]!.state).toBe("failed");
  });
});
