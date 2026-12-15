/**
 * Usefulness round, live route: waitlist/VIP deterministic answers,
 * no phone/entry-code leakage, and query turns not burning the
 * writing bucket (12 asks > aiWrite 10/min all answer; the old
 * order 429'd the 11th with the writing-quota copy).
 */
import { describe, expect, it, beforeAll, afterEach } from "vitest";
import { useTempDb } from "../setup";
import { POST as postChat } from "@/app/api/ai/chat/route";
import { getDb } from "@/lib/db";
import { __setChatModelForTests } from "@/lib/ai-test-seam";
import { parseSse, req, seedChat, type ChatSeed } from "./chat-helpers";

await useTempDb();
let seed: ChatSeed;

beforeAll(async () => {
  seed = await seedChat();
  const db = await getDb();
  await db.prepare(
    `UPDATE guests SET waitlist_at = '2027-01-01T00:00:00Z', is_vip = 1
     WHERE event_id = ? AND name = 'Zainab'`,
  ).run(seed.evA.id);
});
afterEach(() => __setChatModelForTests(null));

async function ask(message: string) {
  // Phrasing provider is OFF by default: deterministic template answers.
  const res = await postChat(req("POST", "http://localhost/api/ai/chat", {
    body: { capability: "writing", message, pageKind: "dashboard", language: "en", eventId: seed.evA.id },
    session: seed.a.session,
  }));
  const text = await res.text();
  return { status: res.status, frames: parseSse(text), raw: text };
}

describe("usefulness query live", () => {
  it("waitlist + VIP answers name only the marked guest, no phone/code", async () => {
    for (const q of ["Who is on the waitlist?", "Who are my VIP guests?"]) {
      const { status, raw } = await ask(q);
      expect(status).toBe(200);
      expect(raw).toContain("Zainab");
      expect(raw).not.toContain(seed.guestPhoneA);
      expect(raw).not.toContain(seed.guestEntryCodeA);
      expect(raw).not.toContain(seed.guestTokenA);
    }
  });
  it("12 deterministic asks in a minute all answer (writing bucket untouched)", async () => {
    for (let i = 0; i < 12; i++) {
      const { status, raw } = await ask("Who hasn't replied yet?");
      expect(status, `ask ${i + 1}`).toBe(200);
      expect(raw).not.toContain("R-QUOTA");
    }
  });
});
