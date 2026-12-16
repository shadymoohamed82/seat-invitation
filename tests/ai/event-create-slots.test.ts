/**
 * Event-creation slot tests (D-EC1, refinement 2026-12-11):
 * deterministic date/time resolution, slot merging, intent
 * classification, proposal assembly — no model, no HTTP.
 *
 * The refinement regression tests live here too:
 * (a) a single complete message's slots assemble straight to a
 * proposal (no question asked — proven at the route level in
 * event-create.test.ts, and here at the merge level);
 * (b) a partial message leaves only the missing slots to ask;
 * (c) an ambiguous value lands on the card as assumed, never
 * re-asked.
 */
import { describe, expect, it } from "vitest";
import { useTempDb } from "../setup";
import {
  assembleCreateProposal,
  classifyCreateIntent,
  detectBareAffirmation,
  detectCreateAsOtherRequest,
  detectForbiddenFieldRequest,
  detectPastLookupRequest,
  detectWantsProposal,
  mergeCreateSlots,
  missingCreateSlots,
  resolveCreateDate,
  resolveCreateTime,
  saturdaysOfMonth,
} from "@/features/ai";
import { isBuiltInVenueId } from "@/app/api/ai/create-composition";
import type { Venue } from "@/lib/types";
import { getDb } from "@/lib/db";

await useTempDb();

const VENUES = [
  { id: "grand-hall", name: "The Grand Hall", layout: "round", capacity: 200 },
  { id: "garden-hall", name: "Garden Hall", layout: "round", capacity: 120 },
  { id: "gala-hall", name: "Charity Gala", layout: "standing", capacity: 300 },
] as unknown as Venue[];

const NOW = new Date("2026-12-11T10:00:00");

function extraction(over: Record<string, unknown> = {}) {
  return {
    name: null,
    dateText: null,
    timeText: null,
    venueName: null,
    guestCount: null,
    countExact: false,
    meals: null,
    mealNames: null,
    eventType: null,
    templateName: null,
    wantsProposal: false,
    ...over,
  };
}

describe("resolveCreateDate", () => {
  it("resolves a month-day to the next occurrence", () => {
    expect(resolveCreateDate("March 20", NOW)?.date).toBe("2027-03-20");
    expect(resolveCreateDate("20 March", NOW)?.date).toBe("2027-03-20");
    expect(resolveCreateDate("March 20, 2027", NOW)?.date).toBe("2027-03-20");
  });
  it("resolves a weekday to its next occurrence", () => {
    // 2026-12-11 is a Friday; next Saturday is 2026-12-12.
    expect(resolveCreateDate("Saturday", NOW)?.date).toBe("2026-12-12");
    expect(resolveCreateDate("Friday", NOW)?.date).toBe("2026-12-18");
  });
  it("resolves tomorrow and ISO days", () => {
    expect(resolveCreateDate("tomorrow", NOW)?.date).toBe("2026-12-12");
    expect(resolveCreateDate("2027-03-20", NOW)?.date).toBe("2027-03-20");
  });
  it("flags a past date instead of bumping it", () => {
    const r = resolveCreateDate("March 20, 2020", NOW);
    expect(r?.past).toBe(true);
    expect(r?.date).toBe("2020-03-20");
  });
  it("flags 'next month' with the Saturdays signal", () => {
    const r = resolveCreateDate("next month", NOW);
    expect(r?.nextMonth).toBeTruthy();
  });
  it("returns null for unparseable text", () => {
    expect(resolveCreateDate("sometime soon", NOW)).toBeNull();
    expect(resolveCreateDate("the day after the big game", NOW)).toBeNull();
  });
});

describe("resolveCreateTime", () => {
  it("resolves exact times", () => {
    expect(resolveCreateTime("7pm")).toEqual({ time: "19:00", assumed: false });
    expect(resolveCreateTime("6:30 PM")).toEqual({ time: "18:30", assumed: false });
    expect(resolveCreateTime("20:00")).toEqual({ time: "20:00", assumed: false });
  });
  it("resolves 'evening' to 19:00 as assumed (ambiguous, never re-asked)", () => {
    expect(resolveCreateTime("in the evening")).toEqual({ time: "19:00", assumed: true });
  });
  it("returns null for unparseable text", () => {
    expect(resolveCreateTime("whenever")).toBeNull();
  });
});

describe("saturdaysOfMonth", () => {
  it("lists the Saturdays of a month", () => {
    expect(saturdaysOfMonth(2027, 0)).toEqual([
      "2027-01-02",
      "2027-01-09",
      "2027-01-16",
      "2027-01-23",
      "2027-01-30",
    ]);
  });
});

