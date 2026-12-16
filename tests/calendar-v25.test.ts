/**
 * Calendar times (v2.5, A5): the event date is Cairo wall time, so
 * the .ics and the Google link must carry the UTC instant it names —
 * 7pm in March (EET, UTC+2) is 17:00Z, 7pm in July (EEST, UTC+3) is
 * 16:00Z. Before this fix both said 19:00Z — 10pm Cairo.
 */
import { describe, expect, it } from "vitest";
import { buildIcs, googleCalendarUrl, wallTimeToUtcIso } from "@/lib/calendar";
import { getDict } from "@/lib/i18n";
import type { Event, Guest } from "@/lib/types";

const event = (date: string): Event => ({
  id: "e1",
  name: "Annual Dinner",
  date,
  venueId: "grand-hall",
  linkMode: "private",
  generalOpen: true,
  seatCap: null,
  mealOptions: ["Meat"],
  mealOptionsAr: ["لحوم"],
  inviteText: null,
  themeOverride: null,
  customQuestions: [],
  doorPin: null,
  status: "active",
  createdAt: "2026-12-02T00:00:00.000Z",
  numbersDeadline: null,
  pickMode: "instant",
  approvalExpectation: null,
  generalLinkOpens: 0,
  autoApproveClean: false,
  deadlineDisposition: "decline",
  // DOOR's required field (full-team round, Phase 2, door mode):
  // the default — this fixture is a plain event, QR at the door.
  doorMode: "qr",
  ownerAccountId: null,
  // Phase 3 (M1): the preset label — null, this fixture is an
  // unspecified (pre-modularity) event.
  eventType: null, walkinPolicy: "host-decides" as const, hallSections: null,
});

const guest: Guest = {
  id: "g1",
  eventId: "e1",
  name: "Ahmed",
  partySize: 1,
  token: "t",
  entryCode: "QW-XR95-PP",
  status: "CONFIRMED",
  meal: "Meat",
  note: null,
  mode: "choose",
  isVip: false,
  // Living Demo (020): a plain fixture guest is not a sample.
  isSample: false, isWalkin: false, waitlistAt: null,
  source: "private",
  approved: true,
  reminderSentAt: null, inviteSentAt: null, linkOpenedAt: null, linkOpenCount: 0, reminderCount: 0,
  checkedInAt: null,
  createdAt: "2026-12-02T00:00:00.000Z",
  phone: null,
  group: null,
  answers: null,
  accessRequest: null,
  sectionId: null,
};

describe("wallTimeToUtcIso", () => {
  it("7pm in March is 17:00Z (EET, UTC+2)", async () => {
    expect(wallTimeToUtcIso("2027-03-12T19:00:00", "Africa/Cairo")).toBe(
      "2027-03-12T17:00:00.000Z",
    );
  });

  it("7pm in July is 16:00Z (EEST, UTC+3)", async () => {
    expect(wallTimeToUtcIso("2027-07-12T19:00:00", "Africa/Cairo")).toBe(
      "2027-07-12T16:00:00.000Z",
    );
  });
});

describe("buildIcs / googleCalendarUrl", () => {
  it("the .ics starts at 17:00Z for a 7pm March dinner", async () => {
    const ics = buildIcs(event("2027-03-12T19:00:00"), undefined, guest, "T-01 · 1", "en", getDict("en"));
    expect(ics).toContain("DTSTART:20270312T170000Z");
    expect(ics).toContain("DTEND:20270312T200000Z");
    expect(ics).not.toContain("DTSTART:20270312T190000Z");
  });

  it("the Google link carries the same UTC instant", async () => {
    const url = googleCalendarUrl(event("2027-03-12T19:00:00"), undefined, guest, "T-01 · 1", "en", getDict("en"));
    expect(url).toContain("20270312T170000Z");
  });
});
