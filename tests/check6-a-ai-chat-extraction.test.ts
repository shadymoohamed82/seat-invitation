/**
 * Check6 slice A — ai/chat route extraction behaviour pins.
 * The 1,389-line route.ts became a thin composer + route-adjacent
 * modules; these tests pin the extracted creation-question
 * helpers' behaviour (next-slot order, optional-slot skip, chips,
 * summary) so the move is proven behaviour-preserving at unit
 * level, beside the existing route-level ai tests.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getDict } from "@/lib/i18n";
import {
  createQuestionChips,
  createQuestionText,
  formatCreateSummary,
  nextCreateSlot,
} from "@/app/api/ai/chat/creation-questions";

const dict = getDict("en");

describe("check6-a ai/chat extraction", () => {
  it("route.ts is a thin composer and every sibling module is ≤500 lines", () => {
    const dir = join(process.cwd(), "src/app/api/ai/chat");
    for (const name of [
      "route.ts",
      "chat-stream.ts",
      "chat-types.ts",
      "creation-branch.ts",
      "creation-questions.ts",
      "query-branch.ts",
      "writing-branch.ts",
    ]) {
      const lines = readFileSync(join(dir, name), "utf8").split("\n").length - 1;
      expect(lines, name).toBeLessThanOrEqual(500);
    }
    const route = readFileSync(join(dir, "route.ts"), "utf8");
    expect(route).toContain('from "./chat-stream"');
    expect(route).not.toContain("runCreationBranch");
  });

  it("nextCreateSlot asks in conversation order", () => {
    expect(nextCreateSlot({}, undefined, [])).toBe("name");
    expect(nextCreateSlot({ name: "Gala" }, undefined, [])).toBe("date");
    expect(
      nextCreateSlot({ name: "Gala", date: "2027-03-20" }, undefined, []),
    ).toBe("time");
    expect(
      nextCreateSlot(
        { name: "Gala", date: "2027-03-20", time: "19:00" },
        undefined,
        [],
      ),
    ).toBe("place");
    expect(
      nextCreateSlot(
        { name: "Gala", date: "2027-03-20", time: "19:00", venueId: null },
        undefined,
        [],
      ),
    ).toBe("count");
    expect(
      nextCreateSlot(
        {
          name: "Gala",
          date: "2027-03-20",
          time: "19:00",
          venueId: null,
          guestCount: 100,
        },
        undefined,
        [],
      ),
    ).toBe("meals");
  });

  it("a dodged optional slot is skipped once, required slots re-ask", () => {
    // time asked last turn, still unset, not changed -> move to place
    expect(
      nextCreateSlot({ name: "Gala", date: "2027-03-20" }, "time", []),
    ).toBe("place");
    // date is required: re-asked even when it was the last question
    expect(nextCreateSlot({ name: "Gala" }, "date", [])).toBe("date");
  });

  it("question text and chips come from the dict", () => {
    expect(createQuestionText("name", { first: true, reask: false, dict })).toBe(
      dict.aiCreateAskWhat,
    );
    expect(createQuestionText("date", { first: false, reask: true, dict })).toBe(
      dict.aiCreateAskDateHint,
    );
    const meals = createQuestionChips("meals", {
      venues: [],
      defaultVenueId: null,
      language: "en",
      dict,
    });
    expect(meals.map((c) => c.value)).toEqual([
      { slot: "meals", value: "two" },
      { slot: "meals", value: "one" },
      { slot: "meals", value: "none" },
    ]);
    const place = createQuestionChips("place", {
      venues: [{ id: "v1", name: "Grand Hall" }],
      defaultVenueId: null,
      language: "en",
      dict,
    });
    expect(place.at(-1)).toEqual({
      label: dict.aiCreateNoHall,
      value: { slot: "place", value: null },
    });
  });

  it("summary formats name, no-hall, approximate count and meals", () => {
    const summary = formatCreateSummary(
      {
        name: "Gala",
        date: "2027-03-20",
        time: "19:00",
        venueId: null,
        guestCount: 100,
        meals: "two",
      },
      [],
      "en",
      dict,
    );
    expect(summary.event).toBe("Gala");
    expect(summary.where).toBe(dict.aiCreateNoHall);
    expect(summary.guests).toBe("~100");
    expect(summary.meals).toBe(dict.aiCreateMealsTwo);
    expect(summary.when).not.toBe("—");
  });
});
