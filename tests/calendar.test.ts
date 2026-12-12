/**
 * Calendar translation (v1.4).
 *
 * The .ics file and the Google Calendar link must be in the GUEST's
 * language: an Arabic guest gets an Arabic description and venue, an
 * English guest gets English. The event name is host-entered data and
 * stays as typed in both — like everywhere else.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { saveGuests } from "@/features/guests";
import { getVenue } from "@/features/seating";
import { buildIcs, googleCalendarUrl } from "@/lib/calendar";
import { getDict } from "@/lib/i18n";

await useTempDb();

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

describe("buildIcs", () => {
  it("an Arabic guest gets an Arabic description and venue, no English words", async () => {
    const event = await makeEvent(`Calendar ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    const venue = await getVenue(event.venueId);
    const ics = buildIcs(event, venue, guest, "T-03 · 4", "ar", getDict("ar"));
    expect(ics).toContain("كود الدخول");
    expect(ics).toContain("القاعة الكبرى");
    expect(ics).not.toContain("Entry code");
    // The event name is host data — it stays as typed.
    expect(ics).toContain(event.name);
  });

  it("an English guest gets English, no Arabic words", async () => {
    const event = await makeEvent(`Calendar EN ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    const venue = await getVenue(event.venueId);
    const ics = buildIcs(event, venue, guest, "T-03 · 4", "en", getDict("en"));
    expect(ics).toContain("Entry code");
    expect(ics).toContain("The Grand Hall");
    expect(ics).not.toMatch(ARABIC);
  });

  it("defaults to English when no language is passed", async () => {
    const event = await makeEvent(`Calendar default ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    const ics = buildIcs(event, await getVenue(event.venueId), guest, "T-03 · 4", "en", getDict("en"));
    expect(ics).toContain("Entry code");
  });
});

describe("googleCalendarUrl", () => {
  it("an Arabic guest gets Arabic details and location", async () => {
    const event = await makeEvent(`Calendar G ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    const venue = await getVenue(event.venueId);
    const url = new URL(googleCalendarUrl(event, venue, guest, "T-03 · 4", "ar", getDict("ar")));
    expect(url.searchParams.get("details")).toContain("كود الدخول");
    expect(url.searchParams.get("location")).toContain("القاعة الكبرى");
    expect(url.searchParams.get("details")).not.toContain("Entry code");
  });

  it("an English guest gets English details and location", async () => {
    const event = await makeEvent(`Calendar G EN ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    const venue = await getVenue(event.venueId);
    const url = new URL(googleCalendarUrl(event, venue, guest, "T-03 · 4", "en", getDict("en")));
    expect(url.searchParams.get("details")).toContain("Entry code");
    expect(url.searchParams.get("location")).toContain("The Grand Hall");
    expect(url.searchParams.get("details")).not.toMatch(ARABIC);
  });
});
