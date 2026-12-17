/**
 * AI Stage 3 slice 4 — model phrasing over deterministic cited
 * numbers + expanded intents. Checks in package DESIGN.md, defined
 * before code: invented/changed/dropped numbers reject the rewrite,
 * names verbatim, minimisation (body only), fallback never throws,
 * cross-account empty, demo/deputy/cross-event-secret refusals,
 * EN/AR new intents. Scratch SQLite only, fake provider seam.
 */
import { describe, expect, it, beforeAll, afterEach } from "vitest";
import { useTempDb } from "../setup";
import { POST as postChat } from "@/app/api/ai/chat/route";
import {
  classifyOrganizerQuery,
  orgQueryPhrasingProvider,
  phraseOrganizerAnswer,
  runOrganizerQuery,
  type OrgQueryAnswer,
} from "@/features/ai";
import { createEventWithHostSecret, DEMO_EVENT_ID } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { claimEvent } from "@/lib/host-accounts";
import { getDb } from "@/lib/db";
import { en } from "@/lib/i18n/en";
import type { TextProvider } from "@/lib/ai-types";
import { __setOrgQueryProviderForTests } from "@/lib/ai-test-seam";
import {
  parseSse,
  req,
  seedChat,
  type ChatSeed,
  type SessionCreds,
} from "./chat-helpers";

await useTempDb();

let seed: ChatSeed;
let pastId: string;

beforeAll(async () => {
  seed = await seedChat();
  const db = await getDb();
  // evA: Ahmed INVITED, Zainab DECLINED; plus one approval waiter.
  await db.prepare(`UPDATE guests SET status = 'DECLINED' WHERE event_id = ? AND name = 'Zainab'`).run(seed.evA.id);
  const [waiter] = await saveGuests(seed.evA.id, [{ name: "Wendy Waiting", partySize: 2 }]);
  await db.prepare(`UPDATE guests SET approved = 0 WHERE id = ?`).run(waiter.id);
  // Past seatless event owned by A (same fixture shape as slice 4 v1).
  const past = await createEventWithHostSecret({
    name: "Winter Gala",
    date: "2026-01-10T19:00:00",
    mealOptions: ["Meat", "Fish"],
  });
  pastId = past.event.id;
  expect(await claimEvent(pastId, seed.a.id)).toEqual({ outcome: "claimed" });
  const [g1] = await saveGuests(pastId, [{ name: "Mona", partySize: 2 }]);
  const [g2] = await saveGuests(pastId, [{ name: "Omar", partySize: 1 }]);
  const [g3] = await saveGuests(pastId, [{ name: "Sara", partySize: 1 }]);
  await db.prepare(`UPDATE guests SET status = 'ARRIVED' WHERE id = ?`).run(g1.id);
  await db.prepare(`UPDATE guests SET status = 'DECLINED' WHERE id = ?`).run(g2.id);
  await db.prepare(`UPDATE guests SET status = 'CONFIRMED', meal = 'Fish' WHERE id = ?`).run(g3.id);
});

afterEach(() => __setOrgQueryProviderForTests(null));

function fakeProvider(reply: string | Error, seen?: string[]): TextProvider {
  return {
    name: "fake",
    model: "fake",
    async generateText(prompt: string) {
      seen?.push(prompt);
      if (reply instanceof Error) throw reply;
      return { text: reply, latencyMs: 1 };
    },
  };
}

const countsAnswer: OrgQueryAnswer = {
  body: "For Annual Dinner: 2 invited, 0 confirmed, 1 still to reply, 1 declined, 0 arrived.",
  text: "For Annual Dinner: 2 invited, 0 confirmed, 1 still to reply, 1 declined, 0 arrived.\nSource: event counts · Annual Dinner · 2027-03-12",
  sources: ["Source: event counts · Annual Dinner · 2027-03-12"],
  protectedTerms: ["Annual Dinner"],
};

