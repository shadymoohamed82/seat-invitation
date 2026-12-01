/**
 * Old events with English-only meals (v1.4).
 *
 * Events created before v1.3.1 can carry a blank Arabic meal name, and
 * the Arabic UI used to fall back to the English name. The read-time
 * repair fills the built-in default (Meat → لحوم, Vegetarian → نباتي)
 * ONLY where the Arabic field is blank — a host-entered Arabic name is
 * never overwritten, and a meal with no built-in default stays blank
 * (it still falls back to English at display, as before).
 */
import { describe, expect, it } from "vitest";
import { useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import { createEvent, getEvent } from "@/lib/events";

useTempDb();

function blankMealAr(eventId: string, ar: string[]) {
  getDb()
    .prepare("UPDATE events SET meal_options_ar = ? WHERE id = ?")
    .run(JSON.stringify(ar), eventId);
}

describe("meal Arabic repair on open", () => {
  it("fills the built-in defaults where the Arabic name is blank", () => {
    const event = createEvent({
      name: `Old meals ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    // Simulate a pre-v1.3.1 row: blanks where the Arabic names belong.
    blankMealAr(event.id, ["", ""]);
    const read = getEvent(event.id)!;
    expect(read.mealOptionsAr).toEqual(["لحوم", "نباتي"]);
  });

  it("never overwrites a host-entered Arabic name", () => {
    const event = createEvent({
      name: `Host meals ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      mealOptions: ["Fish", "Vegetarian"],
      mealOptionsAr: ["سمك", ""],
    });
    // The host's "سمك" is stored; the blank next to it is an old row.
    blankMealAr(event.id, ["سمك", ""]);
    const read = getEvent(event.id)!;
    expect(read.mealOptionsAr).toEqual(["سمك", "نباتي"]);
  });

  it("a meal with no built-in default stays blank", () => {
    const event = createEvent({
      name: `Custom meals ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      mealOptions: ["Fish", "Meat"],
      mealOptionsAr: ["", ""],
    });
    blankMealAr(event.id, ["", ""]);
    const read = getEvent(event.id)!;
    expect(read.mealOptionsAr).toEqual(["", "لحوم"]);
  });
});
