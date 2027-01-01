/**
 * Design40 S1+S3 — organizer rooms transformation.
 * Characterisation (must not change): caps gate rooms, confirmation-only
 * is complete in 3 rooms, door credential only in Night, legacy hashes
 * land in their room, counts carry units, sections exactly once.
 * New behaviour: badge counts actionable only + shows the number,
 * one Needs-you list (max 3 rows + "and N more"), verdict+fact (no
 * purpose+headline+fact stack, approval count once), RoomDoors status
 * rows, confirmation-only print/report/optional behind one More,
 * Invitation share-first (sticky gold share, quiet mode switch, no
 * parallel guests route, templates unmounted, Edit anchor = editor).
 */
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

import "@/lib/i18n";
import { getDict } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import { LanguageProvider } from "@/components/LanguageProvider";
import {
  homeFactLine, placeForHash, placeNeedCounts, sectionsForPlace,
  visiblePlaces, type PlaceCaps,
} from "@/components/dashboard/dashboardPlaces";
import DashboardPlace from "@/components/dashboard/DashboardPlace";
import ExceptionInbox from "@/components/dashboard/ExceptionInbox";
import LinksPanel from "@/components/dashboard/LinksPanel";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");
const flagship: PlaceCaps = { hasHall: true, hasSeating: true, hasDoor: true, hasMeals: true };
const confirmationOnly: PlaceCaps = { hasHall: false, hasSeating: false, hasDoor: false, hasMeals: false };
const theme = { gold: "#c9a227" } as never;
const future = new Date(Date.now() + 60 * 86400_000).toISOString();

function render(lang: "en" | "ar", el: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, { initialLang: lang, initialDict: getDict(lang) }, el),
  );
}
const guest = (o: object) => ({
  id: "g", name: "Guest", status: "CONFIRMED", source: "private",
  approved: true, accessRequest: null, mode: "choose", seats: [],
  isSample: false, isWalkin: false, waitlistAt: null, token: "tok", phone: null,
  ...o,
});

describe("characterisation — rooms, caps, credential, hashes", () => {
  it("confirmation-only complete in 3 rooms; Night only with door", () => {
    expect(visiblePlaces(confirmationOnly).map((p) => p.id)).toEqual(["home", "guests", "invitation"]);
    expect(visiblePlaces(flagship).map((p) => p.id)).toEqual(["home", "guests", "invitation", "night"]);
    expect(sectionsForPlace("night", confirmationOnly)).toEqual([]);
  });
  it("door credential only in Night, exactly once in the composer", () => {
    for (const id of ["home", "guests", "invitation"] as const) {
      expect(sectionsForPlace(id, flagship)).not.toContain("DoorCredentialPanel");
    }
    expect(sectionsForPlace("night", flagship)).toContain("DoorCredentialPanel");
    const dash = read("src/components/Dashboard.tsx");
    expect(dash.match(/<DoorCredentialPanel/g)).toHaveLength(1);
    expect(dash.indexOf("<DoorCredentialPanel")).toBeGreaterThan(dash.indexOf('placeProps("night")'));
  });
  it("legacy hashes keep landing in their room", () => {
    expect(placeForHash("#place-overview")).toBe("home");
    expect(placeForHash("#place-share")).toBe("invitation");
    expect(placeForHash("#place-hall")).toBe("home");
    expect(placeForHash("#place-door")).toBe("night");
    expect(placeForHash("#links")).toBe("invitation");
    expect(placeForHash("#exception-inbox")).toBe("home");
    expect(placeForHash("#settings-invite")).toBe("invitation");
    expect(placeForHash("#settings-name")).toBe("home");
    expect(placeForHash("#print-pack")).toBe("night"); // doorless falls back Home in the place hook
    expect(placeForHash("#night-report")).toBe("night");
  });
  it("sections exactly once per combination; invitation is share-first, no templates", () => {
    for (const caps of [flagship, confirmationOnly]) {
      const sections = visiblePlaces(caps).flatMap((p) => sectionsForPlace(p.id, caps));
      expect(new Set(sections).size).toBe(sections.length);
      expect(sections).not.toContain("TemplatesSection");
    }
    expect(sectionsForPlace("invitation", flagship)).toEqual([
      "InvitationRoom", "LinksPanel", "SettingsForm:invitation",
    ]);
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).not.toContain("TemplatesSection");
    // Share composes inside InvitationRoom (under the preview);
    // the editor rides the room's More slot, after Edit rows.
    expect(dash.indexOf("<InvitationRoom")).toBeLessThan(dash.indexOf("<LinksPanel"));
    expect(dash.indexOf("<LinksPanel")).toBeLessThan(dash.indexOf("</InvitationRoom>"));
  });
  it("fact line: counts once with units; approval lives in Needs-you, not repeated here", () => {
    const s = { invited: 128, confirmed: 86, pending: 30, declined: 12, arrived: 0, pendingApproval: 5 };
    expect(homeFactLine(s, en)).toContain("86 people confirmed");
    expect(homeFactLine(s, en)).toContain("30 people haven't replied");
    expect(homeFactLine(s, en)).not.toContain("waiting for your approval");
    expect(homeFactLine(s, ar)).not.toMatch(/[A-Za-z]/);
    expect(homeFactLine({ ...s, arrived: 40 }, en)).toContain("40 people arrived");
  });
});

