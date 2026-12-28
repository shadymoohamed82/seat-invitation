/**
 * Recovery Phase 2 Owner C — RSVP instant-default / approval-opt-in
 * honesty (settled 2026-12-22, reaffirmed 2026-12-28; never re-ask):
 * instant by default, approval queue is the organizer's opt-in,
 * named/private-link guests always instant, waiting approval hides
 * seat/code/QR, decline/change-of-mind honest, no preselection bias.
 *
 * Defects reproduced on base f060207:
 * 1. registerGeneralGuest wrote approved=0 unconditionally, so the
 *    default (instant) wedding one-link guest waited for host
 *    approval forever — while Studio copy promised "Replies:
 *    confirmed straight away" (studioChipReplyInstant).
 * 2. A general-link DECLINE was also born approved=0 and sat in the
 *    approval queue: a "can't make it" needs nobody's approval.
 * 3. The invite payload carried the waiting guest's entry code even
 *    though the waiting screen hides it — hiding was cosmetic.
 * 4. The waiting screen offered no way to withdraw (decline).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { useTempDb } from "./setup";
import { createEvent } from "@/features/events";
import {
  listPendingGeneralGuests,
  loadInvitePayload,
  registerGeneralGuest,
  saveGuests,
} from "@/features/guests";
import { confirmBooking } from "@/features/seating";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

await useTempDb();

let seq = 0;
async function generalEvent(pickMode: "instant" | "approval", seatCap: number | null = null) {
  seq += 1;
  const event = await createEvent({
    name: `R2C ${pickMode} ${seq}-${Math.random()}`,
    date: "2027-06-01T19:00:00",
    venueId: null,
    linkMode: "general",
    generalOpen: true,
    pickMode,
    seatCap,
  });
  return event.id;
}

describe("RSVP instant default / approval opt-in", () => {
  it("instant (default): general-link guest is approved straight away and can confirm", async () => {
    const eventId = await generalEvent("instant");
    const guest = await registerGeneralGuest(eventId, "Instant Guest", { partySize: 2 });
    expect(guest.approved).toBe(true);
    expect(await listPendingGeneralGuests(eventId)).toHaveLength(0);
    // Confirmation-only: no hall, no seats — confirm succeeds now,
    // no host tap in between.
    await confirmBooking(guest.id, null, null);
    const payload = await loadInvitePayload(guest.token as string);
    expect(payload.kind).toBe("ok");
    if (payload.kind === "ok") {
      expect(payload.payload.guest.status).toBe("CONFIRMED");
      expect(payload.payload.guest.entryCode).toBeTruthy();
    }
  });

  it("approval opt-in: general-link guest waits, cannot confirm, code hidden in payload", async () => {
    const eventId = await generalEvent("approval");
    const guest = await registerGeneralGuest(eventId, "Waiting Guest");
    expect(guest.approved).toBe(false);
    expect((await listPendingGeneralGuests(eventId)).map((g) => g.id)).toEqual([guest.id]);
    await expect(confirmBooking(guest.id, null, null)).rejects.toMatchObject({
      code: "NOT_APPROVED",
    });
    const payload = await loadInvitePayload(guest.token as string);
    expect(payload.kind).toBe("ok");
    if (payload.kind === "ok") {
      // Waiting hides seat/code/QR — in the payload too, not only
      // on screen. The token stays (it is the guest's own link).
      expect(payload.payload.guest.entryCode).toBeNull();
      expect(payload.payload.guest.approved).toBe(false);
    }
  });

  it("decline needs no approval in either mode and never enters the queue", async () => {
    for (const mode of ["instant", "approval"] as const) {
      const eventId = await generalEvent(mode);
      const guest = await registerGeneralGuest(eventId, `Decliner ${mode}`, {
        attending: false,
      });
      expect(guest.status).toBe("DECLINED");
      expect(guest.approved).toBe(true);
      expect(await listPendingGeneralGuests(eventId)).toHaveLength(0);
    }
  });

  it("named/private-link guest is always instant, even in approval mode", async () => {
    const eventId = await generalEvent("approval");
    const [guest] = await saveGuests(eventId, [{ name: "Named Guest", partySize: 1 }]);
    expect(guest.approved).toBe(true);
    await confirmBooking(guest.id, null, null);
  });

  it("capacity counts party seats; a decline is never refused by a full event", async () => {
    const eventId = await generalEvent("instant", 2);
    await registerGeneralGuest(eventId, "Family Two", { partySize: 2 });
    await expect(
      registerGeneralGuest(eventId, "One More", { partySize: 1 }),
    ).rejects.toThrow("This event is full");
    const decliner = await registerGeneralGuest(eventId, "Cant Come", {
      attending: false,
      partySize: 3,
    });
    expect(decliner.status).toBe("DECLINED");
  });

  it("rejoin after decline does not strand an instant-mode guest back in the queue", () => {
    const rejoin = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/invite/[token]/rejoin/route.ts"),
      "utf8",
    );
    expect(rejoin).toContain("pickMode");
    expect(rejoin).toContain("approved = 1");
  });

  it("dial copy says the dial governs replies too, EN and AR", () => {
    expect(en.dialInstantHelp.toLowerCase()).toContain("repl");
    expect(en.dialApprovalHelp.toLowerCase()).toContain("repl");
    expect(ar.dialInstantHelp).toContain("رد");
    expect(ar.dialApprovalHelp).toContain("رد");
  });

  it("waiting screen offers an honest way to withdraw", () => {
    const status = fs.readFileSync(
      path.join(process.cwd(), "src/components/invite/StatusScreens.tsx"),
      "utf8",
    );
    const flow = fs.readFileSync(
      path.join(process.cwd(), "src/components/InviteFlow.tsx"),
      "utf8",
    );
    expect(status).toContain("onDecline");
    expect(status).toContain("dict.cantMakeIt");
    expect(status).toContain("dict.declineConfirmTitle");
    expect(flow).toMatch(/<WaitingScreen[\s\S]*?onDecline=\{decline\}/);
    expect(en.cantMakeIt.length).toBeGreaterThan(0);
    expect(ar.cantMakeIt.length).toBeGreaterThan(0);
  });
});