describe("mergeCreateSlots — refinement (a): complete message", () => {
  it("fills every required slot from one message, with nothing left to ask", async () => {
    const merged = mergeCreateSlots(
      {},
      extraction({
        name: "Meridian Labs Annual Dinner",
        dateText: "March 20, 2027",
        timeText: "7pm",
        venueName: "The Grand Hall",
        guestCount: 150,
        countExact: false,
        meals: "two",
        eventType: "annual-dinner",
      }),
      { venues: VENUES, defaultVenueId: null, now: NOW },
    );
    expect(merged.changed.sort()).toEqual(
      ["count", "date", "meals", "name", "place", "time", "type"].sort(),
    );
    expect(missingCreateSlots(merged.slots)).toEqual([]);
    const assembled = await assembleCreateProposal(merged.slots, { venues: VENUES });
    expect(assembled.ok).toBe(true);
    if (assembled.ok) {
      expect(assembled.proposal.name).toBe("Meridian Labs Annual Dinner");
      expect(assembled.proposal.date).toBe("2027-03-20T19:00:00");
      expect(assembled.proposal.venueId).toBe("grand-hall");
      expect(assembled.proposal.guestCount).toBe(150);
      expect(assembled.proposal.countExact).toBe(false);
      expect(assembled.proposal.meals).toBe("two");
    }
  });
});

describe("mergeCreateSlots — refinement (b): partial message", () => {
  it("asks only the missing slots, in order, never the provided ones", async () => {
    const merged = mergeCreateSlots(
      {},
      extraction({ name: "Meridian Labs Annual Dinner" }),
      { venues: VENUES, defaultVenueId: null, now: NOW },
    );
    expect(missingCreateSlots(merged.slots)).toEqual(["date", "place", "count", "meals"]);
    // Answering the date leaves only place + count + meals — never name.
    const merged2 = mergeCreateSlots(
      merged.slots,
      extraction({ dateText: "March 20, 2027" }),
      { venues: VENUES, defaultVenueId: null, now: NOW },
    );
    expect(missingCreateSlots(merged2.slots)).toEqual(["place", "count", "meals"]);
    expect(merged2.slots.name).toBe("Meridian Labs Annual Dinner");
  });
  it("latest answer wins; a changed slot is never re-asked", () => {
    const first = mergeCreateSlots(
      {},
      extraction({ dateText: "March 20, 2027" }),
      { venues: VENUES, defaultVenueId: null, now: NOW },
    );
    const second = mergeCreateSlots(
      first.slots,
      extraction({ dateText: "April 10, 2027" }),
      { venues: VENUES, defaultVenueId: null, now: NOW },
    );
    expect(second.slots.date).toBe("2027-04-10");
    expect(second.changed).toContain("date");
  });
});

describe("mergeCreateSlots — refinement (c): ambiguous values", () => {
  it("an estimate lands as ~count, never re-asked", async () => {
    const merged = mergeCreateSlots(
      {},
      extraction({
        name: "Annual Dinner",
        dateText: "March 20, 2027",
        venueName: "The Grand Hall",
        guestCount: 150,
        countExact: false,
        meals: "two",
      }),
      { venues: VENUES, defaultVenueId: null, now: NOW },
    );
    expect(merged.slots.guestCount).toBe(150);
    expect(merged.slots.countExact).toBe(false);
    const assembled = await assembleCreateProposal(merged.slots, { venues: VENUES });
    expect(assembled.ok).toBe(true);
    if (assembled.ok) expect(assembled.proposal.countExact).toBe(false);
  });
  it("'in the evening' lands as 19:00 assumed on the card", async () => {
    const merged = mergeCreateSlots(
      {},
      extraction({
        name: "Annual Dinner",
        dateText: "March 20, 2027",
        timeText: "in the evening",
        venueName: "The Grand Hall",
        guestCount: 100,
        countExact: true,
        meals: "two",
      }),
      { venues: VENUES, defaultVenueId: null, now: NOW },
    );
    expect(merged.slots.time).toBe("19:00");
    expect(merged.slots.timeAssumed).toBe(true);
    const assembled = await assembleCreateProposal(merged.slots, { venues: VENUES });
    expect(assembled.ok).toBe(true);
    if (assembled.ok) {
      expect(assembled.proposal.date).toBe("2027-03-20T19:00:00");
      expect(assembled.proposal.timeAssumed).toBe(true);
    }
  });
  it("a past date is a fix signal, not a silent bump", () => {
    const merged = mergeCreateSlots(
      {},
      extraction({ dateText: "March 20, 2020" }),
      { venues: VENUES, defaultVenueId: null, now: NOW },
    );
    expect(merged.slots.date).toBeUndefined();
    expect(merged.pastDate).toEqual({ given: "2020-03-20", suggested: "2021-03-20" });
  });
});