describe("S1 — badge actionable only, number shown", () => {
  it("plain non-responders do not badge; approval/access/seat-requests do", () => {
    const counts = placeNeedCounts({
      guests: [
        guest({ status: "INVITED" }), // hasn't replied — fact line, not a badge
        guest({ status: "INVITED", source: "general", approved: false }),
        guest({ status: "PENDING_APPROVAL" }),
        guest({ accessRequest: "step-free" }),
        guest({ status: "INVITED", accessRequest: "entrance", isSample: true }),
        guest({ status: "DECLINED", accessRequest: "x" }),
      ] as never,
      seatRequests: 2, hasSeating: true,
    });
    expect(counts.guests).toBe(3 + 2);
    expect(placeNeedCounts({ guests: [guest({ status: "INVITED" })] as never, seatRequests: 0, hasSeating: false }).guests).toBe(0);
  });
  it("place header badge shows the number, not only a dot", () => {
    const html = render("en", React.createElement(DashboardPlace, {
      placeId: "guests", active: true, needCount: 3, nextStep: null, children: "x",
    }));
    expect(html).toContain("data-place-needs-count");
    expect(html).toContain(">3<");
  });
});

describe("S1 — one Needs-you list, max 3 rows + and N more", () => {
  const guests = [
    guest({ id: "w", name: "Walkin One", status: "PENDING_APPROVAL", isWalkin: true }),
    guest({ id: "u", name: "Unapproved One", status: "INVITED", source: "general", approved: false }),
    guest({ id: "a", name: "Access One", accessRequest: "step-free" }),
    guest({ id: "wl", name: "Waitlist One", status: "INVITED", waitlistAt: future }),
    guest({ id: "nr", name: "Quiet Nonresponder", status: "INVITED" }),
  ];
  const inbox = (lang: "en" | "ar") => render(lang, React.createElement(ExceptionInbox, {
    guests: guests as never, seatRequests: 2, eventDate: future,
    eventId: "e1", eventName: "Occasion", hasSeating: true, freezeSnapshot: null,
    vipUnseated: 2,
    shortfalls: [{ guestId: "s1", guestName: "Short Party", partySize: 4, bookedSeats: 2, missing: 2 }],
    onApprove: () => {}, onWalkin: () => {},
  } as never));
  it("EN: at most 3 rows, overflow named, non-responder not repeated, no card/phase stack", () => {
    const html = inbox("en");
    expect(html.match(/data-needs-row/g)?.length).toBeLessThanOrEqual(3);
    expect(html).toMatch(/more/i);
    expect(html).not.toContain("Quiet Nonresponder");
    expect(html).not.toContain("card-live");
    expect(html).not.toContain("decisions first"); // phase line deleted; verdict says it
    // In-place actions survive for the top row (walk-in admit/decline).
    expect(html).toContain(getDict("en").rushAdmit);
  });
  it("AR: same cap, Arabic overflow line", () => {
    const html = inbox("ar");
    expect(html.match(/data-needs-row/g)?.length).toBeLessThanOrEqual(3);
    expect(html).toContain("كمان");
  });
  it("singular at 1, EN: 1 guest, never 1 guests", () => {
    const html = render("en", React.createElement(ExceptionInbox, {
      guests: [guest({ id: "u", name: "Solo", status: "INVITED", source: "general", approved: false })] as never,
      seatRequests: 0, eventDate: future, eventId: "e1", eventName: "Occasion",
      onApprove: () => {},
    } as never));
    expect(html).toContain("1 person waiting for approval");
    expect(html).not.toContain("1 guests");
  });
  it("empty = one calm line, no card", () => {
    const html = render("en", React.createElement(ExceptionInbox, {
      guests: [] as never, seatRequests: 0, eventDate: future,
      eventId: "e1", eventName: "Occasion",
      onApprove: () => {},
    } as never));
    expect(html).toContain(getDict("en").calmInboxEmpty);
    expect(html).not.toContain("card-live");
    expect(html.match(/data-needs-row/g) ?? []).toHaveLength(0);
  });
});

