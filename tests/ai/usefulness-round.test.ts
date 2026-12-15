/**
 * AI usefulness round — checks defined before code.
 * Gaps proven here: panel chips never taught organizer query;
 * natural EN/AR questions fell to notYet/model; waitlist/VIP had
 * no deterministic tool; guest free-text missed plain phrasings;
 * deterministic query turns burned the writing rate bucket;
 * suggestion line had no next-step action; chips hid off-screen.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { aiPanelChipKeys } from "@/lib/shared/ai-journey";
import { classifyOrganizerQuery } from "@/features/ai/query";
import { classifyGuestQuestion } from "@/lib/shared/guest-qa";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const ALL = { writing: true, query: true, create: true, producer: true };

describe("panel chips teach the three jobs, per page and capability", () => {
  it("dashboard/guests lead with ask, then write, then create", () => {
    expect(aiPanelChipKeys({ pageKind: "dashboard", capabilities: ALL }))
      .toEqual(["aiJourneyQueryChip", "aiPanelChipDashReminder", "aiCreateChipCreateAnother"]);
    expect(aiPanelChipKeys({ pageKind: "guests", capabilities: ALL }))
      .toEqual(["aiJourneyQueryChip", "aiPanelChipGuestsReminder", "aiCreateChipCreateAnother"]);
  });
  it("home leads with create, then ask, then write", () => {
    expect(aiPanelChipKeys({ pageKind: "home", capabilities: ALL }))
      .toEqual(["aiCreateChipCreateEvent", "aiJourneyQueryChip", "aiPanelChipHomeInvitation"]);
  });
  it("demo: writing only, whatever capabilities claim", () => {
    expect(aiPanelChipKeys({ pageKind: "dashboard", capabilities: ALL, isDemo: true }))
      .toEqual(["aiPanelChipDashReminder"]);
  });
  it("query chip hidden when server says query off; unknown caps never promise query", () => {
    expect(aiPanelChipKeys({ pageKind: "dashboard", capabilities: { ...ALL, query: false } }))
      .not.toContain("aiJourneyQueryChip");
    expect(aiPanelChipKeys({ pageKind: "dashboard" })).not.toContain("aiJourneyQueryChip");
  });
  it("every chip key exists in both dictionaries, language-pure", () => {
    for (const pageKind of ["home", "dashboard", "guests", "settings", "new", "duplicate"] as const) {
      for (const k of aiPanelChipKeys({ pageKind, capabilities: ALL })) {
        expect((en as Record<string, string>)[k], k).toBeTruthy();
        expect((ar as Record<string, string>)[k], k).toBeTruthy();
        expect((en as Record<string, string>)[k]).not.toMatch(/[؀-ۿ]/);
        expect((ar as Record<string, string>)[k]).not.toMatch(/[A-Za-z]/);
      }
    }
  });
  it("query chip text is classified as a data question in EN and AR", () => {
    expect(classifyOrganizerQuery(en.aiJourneyQueryChip)).toBe("pending-names");
    expect(classifyOrganizerQuery(ar.aiJourneyQueryChip)).toBe("pending-names");
  });
});

describe("organizer classifier: natural phrasings, EN and AR", () => {
  it.each([
    ["Who hasn't confirmed yet?", "pending-names"],
    ["Who has not confirmed?", "pending-names"],
    ["مين لسه مأكدش؟", "pending-names"],
    ["Who needs my approval?", "approvals"],
    ["مين محتاج موافقتي؟", "approvals"],
    ["Who can't come?", "declined-names"],
    ["Who is here already?", "arrived-names"],
    ["Who is on the waitlist?", "waitlist-names"],
    ["مين في قائمة الانتظار؟", "waitlist-names"],
    ["Who are my VIP guests?", "vip-names"],
    ["مين الضيوف المميزين؟", "vip-names"],
  ] as const)("%s -> %s", (msg, intent) => {
    expect(classifyOrganizerQuery(msg)).toBe(intent);
  });
  it("writing still wins via explicit verb (route contract unchanged)", () => {
    // Classifier alone may match; queryBeatsWriting guards in route.
    expect(classifyOrganizerQuery("Write a reminder for the ones waiting")).not.toBe("pending-names");
  });
});

describe("guest classifier: plain phrasings stay deterministic", () => {
  it.each([
    ["Where do I park?", "parking"],
    ["Can I bring my wife?", "party"],
    ["How many people can I bring?", "party"],
    ["أجيب مراتي معايا؟", "party"],
    ["What do I show at the door?", "entry"],
  ] as const)("%s -> %s", (msg, chip) => {
    expect(classifyGuestQuestion(msg)).toEqual({ kind: "chip", chip });
  });
  it("refusals still beat chips", () => {
    expect(classifyGuestQuestion("Change my seat, where do I park?").kind).toBe("refusal");
    expect(classifyGuestQuestion("Who else is coming, can I bring my wife?").kind).toBe("refusal");
  });
});

describe("panel/route/strip wiring (source pins)", () => {
  const panel = readFileSync("src/features/ai-assistant/panel.tsx", "utf8");
  const route = readFileSync("src/app/api/ai/chat/route.ts", "utf8");
  const strip = readFileSync("src/components/ai-journey/AiJourneyStrip.tsx", "utf8");
  it("panel uses capability chip helper, wraps chips, empty state names jobs + no-send", () => {
    expect(panel).toContain("aiPanelChipKeys");
    expect(panel).toContain("flex-wrap");
    expect(panel).not.toContain("overflow-x-auto");
    expect(panel).toContain("aiJourneyNote");
    expect(panel).toContain("aiJourneyEventWhat");
  });
  it("suggestion line carries a host-tapped next step, never auto-send", () => {
    expect(panel).toContain("aiPanelChipDashReminder");
    expect(panel).toMatch(/sendChip\(dict\.aiPanelChipDashReminder\)|sendChip\(reminderChip\)/);
    expect(panel).not.toMatch(/fetch\(|sendQueue/);
  });
  it("deterministic query turns do not burn the writing bucket", () => {
    const queryIdx = route.indexOf("const isQueryTurn");
    const writeIdx = route.indexOf('enforceRateLimit(req, "aiWrite"');
    expect(queryIdx).toBeGreaterThan(-1);
    expect(queryIdx).toBeLessThan(writeIdx);
    expect(route).toContain("if (!isQueryTurn)");
  });
  it("strip entries are full tap targets", () => {
    expect(strip).toContain("min-h-11");
  });
});
