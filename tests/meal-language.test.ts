/**
 * Meal language (v2.28 — Shady 2026-12-05: "الانجلش في اختيار
 * بالعربي بتاع الاكل لحوم و نباتي مينفعش يبقى موجود عربي في الانجلش").
 *
 * What was actually found (reproduced on a local production build
 * mirroring the live demo — see REPORT.md §v2.28):
 * - The guest meal CHOICE itself was clean: ConfirmStep renders the
 *   stored English option in EN ("Meat" / "Vegetarian") and the
 *   Arabic name in AR, via mealDisplayName. The leak was elsewhere.
 * - DuplicateForm rendered "Meat (لحوم)" in BOTH languages — Arabic
 *   inside the English review, English inside the Arabic one.
 * - DoorView rendered the guest's stored meal RAW ("Meat" inside
 *   Arabic door copy).
 * - Nothing stopped a host typing Arabic into the English meal-name
 *   field at creation / in Settings — and once stored, EVERY English
 *   surface shows it, because mealDisplayName returns the stored
 *   English name as-is. The guard now lives on the host-side name
 *   fields (mealOptionEnSchema + mealOptionsArSchema); the guest
 *   confirm/change routes deliberately keep the plain schema so a
 *   legacy event whose options already contain Arabic still lets
 *   its guests confirm.
 * - The live demo had drifted (dark-navy theme override + pre-v2.23
 *   short meal names) because resetDemoEvent only restored
 *   guests/seats. The reset now restores the seeded meals and
 *   clears the theme override.
 */