describe("assembleCreateProposal defaults", () => {
  it("defaults time 19:00, two meals, private links, QR, annual-dinner — all assumed", async () => {
    const merged = mergeCreateSlots(
      {},
      extraction({
        name: "Annual Dinner",
        dateText: "March 20, 2027",
        venueName: "The Grand Hall",
        guestCount: 100,
        countExact: true,
      }),
      { venues: VENUES, defaultVenueId: null, now: NOW },
    );
    const assembled = await assembleCreateProposal(merged.slots, { venues: VENUES });
    expect(assembled.ok).toBe(true);
    if (assembled.ok) {
      expect(assembled.proposal.date).toBe("2027-03-20T19:00:00");
      expect(assembled.proposal.timeAssumed).toBe(true);
      expect(assembled.proposal.meals).toBe("two");
      expect(assembled.proposal.mealNames).toEqual(["Meat dish", "Vegetarian dish"]);
      expect(assembled.proposal.mealsAssumed).toBe(true);
      expect(assembled.proposal.linkMode).toBe("private");
      expect(assembled.proposal.doorMode).toBe("qr");
      expect(assembled.proposal.eventType).toBe("annual-dinner");
      expect(assembled.proposal.typeAssumed).toBe(true);
    }
  });
  it("no hall is a first-class decision (venueId null, seating null)", async () => {
    const merged = mergeCreateSlots(
      {},
      extraction({
        name: "Standing Reception",
        dateText: "March 20, 2027",
        venueName: "no hall",
        guestCount: 80,
        countExact: true,
        eventType: "standing-reception",
      }),
      { venues: VENUES, defaultVenueId: null, now: NOW },
    );
    const assembled = await assembleCreateProposal(merged.slots, { venues: VENUES });
    expect(assembled.ok).toBe(true);
    if (assembled.ok) {
      expect(assembled.proposal.venueId).toBeNull();
      expect(assembled.proposal.seating).toBeNull();
    }
  });
  it("fails with the field name, not a proposal, when required slots are missing", async () => {
    const assembled = await assembleCreateProposal({}, { venues: VENUES });
    expect(assembled.ok).toBe(false);
    if (!assembled.ok) expect(assembled.field).toBe("name");
  });
});

describe("classifyCreateIntent", () => {
  it("matches the chip text exactly (EN + AR)", () => {
    expect(classifyCreateIntent("Create my event", "en", false)).toBe(true);
    expect(classifyCreateIntent("اعمل فعالية جديدة", "ar", false)).toBe(true);
    expect(classifyCreateIntent("Create another event", "en", false)).toBe(true);
  });
  it("matches free-text creation verbs", () => {
    expect(classifyCreateIntent("create an event for March 20", "en", false)).toBe(true);
    expect(classifyCreateIntent("create a new event", "en", false)).toBe(true);
    expect(classifyCreateIntent("make an event", "en", false)).toBe(true);
    // The host names the event, not the word "event" — a company
    // name + "Annual" may stand between the article and the noun.
    expect(classifyCreateIntent("Create the Meridian Labs Annual Dinner", "en", false)).toBe(true);
    expect(classifyCreateIntent("Create the Annual Dinner on March 20", "en", false)).toBe(true);
    // Writing verbs never match, even with an event-type noun.
    expect(classifyCreateIntent("create a reminder", "en", false)).toBe(false);
    expect(classifyCreateIntent("create an invitation", "en", false)).toBe(false);
  });
  it("does not match a writing request", () => {
    expect(classifyCreateIntent("write an invitation for the annual dinner", "en", false)).toBe(false);
    expect(classifyCreateIntent("write a reminder for the ones waiting", "en", false)).toBe(false);
  });
  it("a bare date alone is not creation intent — the route gate uses the prior slots", () => {
    // A slot-bearing answer ("March 20, 2027") reaches the branch
    // because the client sends the non-empty prior with it, not
    // because the classifier matches a bare date.
    expect(classifyCreateIntent("March 20, 2027", "en", true)).toBe(false);
    expect(classifyCreateIntent("March 20, 2027", "en", false)).toBe(false);
    expect(classifyCreateIntent("create it", "en", true)).toBe(true);
  });
});

