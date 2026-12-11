/**
 * Platform feel, part 1 (Step 7, integration round, F P1/P3/P5/P7/P10).
 *
 * What this file pins (the rest is browser-verified: the hero, the
 * cards, the stepper, the script preview, the sketch card, the
 * profile zones — see the step's browser script):
 *
 *   - creationSegments (F P5): the guest flow's night-progress
 *     4-segment bar mapped to shape → describe → review → look —
 *     filled before the current step, half on it, empty after; all
 *     four filled on the last step (the InviteFlow storySegments
 *     rule, in creation order).
 *   - HomeEvent.venueId (F P3): the card's mini twin map looks its
 *     layout up by venue id — a seated event carries its venue id,
 *     a seatless event carries null (no map, never a wrong one).
 *   - the new dictionary keys exist in both languages (F P1's four
 *     journey frames + F P10's ceremony line) — language purity
 *     itself is scanned by tests/language-purity.test.ts.
 *
 * Runs on the temp SQLite DB from tests/setup.ts (useTempDb), never
 * on live.
 */
import { afterAll, describe, expect, it } from "vitest";
import { closeDb } from "@/lib/db";
import { useTempDb } from "./setup";
import { createEventWithHostSecret } from "@/lib/events";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import { getOrganizerHome } from "@/app/home/organizer-home";
import {
  creationSegments,
  creationStepIndex,
} from "@/components/new-event/newEventDerived";
import { getDict } from "@/lib/i18n";

await useTempDb();

const PASSWORD = "correct-horse-battery-staple";

describe("creationSegments (F P5 — stepper)", () => {
  it("shape is first: half, then three empty", () => {
    expect(creationStepIndex(1)).toBe(0);
    expect(creationSegments(1)).toEqual(["half", "empty", "empty", "empty"]);
  });

  it("describe is second: one filled, half, two empty", () => {
    expect(creationStepIndex("describe")).toBe(1);
    expect(creationSegments("describe")).toEqual([
      "filled",
      "half",
      "empty",
      "empty",
    ]);
  });

  it("review is third: two filled, half, one empty", () => {
    expect(creationStepIndex("review")).toBe(2);
    expect(creationSegments("review")).toEqual([
      "filled",
      "filled",
      "half",
      "empty",
    ]);
  });

  it("look is last: all four filled (the story-complete rule)", () => {
    expect(creationStepIndex(2)).toBe(3);
    expect(creationSegments(2)).toEqual([
      "filled",
      "filled",
      "filled",
      "filled",
    ]);
  });
});

describe("HomeEvent.venueId (F P3 — mini twin map lookup)", () => {
  it("a seated event carries its venue id; a seatless event carries null", async () => {
    const { account } = await createAccount(
      "step7-venue@example.com",
      PASSWORD,
    );
    const seated = await createEventWithHostSecret({
      name: "S7 Seated Night",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    await claimEvent(seated.event.id, account.id);
    const seatless = await createEventWithHostSecret({
      name: "S7 Seatless Night",
      date: "2027-03-13T19:00:00",
      venueId: null,
    });
    await claimEvent(seatless.event.id, account.id);

    const home = await getOrganizerHome(account.id, "en");
    const seatedCard = home.upcoming.find((e) => e.id === seated.event.id)!;
    const seatlessCard = home.upcoming.find(
      (e) => e.id === seatless.event.id,
    )!;
    expect(seatedCard.venueId).toBe("grand-hall");
    expect(seatedCard.venueName).toBe("The Grand Hall");
    expect(seatlessCard.venueId).toBeNull();
    expect(seatlessCard.venueName).toBeNull();
  });

  afterAll(async () => {
    await closeDb();
  });
});

describe("Step 7 dictionary keys", () => {
  it("the four journey frames + the ceremony line exist in both languages", () => {
    for (const lang of ["en", "ar"] as const) {
      const dict = getDict(lang);
      expect(dict.homeJourneyInvite.length).toBeGreaterThan(0);
      expect(dict.homeJourneyHall.length).toBeGreaterThan(0);
      expect(dict.homeJourneyConfirm.length).toBeGreaterThan(0);
      expect(dict.homeJourneyCard.length).toBeGreaterThan(0);
      expect(dict.homeSignedOutCeremony.length).toBeGreaterThan(0);
    }
    // The frames are labels, not sentences — the four together
    // name the guest journey the demo hero shows.
    expect(getDict("en").homeJourneyInvite).toBe("Invitation");
    expect(getDict("en").homeJourneyCard).toBe("Entry card");
    expect(getDict("ar").homeJourneyInvite).toBe("الدعوة");
    expect(getDict("ar").homeJourneyCard).toBe("بطاقة الدخول");
  });
});
