import { describe, expect, it } from "vitest";
import { eventLifecycleState } from "@/lib/shared/event-lifecycle-state";

const WEDDING = "2027-06-18T20:00:00+03:00";
const at = (iso: string) => new Date(iso);

describe("event lifecycle state (slice G month-later audit)", () => {
  it("before the day: upcoming, everything open, every persona", () => {
    for (const eventType of ["wedding", "birthday", "conference", null]) {
      const s = eventLifecycleState({
        date: WEDDING, eventType, now: at("2027-06-01T12:00:00+03:00"),
      });
      expect(s.phase).toBe("upcoming");
      expect(s.repliesOpen && s.viewOpen && s.doorOpen).toBe(true);
    }
  });

  it("the night and the morning after: today, replies+door still open", () => {
    const s = eventLifecycleState({
      date: WEDDING, eventType: "birthday",
      now: at("2027-06-19T09:00:00+03:00"),
    });
    expect(s.phase).toBe("today");
    expect(s.repliesOpen).toBe(true);
    expect(s.doorOpen).toBe(true);
  });

  it("a month later: thank-you window ends, replies closed, view open", () => {
    const birthday = eventLifecycleState({
      date: WEDDING, eventType: "birthday",
      now: at("2027-07-10T12:00:00+03:00"),
    });
    expect(birthday.phase).toBe("thank-you");
    expect(birthday.repliesOpen).toBe(false);
    expect(birthday.viewOpen).toBe(true);
    expect(birthday.doorOpen).toBe(false);
  });

  it("wedding a year later: keepsake, view never closes", () => {
    const s = eventLifecycleState({
      date: WEDDING, eventType: "wedding",
      now: at("2028-06-18T12:00:00+03:00"),
    });
    expect(s.phase).toBe("keepsake");
    expect(s.viewOpen).toBe(true);
    expect(s.viewClosesAt).toBeNull();
    expect(s.repliesOpen).toBe(false);
  });

  it("conference at +31 days: closed; family at +366 days: closed", () => {
    expect(eventLifecycleState({
      date: WEDDING, eventType: "conference",
      now: at("2027-07-20T12:00:00+03:00"),
    }).phase).toBe("closed");
    expect(eventLifecycleState({
      date: WEDDING, eventType: "graduation",
      now: at("2028-06-20T12:00:00+03:00"),
    }).phase).toBe("closed");
  });

  it("family at +6 months: look-back (view open, replies closed)", () => {
    const s = eventLifecycleState({
      date: WEDDING, eventType: "baby-shower",
      now: at("2027-12-18T12:00:00+03:00"),
    });
    expect(s.phase).toBe("look-back");
    expect(s.viewOpen).toBe(true);
    expect(s.repliesOpen).toBe(false);
  });

  it("host-controlled type a year later: host decides, view stays", () => {
    const s = eventLifecycleState({
      date: WEDDING, eventType: "reception",
      now: at("2028-06-18T12:00:00+03:00"),
    });
    expect(s.phase).toBe("host-controlled");
    expect(s.viewOpen).toBe(true);
  });

  it("cancelled wins over every date phase", () => {
    const s = eventLifecycleState({
      date: WEDDING, eventType: "wedding", cancelled: true,
      now: at("2027-06-01T12:00:00+03:00"),
    });
    expect(s.phase).toBe("cancelled");
    expect(s.repliesOpen || s.viewOpen || s.doorOpen).toBe(false);
  });

  it("bad stored date fails toward the live night", () => {
    const s = eventLifecycleState({
      date: "not-a-date", eventType: "conference",
      now: at("2027-06-01T12:00:00+03:00"),
    });
    expect(s.phase).toBe("upcoming");
    expect(s.repliesOpen && s.viewOpen).toBe(true);
  });
});