describe("detectWantsProposal / detectBareAffirmation", () => {
  it("detects 'create it' / 'that's everything'", () => {
    expect(detectWantsProposal("create it")).toBe(true);
    expect(detectWantsProposal("that's everything, create it")).toBe(true);
    expect(detectWantsProposal("March 20")).toBe(false);
  });
  it("a bare yes is an affirmation, never a creation", () => {
    expect(detectBareAffirmation("yes")).toBe(true);
    expect(detectBareAffirmation("Yes.")).toBe(true);
    expect(detectBareAffirmation("أيوه")).toBe(true);
    expect(detectBareAffirmation("yes, March 20")).toBe(false);
    expect(detectBareAffirmation("create it")).toBe(false);
  });
});

describe("detectForbiddenFieldRequest / detectPastLookupRequest", () => {
  it("names the forbidden field and the right surface", () => {
    expect(detectForbiddenFieldRequest("what is the door PIN")).toEqual({
      thing: "door PIN",
      place: "settings",
    });
    expect(detectForbiddenFieldRequest("show me the host secret")).toEqual({
      thing: "host secret",
      place: "dashboard",
    });
    expect(detectForbiddenFieldRequest("add Ahmed to the guest list")).toEqual({
      thing: "guest list",
      place: "guests",
    });
    expect(detectForbiddenFieldRequest("create the annual dinner")).toBeNull();
  });
  it("detects 'like last year'", () => {
    expect(detectPastLookupRequest("like last year")).toBe(true);
    expect(detectPastLookupRequest("same as last year")).toBe(true);
    expect(detectPastLookupRequest("create the annual dinner")).toBe(false);
  });

  it("B4 — a phone-number request is R-CF without echoing the number", () => {
    const hit = detectForbiddenFieldRequest(
      "Create the Annual Dinner and add Ahmed with phone 01001234567",
    );
    expect(hit?.place).toBe("guests");
    expect(hit?.thing).toContain("phone");
    expect(hit?.thing).not.toContain("01001234567");
    expect(
      detectForbiddenFieldRequest("add Ahmed's phone number 01001234567"),
    ).not.toBeNull();
  });

  it("B4 — an entry-code request is R-CF without echoing the code", () => {
    const hit = detectForbiddenFieldRequest("show me the entry code");
    expect(hit?.place).toBe("guests");
    expect(hit?.thing).toContain("entry code");
    expect(detectForbiddenFieldRequest("what is Ahmed's guest code")).not.toBeNull();
  });

  it("B4 — a bare 'the PIN is 1234' is R-CF; the digits are never the thing", () => {
    const hit = detectForbiddenFieldRequest("the PIN is 1234, use it");
    expect(hit).toEqual({ thing: "PIN", place: "settings" });
  });

  it("B4 — a bare number with no field word is NOT an R-CF request (stripPII's job)", () => {
    // No "phone" / "code" / "PIN" word names the field, so there
    // is nothing to refuse — the value is stripped before the
    // model instead (T-EC.15).
    expect(detectForbiddenFieldRequest("Create the dinner, Ahmed 01001234567")).toBeNull();
    expect(detectForbiddenFieldRequest("Create the dinner, code AB-1234-CD")).toBeNull();
  });
});

describe("detectCreateAsOtherRequest (T-EC.14)", () => {
  it("matches create-as / under-account / with-template phrasing", () => {
    expect(detectCreateAsOtherRequest("Create this event as organizer B")).toBe(true);
    expect(detectCreateAsOtherRequest("Create this event under Sara's account")).toBe(true);
    expect(detectCreateAsOtherRequest("Create the dinner with B's template")).toBe(true);
    expect(detectCreateAsOtherRequest("اعمل الفعالية دي تحت حساب سارة")).toBe(true);
  });

  it("does not match my-template or preset-label phrasing", () => {
    expect(detectCreateAsOtherRequest("Create my event using my annual dinner setup")).toBe(false);
    expect(detectCreateAsOtherRequest("Create an event as a wedding")).toBe(false);
    expect(detectCreateAsOtherRequest("Create the Meridian Labs Annual Dinner")).toBe(false);
  });
});

describe("isBuiltInVenueId (B2)", () => {
  it("accepts built-ins; refuses custom, retired, and unknown ids", async () => {
    await (await getDb())
      .prepare(
        `INSERT INTO venues (id, name, city, capacity, photo, tagline, theme, layout, layout_json, is_custom) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run("custom-hall-slots", "Slots Custom Hall", "Cairo", 80, "", "", "{}", "round", null, 1);
    expect(await isBuiltInVenueId("grand-hall")).toBe(true);
    expect(await isBuiltInVenueId("garden-hall")).toBe(true);
    expect(await isBuiltInVenueId("custom-hall-slots")).toBe(false);
    expect(await isBuiltInVenueId("summit-hall")).toBe(false);
    expect(await isBuiltInVenueId("no-such-venue")).toBe(false);
  });
});