describe("phrasing validator (numbers never from the model)", () => {
  it("accepts a faithful rewrite; sources stay deterministic", async () => {
    const out = await phraseOrganizerAnswer(
      countsAnswer,
      "en",
      fakeProvider("Annual Dinner so far: 2 invited, 0 confirmed, 1 still to reply, 1 declined and 0 arrived."),
    );
    expect(out.phrased).toBe(true);
    expect(out.text).toContain("Annual Dinner so far: 2 invited");
    expect(out.text.endsWith(countsAnswer.sources[0])).toBe(true);
  });

  it("rejects invented, changed, dropped and word-numbers", async () => {
    for (const bad of [
      "Annual Dinner: 3 invited, 0 confirmed, 1 still to reply, 1 declined, 0 arrived.",
      "Annual Dinner: 2 invited, 1 still to reply, 1 declined.",
      "Annual Dinner: two invited, 0 confirmed, 1 still to reply, 1 declined, 0 arrived.",
      "Annual Dinner: 2 invited, 0 confirmed, 1 still to reply, 1 declined, 0 arrived, plus one more table.",
    ]) {
      const out = await phraseOrganizerAnswer(countsAnswer, "en", fakeProvider(bad));
      expect(out.phrased).toBe(false);
      expect(out.text).toBe(countsAnswer.text);
    }
  });

  it("rejects renamed/dropped protected terms, fake names, contacts, source lines, wrong language", async () => {
    for (const bad of [
      "For Spring Gala: 2 invited, 0 confirmed, 1 still to reply, 1 declined, 0 arrived.",
      "Annual Dinner with Omar: 2 invited, 0 confirmed, 1 still to reply, 1 declined, 0 arrived.",
      "Annual Dinner: 2 invited, 0 confirmed, 1 still to reply, 1 declined, 0 arrived. Call +201001234567.",
      "Annual Dinner: 2 invited, 0 confirmed, 1 still to reply, 1 declined, 0 arrived.\nSource: made up",
      "في Annual Dinner: 2 مدعوون، 0 مؤكدون، 1 لسه، 1 معتذرون، 0 وصلوا.",
    ]) {
      const out = await phraseOrganizerAnswer(countsAnswer, "en", fakeProvider(bad));
      expect(out.phrased).toBe(false);
      expect(out.text).toBe(countsAnswer.text);
    }
  });

  it("phrasing default ON with key; explicit off = template answers", () => {
    const prev = process.env.AI_ORG_QUERY_PHRASING;
    delete process.env.AI_ORG_QUERY_PHRASING;
    try {
      // Key present in this env: provider engages by default.
      expect(orgQueryPhrasingProvider()).not.toBeNull();
      process.env.AI_ORG_QUERY_PHRASING = "off";
      expect(orgQueryPhrasingProvider()).toBeNull();
    } finally {
      if (prev !== undefined) process.env.AI_ORG_QUERY_PHRASING = prev;
    }
  });

  it("provider error / no provider falls back, never throws; prompt carries body only", async () => {
    const seen: string[] = [];
    const err = await phraseOrganizerAnswer(countsAnswer, "en", fakeProvider(new Error("boom"), seen));
    expect(err).toMatchObject({ phrased: false, text: countsAnswer.text });
    expect(seen[0]).toContain(countsAnswer.body);
    expect(seen[0]).not.toContain(seed.guestPhoneA);
    expect(seen[0]).not.toContain(seed.guestEntryCodeA);
    expect(seen[0]).not.toContain(seed.guestTokenA);
    const none = await phraseOrganizerAnswer(countsAnswer, "en", null);
    expect(none.phrased).toBe(false);
  });

  it("AR rewrite with Arabic-Indic digits keeps the same numbers", async () => {
    const ar: OrgQueryAnswer = {
      body: "في «حفل الشتاء»: المدعوون 4، المؤكدون 3، لسه مردّوش 0، المعتذرون 1، واللي وصلوا 2.",
      text: "في «حفل الشتاء»: المدعوون 4، المؤكدون 3، لسه مردّوش 0، المعتذرون 1، واللي وصلوا 2.\nالمصدر: أعداد الفعالية · حفل الشتاء · 2026-01-10",
      sources: ["المصدر: أعداد الفعالية · حفل الشتاء · 2026-01-10"],
      protectedTerms: ["حفل الشتاء"],
    };
    const ok = await phraseOrganizerAnswer(
      ar,
      "ar",
      fakeProvider("«حفل الشتاء» لحد دلوقتي: المدعوون ٤، المؤكدون ٣، لسه مردّوش ٠، المعتذرون ١، واللي وصلوا ٢."),
    );
    expect(ok.phrased).toBe(true);
    const bad = await phraseOrganizerAnswer(
      ar,
      "ar",
      fakeProvider("«حفل الشتاء»: المدعوون ٥، المؤكدون ٣، لسه مردّوش ٠، المعتذرون ١، واللي وصلوا ٢."),
    );
    expect(bad.phrased).toBe(false);
  });
});

