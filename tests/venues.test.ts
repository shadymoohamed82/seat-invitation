/**
 * Venue listing tests (v2.4.1, item 4 — root fix part 2).
 *
 * The v2.4 fix removed the "Saved halls" section from the new-event
 * picker, but the full venues array was still passed to the form: the
 * custom hall's name leaked into the RSC flight payload, and the main
 * picker (filter: layout === shape) rendered it as a visible,
 * selectable card. The picker list must be built-ins only.
 */
import { describe, expect, it } from "vitest";
import { createCustomVenue, listBuiltInVenues, listVenues, DEFAULT_VENUES } from "@/features/seating";
import { generateLayout } from "@/features/seating";
import { DEFAULT_HALL_SPEC } from "@/features/seating";
import { useTempDb } from "./setup";

await useTempDb();

describe("listBuiltInVenues (picker list)", () => {
  it("lists only the built-in halls, never a custom venue", async () => {
    const builtIn = await listBuiltInVenues();
    expect(builtIn.length).toBe(DEFAULT_VENUES.length);
    expect(builtIn.every((v) => !v.isCustom)).toBe(true);
  });

  it("excludes a custom venue that listVenues still returns", async () => {
    const custom = await createCustomVenue({
      name: "Picker Leak Hall",
      layout: generateLayout(DEFAULT_HALL_SPEC).tables,
      theme: DEFAULT_VENUES[0].theme,
      photo: null,
    });
    expect(custom.isCustom).toBe(true);
    expect((await listVenues()).some((v) => v.id === custom.id)).toBe(true);
    // The picker list — the data the new-event page hands to the
    // form — must not contain it at all: no card, no RSC payload.
    expect((await listBuiltInVenues()).some((v) => v.id === custom.id)).toBe(false);
    expect((await listBuiltInVenues()).some((v) => v.name === "Picker Leak Hall")).toBe(false);
  });
});
