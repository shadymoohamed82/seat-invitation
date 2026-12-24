/**
 * Design40 S2 — Guests & replies: one list, queues are chips/rows.
 * Characterisation first: approve/remind/access outcomes identical,
 * counts once (summary owns them; chips carry no repeated counts —
 * the access chip is the one home of the access count), empty
 * queues are absent or one calm line, never a serif card.
 */
import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "@/lib/i18n";
import { getDict } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import GuestFilterBar from "@/components/guests/GuestFilterBar";
import SendQueue from "@/components/dashboard/SendQueue";
import ApprovalQueue from "@/components/dashboard/ApprovalQueue";
import MealCounts from "@/components/dashboard/MealCounts";
import CateringFreeze from "@/components/dashboard/CateringFreeze";
import { DEFAULT_GUEST_FILTER } from "@/lib/shared/guest-filter";

Object.assign(globalThis, { React });
const en = getDict("en");
const ar = getDict("ar");
const theme = { gold: "#c9a227", surface: "#fff" } as never;
const render = (lang: "en" | "ar", el: React.ReactElement) =>
  renderToStaticMarkup(
    React.createElement(LanguageProvider, {
      initialLang: lang, initialDict: getDict(lang), children: el,
    } as never),
  );
const guest = (over: Record<string, unknown> = {}) => ({
  id: "g1", name: "Sara Ahmed", phone: "+201012345678", token: "tok1",
  status: "INVITED", approved: true, isSample: false, partySize: 2,
  meal: null, group: null, source: "private", accessRequest: null,
  inviteSentAt: null, linkOpenedAt: null, reminderSentAt: null,
  reminderCount: 0, checkedInAt: null, seats: [],
  ...over,
}) as never;
const event = {
  id: "e1", name: "Sara & Omar", date: "2027-02-14T19:00:00.000Z",
  mealOptions: ["Chicken", "Beef"], mealOptionsAr: ["فراخ", "لحمة"],
  numbersDeadline: null,
} as never;
const counts = { all: 3, awaiting: 2, confirmed: 1, declined: 0, arrived: 0, "needs-approval": 0 };
const filterBar = (over: Record<string, unknown> = {}) =>
  React.createElement(GuestFilterBar, {
    filter: DEFAULT_GUEST_FILTER, onFilterChange: () => {}, counts,
    options: { meals: null, tables: null, groups: null },
    shown: 3, total: 3, mealLabel: (m: string) => m,
    accessCount: 0, accessOnly: false, onAccessToggle: () => {},
    ...over,
  } as never);

describe("S2 chips: only non-empty queues, counts stay in the summary", () => {
  it("hides empty status chips, keeps All + non-empty, no bare counts", () => {
    const html = render("en", filterBar());
    expect(html).toContain(en.guestFilterAll);
    expect(html).toContain(en.guestFilterAwaiting);
    expect(html).toContain(en.confirmed);
    expect(html).not.toContain(en.declined);
    expect(html).not.toContain(en.guestFilterNeedsApproval);
    expect(html).not.toContain(en.accessRequestsTitle);
  });
  it("access chip appears only with requests, carrying its one count (EN+AR)", () => {
    const html = render("en", filterBar({ accessCount: 2 }));
    expect(html).toContain(en.accessRequestsTitle);
    expect(html).toContain("2");
    const htmlAr = render("ar", filterBar({ accessCount: 2 }));
    expect(htmlAr).toContain(ar.accessRequestsTitle);
  });
  it("a selected empty chip stays visible so the host is never trapped", () => {
    const html = render("en", filterBar({
      filter: { ...DEFAULT_GUEST_FILTER, status: "declined" },
    }));
    expect(html).toContain(en.declined);
  });
});