describe("expanded intents (classifier + tools, ownership in SQL)", () => {
  it("classifies the new EN/AR intents; writing-shaped stays out", () => {
    expect(classifyOrganizerQuery("Who is waiting for approval?")).toBe("approvals");
    expect(classifyOrganizerQuery("مين مستني موافقة؟")).toBe("approvals");
    expect(classifyOrganizerQuery("Who declined?")).toBe("declined-names");
    expect(classifyOrganizerQuery("مين اعتذر؟")).toBe("declined-names");
    expect(classifyOrganizerQuery("Who has arrived?")).toBe("arrived-names");
    expect(classifyOrganizerQuery("مين وصل؟")).toBe("arrived-names");
    expect(classifyOrganizerQuery("Who confirmed?")).toBe("confirmed-names");
    expect(classifyOrganizerQuery("مين أكّد الحضور؟")).toBe("confirmed-names");
    expect(classifyOrganizerQuery("What is the response rate?")).toBe("response-rate");
    expect(classifyOrganizerQuery("نسبة الرد كام؟")).toBe("response-rate");
    expect(classifyOrganizerQuery("What are my upcoming events?")).toBe("upcoming");
    expect(classifyOrganizerQuery("إيه أقرب فعالية جاية؟")).toBe("upcoming");
    expect(classifyOrganizerQuery("Who still needs seats?")).toBe("shortfalls");
    expect(classifyOrganizerQuery("مين ناقصه كراسي؟")).toBe("shortfalls");
    // Existing five unchanged.
    expect(classifyOrganizerQuery("How many confirmed?")).toBe("counts");
    expect(classifyOrganizerQuery("Who hasn't replied yet?")).toBe("pending-names");
    expect(classifyOrganizerQuery("What was the attendance?")).toBe("attendance");
  });

  it("approvals / declined / confirmed / arrived names, names only", async () => {
    const approvals = await runOrganizerQuery("approvals", { accountId: seed.a.id, eventId: seed.evA.id }, "en");
    expect(approvals.kind).toBe("answer");
    if (approvals.kind === "answer") {
      expect(approvals.answer.text).toContain("Wendy Waiting");
      expect(approvals.answer.text).toContain("2 people");
      expect(approvals.answer.text).not.toContain(seed.guestPhoneA);
    }
    const declined = await runOrganizerQuery("declined-names", { accountId: seed.a.id, eventId: seed.evA.id }, "en");
    if (declined.kind === "answer") expect(declined.answer.text).toContain("Zainab");
    const confirmed = await runOrganizerQuery("confirmed-names", { accountId: seed.a.id, eventId: pastId }, "en");
    if (confirmed.kind === "answer") {
      expect(confirmed.answer.text).toContain("Sara");
      expect(confirmed.answer.text).toContain("Mona"); // arrived counts as confirmed, dashboard rule
    }
    const arrived = await runOrganizerQuery("arrived-names", { accountId: seed.a.id, eventId: pastId }, "ar");
    if (arrived.kind === "answer") {
      expect(arrived.answer.text).toContain("Mona");
      expect(arrived.answer.sources[0]).toContain("المصدر:");
    }
  });

  it("response rate + shortfalls + upcoming are deterministic and cited", async () => {
    const rate = await runOrganizerQuery("response-rate", { accountId: seed.a.id, eventId: pastId }, "en");
    // invited 4, pending 0 -> 4 of 4 replied, 100%
    if (rate.kind === "answer") expect(rate.answer.text).toContain("4 of 4 replied (100%)");
    else throw new Error("expected answer");
    const short = await runOrganizerQuery("shortfalls", { accountId: seed.a.id, eventId: pastId }, "en");
    if (short.kind === "answer") expect(short.answer.text).toContain("No one is short of seats");
    const upcoming = await runOrganizerQuery("upcoming", { accountId: seed.a.id, eventId: null }, "en");
    if (upcoming.kind === "answer") {
      expect(upcoming.answer.text).toContain("Annual Dinner");
      expect(upcoming.answer.text).not.toContain("Winter Gala"); // past
    } else throw new Error("expected answer");
  });

  it("cross-account: every new single-event intent returns none", async () => {
    for (const intent of ["approvals", "declined-names", "arrived-names", "confirmed-names", "response-rate", "shortfalls"] as const) {
      const result = await runOrganizerQuery(intent, { accountId: seed.b.id, eventId: seed.evA.id }, "en");
      expect(result.kind).toBe("none");
    }
    const upcomingB = await runOrganizerQuery("upcoming", { accountId: seed.b.id, eventId: null }, "en");
    if (upcomingB.kind === "answer") expect(upcomingB.answer.text).not.toContain("Winter Gala");
  });
});

