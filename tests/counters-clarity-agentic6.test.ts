/**
 * Counters clarity (agentic6 slice A). Shady: a bare party counter
 * left a solo guest asking whether "1" meant just them or them plus
 * one — "as long as we're confused and not understandable we'll
 * never get it right." These pins: the stepper echo says who is
 * counted (solo reads simply, no "+1"), a party total is ONE count
 * with correct Arabic singular/dual/plural forms, and the countdown
 * never says "1 days" / "0 days".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  formatDaysToGo,
  formatPartyEcho,
  formatPartyPeople,
} from "@/lib/i18n";

describe("party stepper echo — who is counted, in words", () => {
  it("a solo guest reads simply, never '+1'", () => {
    expect(formatPartyEcho(1, "en")).toBe("Just you");
    expect(formatPartyEcho(1, "ar")).toBe("انت بس");
  });
  it("two is you plus one named person", () => {
    expect(formatPartyEcho(2, "en")).toBe("You and 1 more person");
    expect(formatPartyEcho(2, "ar")).toBe("انت وواحد كمان");
  });
  it("larger parties count the others, not the total again", () => {
    expect(formatPartyEcho(4, "en")).toBe("You and 3 more people");
    expect(formatPartyEcho(4, "ar")).toBe("انت و3 كمان");
    expect(formatPartyEcho(0, "en")).toBe("None of you");
  });
});

describe("party total — one count, Arabic forms by number", () => {
  it("singular / dual / few / many", () => {
    expect(formatPartyPeople(1, "en")).toBe("1 person");
    expect(formatPartyPeople(2, "en")).toBe("2 people");
    expect(formatPartyPeople(5, "en")).toBe("5 people");
    expect(formatPartyPeople(1, "ar")).toBe("شخص واحد");
    expect(formatPartyPeople(2, "ar")).toBe("شخصان");
    expect(formatPartyPeople(5, "ar")).toBe("5 أشخاص");
    expect(formatPartyPeople(10, "ar")).toBe("10 أشخاص");
    expect(formatPartyPeople(11, "ar")).toBe("11 شخصاً");
    expect(formatPartyPeople(20, "ar")).toBe("20 شخصاً");
  });
});

describe("countdown days — singular, dual, and today", () => {
  it("never '1 days' or '0 days'", () => {
    expect(formatDaysToGo(0, "en")).toBe("Today is the day");
    expect(formatDaysToGo(1, "en")).toBe("1 day to go");
    expect(formatDaysToGo(2, "en")).toBe("2 days to go");
    expect(formatDaysToGo(30, "en")).toBe("30 days to go");
  });
  it("Arabic singular / dual / few / many", () => {
    expect(formatDaysToGo(0, "ar")).toBe("النهارده اليوم");
    expect(formatDaysToGo(1, "ar")).toBe("باقي يوم واحد");
    expect(formatDaysToGo(2, "ar")).toBe("باقي يومين");
    expect(formatDaysToGo(5, "ar")).toBe("باقي 5 أيام");
    expect(formatDaysToGo(20, "ar")).toBe("باقي 20 يوم");
  });
});

describe("no surface double-counts a party", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  it("entry card and door show one party count, not total + '+rest'", () => {
    const entry = read("src/components/invite/EntryCard.tsx");
    expect(entry).toContain("formatPartyPeople(guest.partySize, lang)");
    expect(entry).not.toContain("ticketPlusOthers");
    const door = read("src/features/door/door-view.tsx");
    expect(door).toContain("formatPartyPeople(g.partySize, lang)");
    expect(door).not.toContain("doorPartyWith");
  });
  it("every party stepper carries the plain-words echo", () => {
    expect(read("src/components/GeneralLinkForm.tsx")).toContain(
      "formatPartyEcho(partySize, lang)",
    );
    expect(read("src/components/templates/SamplePreview.tsx")).toContain(
      "formatPartyEcho(party, lang)",
    );
    expect(read("src/components/door/DoorRush.tsx")).toContain(
      "formatPartyPeople(party, lang)",
    );
    expect(read("src/components/invite/ConfirmStep.tsx")).toContain(
      "formatPartyEcho(n, lang)",
    );
  });
});
