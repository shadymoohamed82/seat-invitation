/**
 * Old events with English-only meals (v1.4).
 *
 * Events created before v1.3.1 can carry a blank Arabic meal name, and
 * the Arabic UI used to fall back to the English name. The read-time
 * repair fills the built-in default ("Meat dish" → طبق لحم; the
 * pre-v2.23 "Meat" → لحوم keys stay in DEFAULT_MEAL_AR for old rows)
 * ONLY where the Arabic field is blank — a host-entered Arabic name is
 * never overwritten, and a meal with no built-in default stays blank
 * (it still falls back to English at display, as before).
 */
import { describe, expect, it } from "vitest";
import { useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import { createEvent, getEvent } from "@/features/events";

await useTempDb();

async function blankMealAr(eventId: string, ar: string[]) {
  await (await getDb()).prepare("UPDATE events SET meal_options_ar = ? WHERE id = ?")
    .run(JSON.stringify(ar), eventId);
}

describe("meal Arabic repair on open", () => {
  it("fills the built-in defaults where the Arabic name is blank", async () => {
    const event = await createEvent({
      name: `Old meals ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    // Simulate a pre-v1.3.1 row: blanks where the Arabic names belong.
    await blankMealAr(event.id, ["", ""]);
    const read = (await getEvent(event.id))!;
    expect(read.mealOptionsAr).toEqual(["طبق لحم", "طبق نباتي"]);
  });

  it("never overwrites a host-entered Arabic name", async () => {
    const event = await createEvent({
      name: `Host meals ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      mealOptions: ["Fish", "Vegetarian"],
      mealOptionsAr: ["سمك", ""],
    });
    // The host's "سمك" is stored; the blank next to it is an old row.
    await blankMealAr(event.id, ["سمك", ""]);
    const read = (await getEvent(event.id))!;
    expect(read.mealOptionsAr).toEqual(["سمك", "نباتي"]);
  });

  it("a meal with no built-in default stays blank", async () => {
    const event = await createEvent({
      name: `Custom meals ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      mealOptions: ["Fish", "Meat"],
      mealOptionsAr: ["", ""],
    });
    await blankMealAr(event.id, ["", ""]);
    const read = (await getEvent(event.id))!;
    expect(read.mealOptionsAr).toEqual(["", "لحوم"]);
  });
});