import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { ensureDemoSeeded, resetDemoEvent, DEMO_EVENT_ID } from "@/features/events";
import {
  createEvent,
  getEvent,
  recordGeneralLinkOpen,
  updateEventSettings,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { createHoldRequest, listHoldRequests } from "@/features/guests";
import { mealDisplayName, mealOptionsLine } from "@/lib/i18n";
import {
  hasArabicScript,
  hasLatinLetters,
  mealOptionEnSchema,
  mealOptionsArSchema,
} from "@/lib/sanitize";
import { toDarkTheme } from "@/lib/types";
import { DEFAULT_VENUES } from "@/features/seating";
import { useTempDb } from "./setup";

await useTempDb();

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const LATIN = /[A-Za-z]/;

// The seeded pair, the live demo's pre-v2.23 pair, and a host pair
// with an empty Arabic name ("" = no Arabic name set).
const PAIRS: Array<[string[], string[]]> = [
  [["Meat dish", "Vegetarian dish"], ["طبق لحم", "طبق نباتي"]],
  [["Meat", "Vegetarian"], ["لحوم", "نباتي"]],
  [["Fish", "Chicken"], ["", "دجاج"]],
];

describe("mealDisplayName / mealOptionsLine are language-pure", () => {
  for (const [en, ar] of PAIRS) {
    it(`EN shows English only, AR shows Arabic only — ${en.join(" / ")}`, async () => {
      for (const meal of en) {
        const shownEn = mealDisplayName(en, ar, meal, "en");
        expect(shownEn, `EN meal ${meal}`).not.toMatch(ARABIC);
        const shownAr = mealDisplayName(en, ar, meal, "ar");
        // The Arabic name when set, else the English name as fallback
        // (a host who never entered an Arabic name) — the fallback is
        // a known gap, not a leak this round: it shows only when the
        // host left the Arabic field empty.
        const i = en.indexOf(meal);
        if (ar[i]) expect(shownAr, `AR meal ${meal}`).not.toMatch(LATIN);
      }
      const lineEn = mealOptionsLine(en, ar, "en");
      expect(lineEn, "EN meal line").not.toMatch(ARABIC);
      expect(lineEn).toBe(en.join(" · "));
      const lineAr = mealOptionsLine(en, ar, "ar");
      expect(lineAr).toBe(en.map((m, i) => ar[i] || m).join(" · "));
      // The old duplicate-review rendering, kept as the regression:
      // "Meat (لحوم)" must never come back in either language.
      expect(lineEn).not.toContain("(");
      expect(lineAr).not.toContain("(");
    });
  }
});

describe("meal name script guards (host-side fields)", () => {
  it("the English meal name rejects Arabic script", async () => {
    expect(mealOptionEnSchema.safeParse("Meat dish").success).toBe(true);
    expect(mealOptionEnSchema.safeParse("Meat 2").success).toBe(true);
    expect(mealOptionEnSchema.safeParse("لحوم").success).toBe(false);
    expect(mealOptionEnSchema.safeParse("Meat لحوم").success).toBe(false);
    expect(hasArabicScript("لحوم")).toBe(true);
    expect(hasArabicScript("Meat dish")).toBe(false);
  });

  it("the Arabic meal name rejects Latin letters, allows empty", async () => {
    expect(mealOptionsArSchema.safeParse(["طبق لحم", "طبق نباتي"]).success).toBe(true);
    expect(mealOptionsArSchema.safeParse(["", "دجاج"]).success).toBe(true);
    expect(mealOptionsArSchema.safeParse(["لحوم", "Chicken"]).success).toBe(false);
    expect(hasLatinLetters("طبق لحم")).toBe(false);
    expect(hasLatinLetters("Chicken")).toBe(true);
  });
});

describe("demo reset restores the seeded meals and theme (v2.28)", () => {
  it("drifted meals + a dark theme override are healed; link mode is untouched", async () => {
    await ensureDemoSeeded();
    const db = await getDb();
    // Simulate the live drift: an explore-mode visitor changed the
    // meals and picked a dark theme in Settings; the demo also runs
    // as an open general link on purpose (NOT part of the drift).
    await db
      .prepare(
        `UPDATE events SET meal_options = ?, meal_options_ar = ?, theme_override = ?, link_mode = 'general', general_open = 1 WHERE id = ?`,
      )
      .run(
        JSON.stringify(["Meat", "Vegetarian"]),
        JSON.stringify(["لحوم", "نباتي"]),
        JSON.stringify({
          bg: "#12151F",
          surface: "#1A1E2A",
          ink: "#F2EBD8",
          muted: "#A8AFC4",
          gold: "#D4AF37",
          goldDeep: "#B08D3C",
          burgundy: "#8E2438",
        }),
        DEMO_EVENT_ID,
      );
    const drifted = await getEvent(DEMO_EVENT_ID);
    expect(drifted?.themeOverride).not.toBeNull();
    expect(await resetDemoEvent()).toBe(true);
    const restored = await getEvent(DEMO_EVENT_ID);
    expect(restored?.mealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(restored?.mealOptionsAr).toEqual(["طبق لحم", "طبق نباتي"]);
    expect(restored?.themeOverride).toBeNull();
    // The deliberate demo configuration survives the reset.
    expect(restored?.linkMode).toBe("general");
    expect(restored?.generalOpen).toBe(true);
  });

  it("with the override cleared, the theme toggle visibly changes the demo inside", async () => {
    await ensureDemoSeeded();
    const event = (await getEvent(DEMO_EVENT_ID))!;
    expect(event.themeOverride).toBeNull();
    const venue = DEFAULT_VENUES.find((v) => v.id === event.venueId)!;
    // effectiveTheme with no override returns the venue theme in
    // light mode and toDarkTheme of it in dark mode.
    const light = venue.theme;
    const dark = toDarkTheme(venue.theme);
    // The Grand Hall is light (#FAF6EF): its dark variant is a real
    // dark palette, not a nudge — this is the difference Shady
    // expects from the toggle. (An already-dark venue barely moves
    // by design; dark-theme.test.ts pins that.)
    expect(light.bg).toBe("#FAF6EF");
    expect(dark.bg).not.toBe(light.bg);
  });
});

describe("demo reset restores door mode, PIN, deadline and link opens (DF-79)", () => {
  it("a flipped mode + PIN + deadline + 6 opens + drifted settings are all healed; another event is untouched", async () => {
    await ensureDemoSeeded();
    // A second event, drifted the same way, proves the reset is
    // scoped to the demo.
    const other = await createEvent({
      name: "Other Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    await updateEventSettings(other.id, { doorMode: "name-list", doorPin: "9876" });

    // Simulate the live drift through the real Settings path: an
    // explore-mode visitor flips the door to name-list, sets a PIN,
    // sets a numbers deadline, renames / re-dates / re-modes the
    // demo — and six browsers opened the general link (the live
    // count that stayed 6 across resets).
    //
    // The pending seat-hold request comes FIRST: autoApproveClean
    // (flipped on below) auto-approves a clean pick AT CREATION, so
    // a request made after that flip would never be pending.
    await updateEventSettings(DEMO_EVENT_ID, { pickMode: "approval" });
    const [guest] = await saveGuests(DEMO_EVENT_ID, [{ name: "Waiting Guest", partySize: 1 }]);
    const seat = (await listSeats(DEMO_EVENT_ID))[0]!;
    await createHoldRequest(guest.id, seat.id);
    expect(await listHoldRequests(DEMO_EVENT_ID, "pending")).toHaveLength(1);

    await updateEventSettings(DEMO_EVENT_ID, {
      doorMode: "name-list",
      doorPin: "4321",
      numbersDeadline: "2027-03-01T19:00:00",
      name: "Renamed Dinner",
      date: "2027-04-01T19:00:00",
      seatCap: 50,
      inviteText: "Welcome!",
      customQuestions: ["Any allergies?"],
      autoApproveClean: true,
      deadlineDisposition: "approve-clean",
      approvalExpectation: "We approve every evening",
    });
    // The demo runs as an open general link on purpose — that
    // deliberate configuration is NOT drift and must survive.
    await updateEventSettings(DEMO_EVENT_ID, { linkMode: "general", generalOpen: true });
    for (let i = 0; i < 6; i++) await recordGeneralLinkOpen(DEMO_EVENT_ID);

    const drifted = (await getEvent(DEMO_EVENT_ID))!;
    expect(drifted.doorMode).toBe("name-list");
    expect(drifted.doorPin).not.toBeNull();
    expect(drifted.numbersDeadline).toBe("2027-03-01T19:00:00");
    expect(drifted.generalLinkOpens).toBe(6);
    expect(drifted.pickMode).toBe("approval");
    // Flipping autoApproveClean on does not retro-decide the queue.
    expect(await listHoldRequests(DEMO_EVENT_ID, "pending")).toHaveLength(1);

    expect(await resetDemoEvent()).toBe(true);
    const restored = (await getEvent(DEMO_EVENT_ID))!;
    // The four DF-79 fields.
    expect(restored.doorMode).toBe("qr");
    expect(restored.doorPin).toBeNull();
    expect(restored.numbersDeadline).toBeNull();
    expect(restored.generalLinkOpens).toBe(0);
    // The rest of the seeded settings set.
    expect(restored.name).toBe("Meridian Labs Annual Dinner");
    expect(restored.date).toBe("2027-03-12T19:00:00");
    expect(restored.seatCap).toBeNull();
    expect(restored.mealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(restored.inviteText).toBeNull();
    expect(restored.customQuestions).toEqual([]);
    expect(restored.pickMode).toBe("instant");
    expect(restored.autoApproveClean).toBe(false);
    expect(restored.deadlineDisposition).toBe("decline");
    expect(restored.approvalExpectation).toBeNull();
    // No ghost hold request survives for the deleted guest.
    expect(await listHoldRequests(DEMO_EVENT_ID)).toHaveLength(0);
    // The deliberate demo configuration survives the reset.
    expect(restored.linkMode).toBe("general");
    expect(restored.generalOpen).toBe(true);
    // The other event is untouched.
    const otherAfter = (await getEvent(other.id))!;
    expect(otherAfter.doorMode).toBe("name-list");
    expect(otherAfter.doorPin).not.toBeNull();
  });
});
