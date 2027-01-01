/**
 * Invite35 Lane D — chrome/states/RSVP/entry grammar pins.
 * Audit §4 rows 15-30: template art stays free; everything that
 * DOES something (reply, decline, waiting, entry, ask, loading,
 * exits) speaks one platform chrome grammar: card surface,
 * chrome-ink-2 secondary ink (never opacity-as-ink), vivid primary,
 * btn-secondary secondary, 44px targets, safe-area sticky.
 * Logic pins at the bottom guard RSVP/privacy/waiting-code-hidden.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const read = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), rel), "utf8");
const invite = (name: string) => read(`src/components/invite/${name}`);

const OWNED = [
  "InviteScreen.tsx",
  "InviteFlowStates.tsx",
  "StatusScreens.tsx",
  "WaitingForApproval.tsx",
  "EntryCard.tsx",
  "GuestAsk.tsx",
  "LifecycleNotice.tsx",
  "ConfirmStep.tsx",
  "ChangeStep.tsx",
  "HallInviteMoment.tsx",
  "lazy-steps.tsx",
];

describe("invite35 chrome grammar", () => {
  it("no opacity-as-ink in any owned chrome file (disabled state excepted)", () => {
    for (const f of OWNED) {
      const src = invite(f);
      const hits = src.match(/(?<!disabled:)opacity-(70|75|80)\b/g) ?? [];
      expect(hits, f).toEqual([]);
    }
  });

  it("InviteScreen: chevron deleted, sticky RSVP chrome bar with safe-area", () => {
    const src = invite("InviteScreen.tsx");
    expect(src).not.toContain("night-chevron");
    expect(src).not.toContain("nightScrollHint");
    expect(src).not.toContain("scrollToCta");
    expect(src).toContain("data-chrome-rsvp");
    expect(src).toContain("env(safe-area-inset-bottom)");
    // 44px+ primary inside the bar.
    expect(src).toContain("min-h-14");
    // Music pill (fixed bottom-4 end-4 in ceremony art) cannot collide:
    // when the feed carries music the bar floats above the pill zone.
    expect(src).toContain("musicSrc");
    expect(src).toContain("4.75rem");
    // Sample/demo framing is a chrome card outside the art.
    expect(src).toContain("data-sample-framing");
    expect(src).toContain("card");
    // Hall-moment loading is neutral, not a wedding arch.
    expect(src).not.toContain("rounded-t-[999px]");
  });

  it("states: one neutral chrome frame, no arch/diamond-seal loading ghost", () => {
    const src = invite("InviteFlowStates.tsx");
    expect(src).not.toContain("rotate-45");
    expect(src).not.toContain("10rem 10rem");
    expect(src).not.toContain("TableConstellation");
    expect(src).toContain("card");
    expect(src).toContain("dict.invitationOnItsWay");
    expect(src).not.toContain("nightBeingSet");
    const lazy = invite("lazy-steps.tsx");
    expect(lazy).toContain("dict.invitationOnItsWay");
    expect(lazy).not.toContain("nightBeingSet");
  });

  it("waiting/declined/closed share the chrome card shape", () => {
    const status = invite("StatusScreens.tsx");
    expect(status).toContain("card");
    expect(status).not.toContain("font-serif");
    expect(status).toContain("chrome-danger");
    const waiting = invite("WaitingForApproval.tsx");
    expect(waiting).toContain("card");
    expect(waiting).toContain("chrome-ink-2");
    expect(waiting).toContain("btn-secondary");
    const life = invite("LifecycleNotice.tsx");
    expect(life).toContain("card");
    expect(life).not.toContain("font-serif");
  });

  it("entry ticket: chrome shape, art header slot, no wedding script", () => {
    const src = invite("EntryCard.tsx");
    expect(src).not.toContain("font-script");
    expect(src).not.toContain("font-serif");
    expect(src).not.toContain("999px 999px");
    expect(src).toContain("artHeader");
    expect(src).toContain("data-ticket-art-header");
    expect(src).toContain("btn-secondary");
    // One 3D verb across hall moment + ticket.
    expect(src).toContain("dict.view3D");
    expect(src).not.toContain("seeHallAgain");
  });

  it("GuestAsk + working steps use chrome controls", () => {
    const ask = invite("GuestAsk.tsx");
    expect(ask).toContain("card");
    expect(ask).toContain("field");
    expect(ask).toContain("chrome-ink-2");
    // Design40 supersedes: confirm stays in the invitation world
    // (world frame + accent), never platform chrome, never vivid.
    const confirm = invite("ConfirmStep.tsx");
    expect(confirm).toContain("data-confirm-world");
    expect(confirm).toContain("theme.gold");
    expect(confirm).not.toContain('"card'); // no chrome card class in world
    expect(confirm).not.toContain("#C8F542");
    const change = invite("ChangeStep.tsx");
    expect(change).toContain("card");
    expect(invite("ConfirmStep.tsx")).toContain("field");
    expect(invite("ConfirmStep.tsx")).toContain("data-sticky-reply");
  });

  it("hall moment: merged framing header in both placements", () => {
    const src = invite("HallInviteMoment.tsx");
    expect(src).toContain("data-hall-framing");
    expect(src).not.toContain("999px 999px");
    expect(src).toContain("dict.view3D");
  });

  it("logic preserved: waiting hides code/QR, decline two-tap, undo", () => {
    const entry = invite("EntryCard.tsx");
    expect(entry).toContain("awaitingApproval || simpleConfirmation || !guest.entryCode");
    expect(entry).toContain("awaitingApproval ? dict.waitingApprovalTitle");
    const screen = invite("InviteScreen.tsx");
    expect(screen).toContain("declineArmed");
    expect(screen).toContain("onDecline");
    expect(screen).toContain("onCancelDecline");
    expect(screen).toContain("repliesOpen");
    const status = invite("StatusScreens.tsx");
    expect(status).toContain("onRejoin");
    expect(status).toContain("awaitingApproval");
    const ask = invite("GuestAsk.tsx");
    // Free text stays closed while pending approval; nothing auto-sent.
    expect(ask).toContain('status !== "PENDING_APPROVAL"');
  });
});