describe("S2 queues merged/demoted, actions identical", () => {
  it("access-requests section is deleted — chip + in-row badge own it", () => {
    // Design41 assembly: file, mount, sections-map entry and the
    // orphaned noAccessRequests dict pair are gone together; the
    // legacy #access-requests hash still lands in Guests.
    expect(existsSync("src/components/dashboard/AccessRequests.tsx")).toBe(false);
    const dash = readFileSync("src/components/Dashboard.tsx", "utf8");
    expect(dash).not.toContain("AccessRequests");
    const places = readFileSync("src/components/dashboard/dashboardPlaces.ts", "utf8");
    expect(places).not.toContain('"AccessRequests"');
    expect(places).toContain('"access-requests": "guests"');
    expect(en).not.toHaveProperty("noAccessRequests");
    expect(ar).not.toHaveProperty("noAccessRequests");
  });
  it("SendQueue empty: one calm line, no card, no filter chips", () => {
    const html = render("en", React.createElement(SendQueue, {
      event, guests: [guest({ status: "CONFIRMED" })], reminded: new Set(),
      onApprove: () => {}, onRemind: () => {}, onInviteSent: () => {}, theme,
    } as never));
    expect(html).toContain(en.allReplied);
    expect(html).not.toContain("card-admin");
    expect(html).not.toContain("font-serif");
    expect(html).not.toContain(en.hnFilterAll);
    expect(html).toContain('id="non-responders"');
  });
  it("SendQueue rows keep wa.me send + waiting-approval approve", () => {
    const html = render("en", React.createElement(SendQueue, {
      event,
      guests: [guest(), guest({ id: "g2", name: "Omar", approved: false, source: "general" })],
      reminded: new Set(), onApprove: () => {}, onRemind: () => {},
      onInviteSent: () => {}, theme,
    } as never));
    expect(html).toContain("https://wa.me/201012345678");
    expect(html).toContain(en.hnSendInvite);
    expect(html).toContain(en.approve);
    expect(html).not.toContain("card-admin");
    expect(html).not.toContain("(1)"); // bare queue count deleted; summary owns counts
  });
  it("ApprovalQueue with no seat requests renders nothing (no ghost card)", () => {
    const html = render("en", React.createElement(ApprovalQueue, {
      eventId: "e1", theme, refreshSignal: 0, active: false,
    } as never));
    expect(html).toBe("");
    // …but a result/error/failed load keeps the section speaking:
    // the idle guard names all three (honesty test's intent).
    const src = readFileSync("src/components/dashboard/ApprovalQueue.tsx", "utf8");
    expect(src).toContain("!requests.length && !loadFailed && !result && !actionError");
  });
});

describe("S2 meals + freeze: one quiet block, detail on demand", () => {
  it("MealCounts is one line with units, no card/serif/20px", () => {
    const html = render("en", React.createElement(MealCounts, {
      event, stats: { meals: { Chicken: 74, Beef: 41 } }, theme,
    } as never));
    expect(html).toContain("Chicken 74");
    expect(html).toContain("Beef 41");
    expect(html).toContain(en.mealCountsUnit);
    expect(html).toContain('id="meals"');
    expect(html).not.toContain("card-admin");
    expect(html).not.toContain("text-[20px]");
  });
  it("CateringFreeze is a disclosure row; freeze action still inside", () => {
    const html = render("en", React.createElement(CateringFreeze, {
      event, guests: [guest({ status: "CONFIRMED", meal: "Chicken" })],
      theme, hasSeating: false, freeze: null, busy: false,
      onFreeze: () => {}, onUnfreeze: () => {},
    } as never));
    expect(html).toContain("<details");
    expect(html).toContain(en.calmFreezeTitle);
    expect(html).toContain(en.calmFreezeNow);
    expect(html).toContain('id="catering-freeze"');
    expect(html).not.toContain("card-admin");
    expect(html).not.toContain("font-serif");
  });
  it("freeze load failure is visible outside the closed disclosure", () => {
    const html = render("en", React.createElement(CateringFreeze, {
      event, guests: [], theme, hasSeating: false, freeze: null,
      busy: false, onFreeze: () => {}, onUnfreeze: () => {},
      calmError: "load", onCalmRetry: () => {},
    } as never));
    const detailsAt = html.indexOf("<details");
    expect(detailsAt).toBeGreaterThan(-1);
    // error/retry markup precedes the disclosure, so it cannot hide
    expect(html.slice(0, detailsAt)).toContain('role="alert"');
  });
});
