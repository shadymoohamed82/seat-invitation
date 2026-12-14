/**
 * R2-6 AI audit — AI event creation wedding defaults must match
 * the R2-8 preset (new-event-presets.ts): invitation + RSVP only,
 * ONE general link for all guests, name-list door (confirmation only, no QR — persona-true default design3; QR opt-in), hall/seating/meals
 * explicit opt-in, never forced. Explicit host choices still win.
 * Gold-tap creation and secret-never-in-chat are unchanged (the
 * proposal carries no secret; assembly writes nothing).
 */
import { describe, expect, it } from "vitest";
import { useTempDb } from "../setup";
import {
  assembleCreateProposal,
  missingCreateSlots,
  proposalToCreateInput,
} from "@/features/ai";
import { EVENT_TYPE_PRESETS } from "@/lib/shared/new-event-presets";
import type { Venue } from "@/lib/types";

await useTempDb();

const VENUES = [
  { id: "grand-hall", name: "The Grand Hall", layout: "round", capacity: 200 },
] as unknown as Venue[];

// A future date relative to the suite clock (2026-12-13 round).
const BASE = {
  name: "Sara and Omar",
  date: "2027-03-20",
  guestCount: 150,
  eventType: "wedding" as const,
};

describe("AI wedding proposal defaults (R2-8 preset)", () => {
  it("preset is the source: general link, no hall, no meals, name-list", () => {
    expect(EVENT_TYPE_PRESETS.wedding).toMatchObject({
      hall: false,
      meals: false,
      linkMode: "general",
      doorMode: "name-list",
    });
  });

  it("wedding with no hall/meals/link given assembles — nothing forced", async () => {
    const assembled = await assembleCreateProposal({ ...BASE }, { venues: VENUES });
    expect(assembled.ok).toBe(true);
    if (!assembled.ok) return;
    const p = assembled.proposal;
    expect(p.eventType).toBe("wedding");
    expect(p.linkMode).toBe("general"); // one link for all guests
    expect(p.venueId).toBeNull(); // no hall forced
    expect(p.seating).toBeNull(); // seating opt-in only
    expect(p.seatingOff).toBe(true);
    expect(p.meals).toBe("none"); // meals opt-in only
    expect(p.mealNames).toEqual([]);
    expect(p.doorMode).toBe("name-list"); // confirmation only; QR is opt-in
    // Create input carries the same truth to the gold-tap route.
    const input = proposalToCreateInput(p);
    expect(input.linkMode).toBe("general");
    expect(input.venueId).toBeUndefined();
    expect(input.mealOptions).toEqual([]);
    expect(input.seatingOff).toBe(true);
  });

  it("place and meals are not missing slots for a wedding", () => {
    expect(missingCreateSlots({ ...BASE })).toEqual([]);
    expect(missingCreateSlots({ eventType: "wedding" })).toEqual(["name", "date", "count"]);
  });

  it("explicit couple choices win: hall + seating on + private links + meals", async () => {
    const assembled = await assembleCreateProposal(
      {
        ...BASE,
        venueId: "grand-hall",
        seatingOff: false,
        linkMode: "private",
        meals: "two",
      },
      { venues: VENUES },
    );
    expect(assembled.ok).toBe(true);
    if (!assembled.ok) return;
    expect(assembled.proposal.venueId).toBe("grand-hall");
    expect(assembled.proposal.seating).not.toBeNull();
    expect(assembled.proposal.linkMode).toBe("private");
    expect(assembled.proposal.meals).toBe("two");
  });

  it("hall chosen but seating not opted into stays seating-off", async () => {
    const assembled = await assembleCreateProposal(
      { ...BASE, venueId: "grand-hall" },
      { venues: VENUES },
    );
    expect(assembled.ok).toBe(true);
    if (!assembled.ok) return;
    expect(assembled.proposal.seating).toBeNull();
    expect(assembled.proposal.seatingOff).toBe(true);
  });

  it("annual dinner defaults are unchanged (hall still required)", async () => {
    const assembled = await assembleCreateProposal(
      { name: "Annual Dinner", date: "2027-03-20", guestCount: 100 },
      { venues: VENUES },
    );
    expect(assembled.ok).toBe(false);
    if (!assembled.ok) expect(assembled.field).toBe("place");
    expect(missingCreateSlots({ eventType: "annual-dinner" })).toContain("place");
  });

  it("proposal carries no secret and no host link (secret never in chat)", async () => {
    const assembled = await assembleCreateProposal({ ...BASE }, { venues: VENUES });
    expect(assembled.ok).toBe(true);
    if (!assembled.ok) return;
    const wire = JSON.stringify(assembled.proposal);
    expect(wire).not.toMatch(/hostSecret|secret|\?host=/i);
  });
});
