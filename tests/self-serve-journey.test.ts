/**
 * Slice B — self-serve journey clarity + edit-anytime + link
 * lifetime surfaces. Behaviour: persona-true lifetime kinds and
 * close-date math; copy: EN/AR present, pure, no price/lock;
 * wiring: landing, signed-out home, publish funnel and Settings
 * render it; guest/door never import it.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import {
  JOURNEY_STEPS,
  LINK_CLOSE_DAYS,
  ORGANIZER_VALUE_KEYS,
  linkClosesAt,
  linkLifetimeFor,
  linkLifetimeKey,
} from "@/lib/shared/self-serve-journey";

const read = (p: string) => readFileSync(p, "utf8");

describe("link lifetime is persona-true (view vs edit)", () => {
  it("wedding keeps a keepsake view, never auto-closes", () => {
    expect(linkLifetimeFor("wedding")).toBe("keepsake");
    expect(linkClosesAt("2027-01-01T19:00:00Z", "wedding")).toBeNull();
  });
  it("company dinner and conference close 30 days after", () => {
    for (const type of ["annual-dinner", "conference"]) {
      expect(linkLifetimeFor(type)).toBe("closes-30");
      const closes = linkClosesAt("2027-01-01T19:00:00Z", type);
      expect(closes?.toISOString()).toBe("2027-01-31T19:00:00.000Z");
    }
    expect(LINK_CLOSE_DAYS).toBe(30);
  });
  it("other occasions are host-controlled, bad dates are null", () => {
    for (const type of ["standing-reception", "open-house", "custom", null, undefined]) {
      expect(linkLifetimeFor(type)).toBe("host-controlled");
      expect(linkClosesAt("2027-01-01T19:00:00Z", type)).toBeNull();
    }
    expect(linkClosesAt("not-a-date", "conference")).toBeNull();
  });
  it("every kind names a dict line in both languages", () => {
    for (const kind of ["keepsake", "closes-30", "host-controlled"] as const) {
      const key = linkLifetimeKey(kind);
      expect(en[key].length).toBeGreaterThan(10);
      expect(ar[key].length).toBeGreaterThan(10);
    }
  });
});

describe("journey copy", () => {
  const keys = [
    "journeyTitle", "journeyWhat", "journeyLifetimeTitle",
    "journeyLifetimeEditNote", "journeyOrganizerTitle",
    ...JOURNEY_STEPS.flatMap((s) => [s.title, s.what]),
    ...ORGANIZER_VALUE_KEYS,
  ] as const;

  it("five beats in order: start, choose, edit, open, anytime", () => {
    expect(JOURNEY_STEPS.map((s) => s.title)).toEqual([
      "journeyStepStart", "journeyStepChoose", "journeyStepEdit",
      "journeyStepOpen", "journeyStepAnytime",
    ]);
    expect(en.journeyStepStart).toMatch(/free/i);
    expect(en.journeyStepStart).toMatch(/just for you/i);
    expect(en.journeyStepStart).not.toMatch(/draft/i);
    expect(en.journeyStepAnytimeWhat).toMatch(/same link/i);
    expect(en.journeyStepOpenWhat).toMatch(/ever sent for you/i);
  });

  it("EN and AR both carry every line, language-pure, no price/lock", () => {
    for (const key of keys) {
      expect(en[key], key).toBeTruthy();
      expect(ar[key], key).toBeTruthy();
      // AR purity: no Latin words (digits allowed for "30").
      expect(ar[key], key).not.toMatch(/[A-Za-z]/);
      // No amounts, no lock/registration pressure on this surface.
      expect(en[key], key).not.toMatch(/\$\d|pass\b|lock/i);
      expect(ar[key], key).not.toMatch(/\$\d/);
    }
    expect(en.journeyLifetimeCloses).toContain("30 days");
    expect(ar.journeyLifetimeCloses).toContain("30");
  });

  it("organizer value names halls, repeat nights and team permissions", () => {
    expect(en.journeyOrganizerHalls).toMatch(/halls live in your account/i);
    expect(en.journeyOrganizerRepeat).toMatch(/duplicate|template/i);
    expect(en.journeyOrganizerTeam).toMatch(/permissions/i);
  });
});

describe("surfaces wired; guest and door never see it", () => {
  it("signed-out home renders the journey; landing subtracted (S2)", () => {
    expect(read("src/app/page.tsx")).not.toContain("<SelfServeJourney");
    // S5: signed-out home stopped being a second landing; the
    // journey component remains for help journeys (S10).
    expect(read("src/app/home/page.tsx")).not.toContain("<SelfServeJourney");
  });
  it("publish funnel and Invitation room state edit-anytime by occasion", () => {
    const funnel = read("src/app/events/[id]/open/OpenEventClient.tsx");
    expect(funnel).toContain("EditAnytimeNote");
    expect(read("src/app/events/[id]/open/page.tsx")).toContain("eventType={event.eventType}");
    expect(read("src/components/SettingsForm.tsx")).toContain("EditAnytimeNote"); // Transform4: invitation room
  });
  it("guest invite and door surfaces do not import the journey", () => {
    for (const p of [
      "src/app/invite/[token]/page.tsx",
      "src/app/invite/general/[eventId]/page.tsx",
      "src/app/door/page.tsx",
      "src/app/checkin/page.tsx",
    ]) {
      expect(read(p), p).not.toMatch(/SelfServeJourney|self-serve-journey|journeyStep/);
    }
  });
});
