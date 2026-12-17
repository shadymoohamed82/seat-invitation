import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { aiJourneyEntries } from "@/lib/shared/ai-journey";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const ALL = { writing: true, query: true, create: true, producer: true };
const kinds = (x: ReturnType<typeof aiJourneyEntries>) => x.map((e) => e.kind);

describe("slice J AI journey entries", () => {
  it("home: create + query + writing visible, producer only with a real need", () => {
    expect(kinds(aiJourneyEntries({ scope: "home", visible: true, capabilities: { ...ALL, producer: false }, producerCount: 0 })))
      .toEqual(["create", "query", "writing"]);
    const withNeed = aiJourneyEntries({ scope: "home", visible: true, capabilities: ALL, producerCount: 2 });
    expect(kinds(withNeed)).toEqual(["producer", "create", "query", "writing"]);
    expect(withNeed[0].count).toBe(2);
  });
  it("dashboard: producer leads when a verb exists; silence otherwise", () => {
    expect(kinds(aiJourneyEntries({ scope: "dashboard", visible: true, capabilities: ALL, producerCount: 1 })))
      .toEqual(["producer", "query", "writing", "create"]);
    expect(kinds(aiJourneyEntries({ scope: "dashboard", visible: true, capabilities: ALL, producerCount: 0 })))
      .toEqual(["query", "writing", "create"]);
  });
  it("demo: writing only — sample counts never feed producer/query/create", () => {
    expect(kinds(aiJourneyEntries({
      scope: "dashboard", visible: true, isDemo: true,
      capabilities: { writing: true, query: false, create: false, producer: false },
      producerCount: 9,
    }))).toEqual(["writing"]);
  });
  it("deputy/invisible: nothing renders", () => {
    expect(aiJourneyEntries({ scope: "dashboard", visible: false, capabilities: ALL, producerCount: 3 })).toEqual([]);
    expect(aiJourneyEntries({ scope: "home", visible: true, capabilities: undefined, producerCount: 3 })).toEqual([]);
  });
  it("query chip text matches the deterministic pending-names classifier in EN and AR", () => {
    // Mirrors INTENT_RULES pending-names in src/features/ai/query.ts
    // (importing it pulls the DB layer into a pure-copy test).
    const pending = /who (hasn'?t|has not|didn'?t) (replied|responded|answered)|مين (لسه )?(مرد|ما رد)/i;
    expect(en.aiJourneyQueryChip).toMatch(pending);
    expect(ar.aiJourneyQueryChip).toMatch(pending);
  });
  it("copy is language-pure and never promises sending", () => {
    for (const k of ["aiJourneyTitle", "aiJourneyProducer", "aiJourneyQueryChip", "aiJourneyWritingHome", "aiJourneyWritingEvent", "aiJourneyNote"] as const) {
      expect(en[k], k).toBeTruthy();
      expect(ar[k], k).toBeTruthy();
      expect(en[k]).not.toMatch(/[؀-ۿ]/);
      expect(ar[k].replace(/\{[a-z]+\}/g, "")).not.toMatch(/[A-Za-z]/);
    }
    expect(en.aiJourneyNote).toMatch(/nothing is sent/i);
  });
  it("strip stays on dashboard; home gets the one smart strip instead (2026-12-17 clutter cut)", () => {
    const home = readFileSync("src/app/home/page.tsx", "utf8");
    const dash = readFileSync("src/components/Dashboard.tsx", "utf8");
    const strip = readFileSync("src/components/ai-journey/AiJourneyStrip.tsx", "utf8");
    expect(home).not.toContain("AiJourneyStrip");
    expect(home).toContain("SmartStrip");
    expect(dash).toContain("AiJourneyStrip");
    expect(strip).toContain("openPanel");
    expect(strip).not.toMatch(/fetch\(|sendQueue|guestAction/);
  });
});