describe("S1 — Today fold + Home More + gold primary (Rebuild38)", () => {
  it("no duplicate room-door cards; hall/seating behind one fold", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).not.toContain("RoomDoors");
    expect(dash).toContain("<HallSeatingFold");
    expect(sectionsForPlace("home", confirmationOnly)).not.toContain("HallSeatingFold");
    expect(sectionsForPlace("home", flagship)).toContain("HallSeatingFold");
  });
  it("composer: one More disclosure on Home, one gold primary, verdict replaces purpose stack", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("data-home-primary");
    // Home primary + Night primary (two mutually exclusive branches:
    // not-ready fixes Guests, ready opens door — one renders).
    expect(dash.match(/btn-primary/g)).toHaveLength(3);
    expect(dash.match(/data-night-primary/g)).toHaveLength(2);
    expect(dash).toContain("data-night-primary");
    const place = read("src/components/dashboard/DashboardPlace.tsx");
    expect(place).toContain("verdict");
    expect(place).toContain("RoomMore");
  });
});

describe("S3 — Invitation share-first", () => {
  const event = (linkMode: string) => ({
    id: "e1", name: "Occasion", date: future, linkMode,
    generalOpen: true, seatCap: null, generalLinkOpens: 0,
  }) as never;
  const panel = (lang: "en" | "ar", linkMode: string, guests: object[] = []) =>
    render(lang, React.createElement(LinksPanel, {
      event: event(linkMode), guests: guests as never, waitingCount: 0,
      resends: [], theme, busy: false, hasSeating: false,
      onPatchSettings: () => {}, onInviteSent: () => {},
    } as never));
  it("general: sticky gold share, quiet switch, no parallel guests route, no mode war", () => {
    const html = panel("en", "general");
    expect(html).toContain("data-share-sticky");
    expect(html).toContain("btn-primary");
    expect(html).toContain("private link for each guest instead");
    expect(html).not.toContain("/events/e1/guests");
    expect(html).not.toContain("card-admin");
  });
  it("private: sticky share entry, quiet switch back, overflow goes to Guests room", () => {
    const many = Array.from({ length: 10 }, (_, i) => guest({ id: `g${i}`, name: `Guest ${i}` }));
    const html = panel("en", "private", many);
    expect(html).toContain("data-share-sticky");
    expect(html).toContain("one link for everyone instead");
    expect(html).not.toContain("/events/e1/guests");
    expect(html).toContain('href="#place-guests"');
  });
  it("AR general: Arabic switch line, sticky share present", () => {
    const html = panel("ar", "general");
    expect(html).toContain("data-share-sticky");
    expect(html).toContain("رابط خاص لكل ضيف");
    expect(html).not.toContain("/events/e1/guests");
  });
  it("preview capped (no 640px scroll trap), Edit lands on the editor's first field", () => {
    const room = read("src/components/dashboard/InvitationRoom.tsx");
    expect(room).not.toContain("640px");
    expect(room).toContain("#settings-invite");
    expect(room).not.toContain("#settings-wedding-film");
    expect(room).not.toContain("btn-primary"); // gold is Share, in LinksPanel
  });
  it("new dict keys exist EN/AR, AR pure", () => {
    const en = getDict("en") as unknown as Record<string, string>;
    const ar = getDict("ar") as unknown as Record<string, string>;
    for (const k of [
      "roomMore", "needsYouMore", "needsVipUnseated", "needsShortfall",
      "shareInvitation", "shareOneLink", "shareGuestLinks",
      "shareSwitchPrivate", "shareSwitchGeneral", "shareWaitingLine",
      "shareMoreGuests", "homeSeeReport", "homeOpenDoor", "needsShortfallOne", "needsWalkinOne", "producerChaseOne",
    ]) {
      expect(en[k], k).toBeTruthy();
      expect(ar[k], k).toBeTruthy();
      expect(ar[k].replace(/\{\w+\}/g, ""), k).not.toMatch(/[A-Za-z]/);
    }
  });
});

