/**
 * Rebuild38 lane C — organizer/guests/account/team/admin.
 * Measured task budgets (taps from the room you are in):
 *   add guests  = 1 (persistent Add beside search, sticky bar)
 *   approve     = 1 (row action, needs-approval filter chip)
 *   send/remind = 1 (row WhatsApp action, chase chip on the row)
 *   needs-you   = 0 scroll past stacks: first block on Today
 * One way per job: no RoomDoors cards beside the room bar, no
 * second SendQueue repeating the guest list, settings last.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { homeFactLine, sectionsForPlace } from "@/components/dashboard/dashboardPlaces";
import { guestChaseLabel, guestSendActionLabel, guestWhatsAppUrl } from "@/components/guests/guest-send";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import type { GuestView } from "@/lib/types";

const read = (p: string) => readFileSync(p, "utf8");
const dash = read("src/components/Dashboard.tsx");
const manager = read("src/components/GuestManager.tsx");
const filterBar = read("src/components/guests/GuestFilterBar.tsx");
const list = read("src/components/guests/GuestListSection.tsx");

const guest = (patch: Partial<GuestView>): GuestView => ({
  id: "g1", name: "Mona", status: "INVITED", approved: true, isSample: false,
  token: "tok", phone: "01001234567", partySize: 1, seats: [],
  reminderCount: 0, inviteSentAt: null, linkOpenedAt: null, reminderSentAt: null,
  ...patch,
} as GuestView);

describe("Today: needs-you first, one primary, hall folded, settings last", () => {
  it("orders ExceptionInbox before the primary and the hall fold", () => {
    const home = dash.slice(dash.indexOf('placeProps("home")'), dash.indexOf('placeProps("guests")'));
    expect(home.indexOf("<ExceptionInbox")).toBeLessThan(home.indexOf("data-home-primary"));
    expect(home.indexOf("data-home-primary")).toBeLessThan(home.indexOf("<HallSeatingFold"));
    expect(home.indexOf("<HallSeatingFold")).toBeLessThan(home.indexOf('settingsRoom="home"'));
  });
  it("has no duplicate room-door entry points beside the room bar", () => {
    expect(dash).not.toContain("RoomDoors");
    expect(sectionsForPlace("home", { hasHall: true, hasSeating: true, hasDoor: true, hasMeals: true }))
      .not.toContain("RoomDoors");
  });
  it("fact line reads from the dictionary in both languages", () => {
    const s = { invited: 10, confirmed: 6, pending: 3, declined: 1, arrived: 0, pendingApproval: 2 };
    expect(homeFactLine(s, en)).toContain("6 people confirmed");
    expect(homeFactLine(s, ar)).not.toMatch(/[A-Za-z]/);
    expect(homeFactLine({ ...s, invited: 0, confirmed: 0, pending: 0, declined: 0, pendingApproval: 0 }, en))
      .toBe(en.factNoGuests);
  });
});

describe("Guests: one operating surface, Add persistent, row actions", () => {
  it("sections: seat strip, list, meals strip, settings last — no SendQueue", () => {
    expect(sectionsForPlace("guests", { hasHall: true, hasSeating: true, hasDoor: true, hasMeals: true }))
      .toEqual(["ApprovalQueue", "GuestManager", "MealCounts", "CateringFreeze", "SettingsForm:guests"]);
    expect(dash).not.toContain("SendQueue");
    const guestsPlace = dash.slice(dash.indexOf('placeProps("guests")'), dash.indexOf('placeProps("invitation")'));
    expect(guestsPlace.indexOf("<ApprovalQueue")).toBeLessThan(guestsPlace.indexOf("<GuestManager"));
    expect(guestsPlace.indexOf("<GuestManager")).toBeLessThan(guestsPlace.indexOf("data-guests-meals-strip"));
    expect(guestsPlace.indexOf("data-guests-meals-strip")).toBeLessThan(guestsPlace.indexOf('settingsRoom="guests"'));
  });
  it("Add is one tap: persistent button beside search in the sticky bar", () => {
    expect(filterBar).toContain("data-add-guests-button");
    expect(filterBar.indexOf('type="search"')).toBeLessThan(filterBar.indexOf("data-add-guests-button"));
    expect(manager).toContain("data-add-guests-panel");
    expect(manager).not.toContain("<details data-add-guests");
  });
  it("send/remind/approve live on the row (one tap each)", () => {
    expect(list).toContain("data-guest-send");
    expect(list).toContain("data-guest-chase");
    expect(list).toContain('onGuestAction(g.id, "approve")');
  });
  it("row send only chases approved awaiting guests, never confirmed/declined/sample", () => {
    const base = { eventName: "Night", dateText: "1 Jan", timeText: "7pm", origin: "https://x.test", hasSeating: true, labels: en };
    expect(guestWhatsAppUrl({ ...base, guest: guest({}) })).toContain("wa.me/201001234567");
    expect(guestSendActionLabel(guest({}), new Set(), en)).toBe(en.hnSendInvite);
    expect(guestChaseLabel(guest({ inviteSentAt: "2026-01-01" } as Partial<GuestView>), en)).toBe(en.hnSent);
    for (const patch of [{ status: "CONFIRMED" }, { status: "DECLINED" }, { approved: false }, { isSample: true }]) {
      expect(guestWhatsAppUrl({ ...base, guest: guest(patch as Partial<GuestView>) })).toBeNull();
    }
  });
});

describe("Team/admin/account order", () => {
  it("team: accept, teams, members, invite, assign, create, manage last", () => {
    const team = read("src/app/team/TeamPanel.tsx");
    const order = ["teamAcceptTitle", "teamYourTeams", "teamMembers}", "teamInviteTitle", "teamAssignTitle", "teamCreateTitle", "teamManageTitle"];
    const idx = order.map((k) => team.indexOf(k));
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
    expect(idx.every((i) => i >= 0)).toBe(true);
  });
  it("operator: attention, people queues, activation, grant, reference folded last", () => {
    const page = read("src/app/operator/page.tsx");
    expect(page.indexOf("<OverviewSection")).toBeLessThan(page.indexOf("<OperatorErasureSupport"));
    expect(page.indexOf("<OperatorErasureSupport")).toBeLessThan(page.indexOf("<OperatorClient"));
    const client = read("src/app/operator/OperatorClient.tsx");
    expect(client.indexOf("operatorActivationTitle")).toBeLessThan(client.indexOf("operatorGrantTitle"));
    expect(client.indexOf("operatorGrantTitle")).toBeLessThan(client.indexOf("data-operator-reference"));
  });
  it("account data (export/erasure) stays last on the profile", () => {
    const profile = read("src/app/home/profile/SignedInProfile.tsx");
    expect(profile.indexOf("<ProfileEditor")).toBeLessThan(profile.indexOf("<AccountDataPanel"));
  });
});

describe("i18n: no hardcoded bilingual copy in owned surfaces", () => {
  it("new keys exist in both dictionaries with pure languages", () => {
    for (const k of ["placePurposeHome", "guestsAdd", "todayTitle", "factNoGuests", "hallSeatingFold"] as const) {
      expect(en[k]).not.toMatch(/[؀-ۿ]/);
      expect(ar[k].replace(/\{[^}]+\}/g, "")).not.toMatch(/[A-Za-z]{2,}/);
    }
    expect(en.menuHome).toBe("Today");
    expect(ar.menuHome).toBe("اليوم");
  });
  it("owned files carry no lang-ternary copy", () => {
    for (const src of [dash, manager, list, read("src/components/guests/GuestsSummary.tsx"),
      read("src/components/dashboard/dashboardPlaces.ts"), read("src/app/home/TodayHero.tsx"),
      read("src/app/home/today-model.ts")]) {
      expect(src).not.toMatch(/lang === "ar" \? "[^"]*[؀-ۿ]/);
      expect(src).not.toContain("purposeAr");
      expect(src).not.toContain("TODAY_COPY");
    }
  });
});
