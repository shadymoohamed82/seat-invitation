/**
 * Design41 Slice E — hall arrival, five beats 2D-first (§3.6/§3.7-9
 * of ~/tmp-verify/design40/invitation-studio-hall.md).
 *
 * Beat contract pinned here:
 * 1 ARRIVAL  hall name/city + the guest's table/seat readout in
 *            words (◆ + seatDisplayLabel, only true facts) are in
 *            the DOM at first paint, OUTSIDE the doors — information
 *            never waits on animation. One verb: Step inside.
 * 2 DOORS    two arch panels part in ≤600ms; Skip visible while
 *            they part; reduced-motion lands on the final frame.
 * 3 REVEAL   the 2D twin (stage/entrance anchors are SeatMap's own
 *            labels) under a night veil — orientation first.
 * 4 SEAT LIT the veil opens around the guest's table, the entrance
 *            path draws (pathSeatId), 3D is a quiet second tap —
 *            never the deleted hero button (§3.7 item 9).
 * 5 TICKET   EntryCard is a perforated arch stub in-world; QR/code
 *            only when the door opt-in asks (existing door-mode
 *            tests pin that); name-list keeps its quiet door line.
 * HallStep picking: map leads, no hero 3D competing with the task,
 * sticky confirm bar with ◆ readout, 44px targets.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");
const moment = () => read("src/components/invite/HallInviteMoment.tsx");
const hallStep = () => read("src/components/invite/HallStep.tsx");
const entryCard = () => read("src/components/invite/EntryCard.tsx");

describe("beat 1 — arrival facts first, one verb", () => {
  it("readout in words (◆ + seatDisplayLabel) renders before the doors", () => {
    const src = moment();
    expect(src).toContain("data-hall-seat-readout");
    expect(src).toContain("seatDisplayLabel(");
    expect(src).toContain("◆");
    expect(src.indexOf("data-hall-seat-readout")).toBeLessThan(
      src.indexOf("data-hall-doors"),
    );
  });

  it("one arrival verb, and the twin is never display:none behind it", () => {
    const src = moment();
    expect(src).toContain("dict.hallArrivalStepInside");
    // The map mounts unconditionally — doors are a visual layer over
    // facts already in the DOM, never a gate on information.
    expect(src).not.toMatch(/\{entered && \(?\s*<SeatMap/);
    expect(src).toContain("showLegend={false}");
    expect(src).not.toContain("onSeatClick=");
  });

  it("embedded look-only embeds land on the final frame (no ritual)", () => {
    expect(moment()).toContain("useState(embedded)");
  });
});

describe("beat 2 — doors part ≤600ms, skippable, reduced-motion final", () => {
  it("two panels, 600ms parting, Skip while parting", () => {
    const src = moment();
    expect(src).toContain("data-hall-doors");
    expect(src).toContain("600ms");
    expect(src).toContain("dict.hallArrivalSkip");
    expect(src).toContain("parting");
  });

  it("reduced-motion guests get the final frame, no parting", () => {
    const src = moment();
    expect(src).toContain("prefers-reduced-motion");
  });
});

describe("beats 3–4 — reveal darkened, seat lit, 3D quiet second tap", () => {
  it("night veil opens around the guest's table; entrance path draws", () => {
    const src = moment();
    expect(src).toContain("data-hall-night-veil");
    expect(src).toContain("radial-gradient");
    expect(src).toContain("pathSeatId={mySeatId}");
  });

  it("the big outlined 3D button is deleted; one quiet verb remains", () => {
    const src = moment();
    expect(src).not.toContain("border-2 px-4 py-2");
    expect(src).not.toContain("CubeIcon");
    expect(src).toContain("dict.hallMomentFromSeat");
    expect(src).toContain("dict.view3D");
    // Tap-only lazy 3D, unchanged.
    expect(src).toContain("setThreeDRequest((n) => n + 1)");
    expect(src).not.toMatch(/from "[^"]*Hall3D/);
  });
});

describe("HallStep — map leads, hero 3D deleted, sticky confirm", () => {
  it("no hero 3D above the map; quiet verb sits below it (view copy)", () => {
    const src = hallStep();
    expect(src).not.toContain("dict.view3DHeroSub}");
    expect(src).not.toContain("CubeIcon");
    expect(src.indexOf("<SeatMap")).toBeLessThan(src.indexOf("dict.view3D}"));
    expect(src).toContain("dict.view3DHeroSubView");
  });

  it("venue photo no longer pushes the picking map off-screen", () => {
    const src = hallStep();
    expect(src.indexOf("<SeatMap")).toBeLessThan(src.indexOf("venue.photo &&"));
  });

  it("sticky confirm bar, ◆ readout (never colour-only), 44px back", () => {
    const src = hallStep();
    expect(src).toContain("sticky z-10");
    expect(src).toContain("env(safe-area-inset-bottom)"); // Detail30 safe-area bottom
    expect(src).toContain("◆");
    expect(src).toMatch(/onClick=\{onBack\}[\s\S]{0,200}min-h-11/);
    // Confirm stays the primary; 3D after the pick is the quiet verb.
    expect(src).toContain("dict.confirmYourSeat");
    expect(src).toContain("dict.viewMyTable3D");
  });
});

describe("beat 5 — perforated ticket, chrome shape (Invite35)", () => {
  it("chrome ticket + perforated stub line above the door section, no arch", () => {
    const src = entryCard();
    expect(src).toContain("data-ticket-perforation");
    expect(src).toContain("border-dashed");
    // Lane D: the ticket is platform chrome with an art header
    // slot; the wedding arch top is gone from the entry card.
    expect(src).not.toContain("999px 999px");
    expect(src).toContain("data-ticket-art-header");
    expect(src).toContain("chrome-btn-secondary");
    // No stub theatre when there is nothing to show at a door —
    // and none while awaiting approval either (Design44: the
    // waiting state hides seat/meal/code/QR until accepted).
    expect(src).toContain(
      "awaitingApproval || simpleConfirmation || !guest.entryCode ? null");
    expect(src).toContain("entry-ticket");
  });

  it("ticket actions are 44px targets", () => {
    const src = entryCard();
    expect(src.match(/min-h-11/g)?.length ?? 0).toBeGreaterThanOrEqual(5);
  });
});

describe("new arrival copy — EN/AR parity and purity", () => {
  const keys = ["hallArrivalStepInside", "hallArrivalTableWaiting"] as const;
  it("both keys exist in both languages, script-pure, no internal words", () => {
    for (const k of keys) {
      expect(en[k], `en.${k}`).toBeTruthy();
      expect(ar[k], `ar.${k}`).toBeTruthy();
      expect(en[k]).not.toMatch(/[؀-ۿ]/);
      expect(ar[k]).not.toMatch(/[A-Za-z]/);
      expect(en[k].toLowerCase()).not.toMatch(/price|lock|qr|twin|dashboard/);
    }
  });
});
