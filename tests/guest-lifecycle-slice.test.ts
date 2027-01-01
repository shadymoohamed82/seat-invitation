import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  guestLifecycleCopyKeys,
  guestLifecycleView,
} from "@/lib/shared/guest-lifecycle";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf-8");
const DAY = "2027-06-18T20:00:00+03:00";
const at = (iso: string) => new Date(iso);

describe("guest lifecycle view (L3+L2)", () => {
  it("upcoming and the night itself: no notice, replies open", () => {
    for (const now of ["2027-06-01T12:00:00+03:00", "2027-06-19T09:00:00+03:00"]) {
      const v = guestLifecycleView({ date: DAY, eventType: "birthday", now: at(now) });
      expect(v.notice).toBeNull();
      expect(v.repliesOpen).toBe(true);
    }
  });

  it("first month after: thank-you, no reply form, every persona", () => {
    for (const eventType of ["wedding", "birthday", "conference", "reception", null]) {
      const v = guestLifecycleView({
        date: DAY, eventType, now: at("2027-07-01T12:00:00+03:00"),
      });
      expect(v.notice).toBe("thank-you");
      expect(v.repliesOpen).toBe(false);
    }
  });

  it("wedding family a year later: keepsake", () => {
    for (const eventType of ["wedding", "engagement", "katb-kitab", "henna"]) {
      const v = guestLifecycleView({
        date: DAY, eventType, now: at("2028-06-18T12:00:00+03:00"),
      });
      expect(v.notice).toBe("keepsake");
      expect(v.repliesOpen).toBe(false);
    }
  });

  it("family at +6 months and host-controlled a year later: look-back", () => {
    expect(
      guestLifecycleView({ date: DAY, eventType: "baby-shower", now: at("2027-12-18T12:00:00+03:00") }).notice,
    ).toBe("look-back");
    expect(
      guestLifecycleView({ date: DAY, eventType: "reception", now: at("2028-06-18T12:00:00+03:00") }).notice,
    ).toBe("look-back");
  });

  it("flag honesty: a page that loaded never displays closed", () => {
    // Conference +31d / family +366d are closed on paper, but the
    // client only renders when the server served the page (flag
    // off/shadow or grandfathered) — display downgrades to
    // look-back and promises no closure.
    for (const [eventType, now] of [
      ["conference", "2027-07-20T12:00:00+03:00"],
      ["graduation", "2028-06-20T12:00:00+03:00"],
    ] as const) {
      const v = guestLifecycleView({ date: DAY, eventType, now: at(now) });
      expect(v.phase).toBe("closed");
      expect(v.notice).toBe("look-back");
      expect(v.repliesOpen).toBe(false);
    }
  });

  it("demo exempt and bad date fail toward the live night", () => {
    const demo = guestLifecycleView({
      date: DAY, eventType: "conference", exempt: true,
      now: at("2028-06-18T12:00:00+03:00"),
    });
    expect(demo.notice).toBeNull();
    expect(demo.repliesOpen).toBe(true);
    const bad = guestLifecycleView({
      date: "not-a-date", eventType: "conference",
      now: at("2028-06-18T12:00:00+03:00"),
    });
    expect(bad.notice).toBeNull();
    expect(bad.repliesOpen).toBe(true);
  });

  it("copy: EN/AR pure, calm, no price/lock/registration jargon", () => {
    const keys = [
      ...Object.values(guestLifecycleCopyKeys("thank-you")),
      ...Object.values(guestLifecycleCopyKeys("keepsake")),
      ...Object.values(guestLifecycleCopyKeys("look-back")),
      "lifecycleClosedTitle",
      "lifecycleClosedBody",
    ] as const;
    for (const key of keys) {
      expect(en[key], key).toBeTruthy();
      expect(ar[key], key).toBeTruthy();
      // EN carries no Arabic, AR carries no Latin words.
      expect(en[key]).not.toMatch(/[؀-ۿ]/);
      expect(ar[key]).not.toMatch(/[A-Za-z]/);
      expect(en[key].toLowerCase()).not.toMatch(
        /price|pay|lock|register|sign up|subscription|qr|expired/,
      );
    }
    // Display copy never promises closure; only the closed pair
    // (server-refused screen) may name it.
    for (const key of keys.slice(0, 6)) {
      expect(en[key].toLowerCase()).not.toMatch(/clos/);
    }
  });
});

describe("guest lifecycle wiring (L3+L2)", () => {
  it("general link: notice replaces the form, reply verbs gated", () => {
    const src = read("src/components/GeneralLinkForm.tsx");
    expect(src).toContain("guestLifecycleView");
    expect(src).toContain("LifecycleNotice");
    expect(src).toContain('replyHref={repliesOpen ? "#rsvp" : undefined}');
    expect(src).toContain("!repliesOpen ? (");
    // Closed words only behind the server's own refusal codes.
    expect(src).toContain('body?.code === "LINK_CLOSED"');
    expect(src).toContain('data.code === "REPLIES_CLOSED"');
  });

  it("invite screen: sticky CTA and decline gated; notice shown (no chevron)", () => {
    const src = read("src/components/invite/InviteScreen.tsx");
    expect(src).toContain("guestLifecycleView");
    // Invite35 Lane D: one sticky chrome RSVP bar, gated whole;
    // decline two-tap lives inside it. Chevron deleted.
    expect(src).toContain("{!filmBlocksReply && repliesOpen && (");
    expect(src).toContain("data-chrome-rsvp");
    expect(src).toContain("{declineArmed ? (");
    expect(src).not.toContain("night-chevron");
    expect(src).toContain("LifecycleNotice");
  });

  it("occasion ceremony: sealed line, notice, reply verb gated", () => {
    const src = read("src/components/invite/OccasionCeremony.tsx");
    expect(src).toContain("guestLifecycleView");
    expect(src).toContain("guestLifecycleCopyKeys(lifecycleNotice).title");
    // Product41 stronger: reply verb gated on href OR in-world
    // click, and only while replies are open.
    expect(src).toContain("{(replyHref || onReplyClick) && lifecycle.repliesOpen && (");
    expect(src).toContain("LifecycleNotice");
  });

  it("private link: LINK_CLOSED is its own screen, never deleted", () => {
    const load = read("src/components/invite/invite-load.ts");
    expect(load).toContain('body?.code === "LINK_CLOSED"');
    expect(load).toContain("setLinkClosed(true)");
    const states = read("src/components/invite/InviteFlowStates.tsx");
    expect(states).toContain("ClosedInviteScreen");
    expect(states).toContain("dict.lifecycleClosedTitle");
    const flow = read("src/components/InviteFlow.tsx");
    expect(flow).toContain("<ClosedInviteScreen />");
  });

  it("closed copy renders only in server-refusal screens", () => {
    for (const p of [
      "src/components/invite/InviteScreen.tsx",
      "src/components/invite/OccasionCeremony.tsx",
      "src/components/invite/LifecycleNotice.tsx",
      "src/lib/shared/guest-lifecycle.ts",
    ]) {
      expect(read(p), p).not.toContain("lifecycleClosedTitle");
    }
  });
});