describe("design40 work ground (organizer lane)", () => {
  const globals = read("src/app/globals.css");
  const css = globals.slice(globals.indexOf("[data-work-ground] {"));
  it("flat work ground, no scene gradient; 56 app bar; verdict 24; sticky <=64; fields 48/16", () => {
    expect(css).toContain("background: var(--work-ground)");
    expect(css).not.toContain("radial-gradient");
    expect(css).toContain("min-height: 56px");
    expect(css).toContain("font-size: 24px");
    expect(css).toContain("max-height: 64px");
    expect(css).toContain("font-size: 16px; min-height: 48px");
  });
  it("selected ink/deep not lime; notices semantic tokens both themes", () => {
    expect(css).toContain('[aria-pressed="true"]:not(.btn-primary)');
    expect(css).toContain("var(--chrome-warning-bg)");
    expect(css).toContain("var(--chrome-danger-bg)");
  });
  it("only owned rooms mount WorkGround", () => {
    for (const p of ["src/app/home/page.tsx","src/app/team/page.tsx","src/app/operator/page.tsx",
      "src/app/home/profile/page.tsx","src/app/prepared/page.tsx",
      "src/app/settings/integrations/page.tsx","src/components/Dashboard.tsx"])
      expect(read(p), p).toContain("WorkGround");
  });
  it("guests: verdict first, zero segments absent, filter scrolls, edit in sheet", () => {
    const s = read("src/components/guests/GuestsSummary.tsx");
    expect(s).toContain("data-work-verdict");
    expect(s).toContain("facts.filter(Boolean)");
    const f = read("src/components/guests/GuestFilterBar.tsx");
    expect(f).toContain("data-work-filter");
    expect(f).not.toContain("btn-primary");
    const l = read("src/components/guests/GuestListSection.tsx");
    expect(l).toContain("data-work-row");
    expect(l).toContain("data-work-sheet");
  });
  it("night primary matches verdict; invitation preview capped; one vivid operator/profile", () => {
    const d = read("src/components/Dashboard.tsx");
    expect(d).toContain('night?.state === "not-ready"');
    expect(d).toContain("data-night-door-quiet");
    expect(read("src/components/dashboard/InvitationRoom.tsx")).toContain("max-h-[480px]");
    expect(read("src/app/operator/OperatorClient.tsx").match(/btn-primary/g)).toHaveLength(1);
    expect(read("src/app/home/profile/ProfileEditor.tsx").match(/btn-primary/g)).toHaveLength(1);
  });
  it("profile deep card muted ink is deep-surface ink (axe contrast)", () => {
    expect(read("src/app/home/profile/ProfileIdentitySections.tsx")).toContain("data-work-deep-card");
    expect(css).toContain("[data-work-deep-card] .chrome-ink-2");
  });
});