function postChatReq(opts: {
  message: string;
  language?: string;
  eventId?: string | null;
  hostSecret?: string | null;
  session?: SessionCreds | null;
  pageKind?: string;
}): Promise<Response> {
  return postChat(
    req("POST", "http://localhost/api/ai/chat", {
      body: {
        capability: "writing",
        message: opts.message,
        pageKind: opts.pageKind ?? "dashboard",
        language: opts.language ?? "en",
        ...(opts.eventId ? { eventId: opts.eventId } : {}),
      },
      hostSecret: opts.hostSecret ?? null,
      session: opts.session ?? null,
    }),
  );
}

describe("route integration (phrasing seam, refusals unchanged)", () => {
  it("phrases through the seam; invented numbers fall back to template", async () => {
    __setOrgQueryProviderForTests(
      fakeProvider("Annual Dinner so far: 2 invited, 0 confirmed, 1 still to reply, 1 declined and 0 arrived."),
    );
    const res = await postChatReq({
      message: "How many confirmed and how many still to reply?",
      eventId: seed.evA.id,
      session: seed.a.session,
    });
    const frames = parseSse(await res.text());
    const done = frames.find((f) => f.type === "done");
    expect(done?.answerKind).toBe("query");
    expect(String(done?.text)).toContain("Annual Dinner so far: 2 invited");
    expect(String(done?.text)).toContain("Source: event counts");

    __setOrgQueryProviderForTests(
      fakeProvider("Annual Dinner: 99 invited, 0 confirmed, 1 still to reply, 1 declined, 0 arrived."),
    );
    const res2 = await postChatReq({
      message: "How many confirmed and how many still to reply?",
      eventId: seed.evA.id,
      session: seed.a.session,
    });
    const done2 = parseSse(await res2.text()).find((f) => f.type === "done");
    expect(String(done2?.text)).toContain("2 invited");
    expect(String(done2?.text)).not.toContain("99");
  });

  it("demo off, deputy 403, secret upcoming sign-in, new intent answers", async () => {
    const demo = await postChatReq({ message: "Who declined?", eventId: DEMO_EVENT_ID });
    expect(String(parseSse(await demo.text()).find((f) => f.type === "done")?.text)).toBe(en.aiPanelDemoQueryBody);
    const deputy = await postChatReq({ message: "Who declined?", eventId: seed.evA.id, hostSecret: seed.deputySecret });
    expect(deputy.status).toBe(403);
    const secretUpcoming = await postChatReq({
      message: "What are my upcoming events?",
      eventId: seed.unclaimed.id,
      hostSecret: seed.unclaimed.secret,
    });
    expect(String(parseSse(await secretUpcoming.text()).find((f) => f.type === "done")?.text)).toBe(en.aiQuerySignIn);
    const approvals = await postChatReq({
      message: "Who is waiting for approval?",
      eventId: seed.evA.id,
      session: seed.a.session,
    });
    const done = parseSse(await approvals.text()).find((f) => f.type === "done");
    expect(done?.answerKind).toBe("query");
    expect(String(done?.text)).toContain("Wendy Waiting");
  });
});
