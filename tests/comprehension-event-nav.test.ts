/**
 * Comprehension slice C — inside-an-event navigation.
 * A stranger must read: which event, back to My events, sections
 * named by the heading they land on, pages/actions divided from
 * sections, exactly one gold next step, active never colour alone.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
const read = (p: string) => readFileSync(p, "utf8");
const header = read("src/components/dashboard/DashboardHeader.tsx");
const menu = read("src/components/host-menu/HostMenu.tsx");
const frame = read("src/components/design/FrameNavItem.tsx");
const host = read("src/components/NavSpine.tsx");

describe("event workspace frame", () => {
  it("back path: My events link above the event title, not a pill", () => {
    expect(header).toContain('href="/home"');
    expect(header).toContain("dict.menuMyEvents");
    expect(header).not.toContain("dict.navOrganizerHome");
    expect(header.indexOf("dict.menuMyEvents")).toBeLessThan(header.indexOf("<h1"));
  });
  it("place named in plain words, no Dashboard jargon eyebrow", () => {
    expect(header).toContain("dict.menuOverview");
    expect(header).not.toContain("{dict.dashboard} ·");
  });
  it("pills are pages/actions in job order, invitation first and findable", () => {
    const order = ["dict.invitationLinks", "dict.guests", "dict.eventSettings",
      "dict.doorCheckIn", "dict.reportTitle"].map((k) => header.indexOf(k));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(header).toContain('id: "settings-link"');
    expect(header).toContain("#dashboard-share");
  });
  it("exactly one gold next step (invitation; demo setup on demo)", () => {
    expect(header.match(/btn-gold/g)).toHaveLength(1);
    expect(header).toContain("isDemo ? undefined : goldCls");
  });
  it("sections named by the heading landed on, short word only as hint/bar", () => {
    for (const k of ["dashGroupTonight", "dashGroupGuests", "dashGroupSeating",
      "dashGroupShare", "dashGroupAccess"]) expect(menu).toContain(k);
    expect(menu).toContain("hint={hintOf(d)}");
    expect(menu).toContain("ariaLabel=");
    expect(menu).toContain("dict.menuLabel");
  });
  it("exactly one rail item lit: print is an action, never active", () => {
    expect(menu).not.toContain('d.id === "templates" || d.id === "print"');
    expect(menu).toContain('d.id === "templates" && current === "more"');
  });
  it("mobile sheet: event named, My events first", () => {
    expect(menu.indexOf('d.id === "my-events").map(sheetRow)'))
      .toBeLessThan(menu.indexOf('d.id !== "my-events").map(sheetRow)'));
    expect(menu).toContain("{eventName}");
  });
  it("active is never colour alone; hint + spoken full name exist", () => {
    expect(frame).toContain("data-frame-active-marker");
    expect(frame).toContain('"aria-current"');
    expect(frame).toContain("ariaLabel");
    expect(frame).toContain("min-h-14");
  });
  it("deep event pages: gold New event yields inside an event; crumb back is My events", () => {
    expect(host).toContain('pathname.startsWith("/events/")');
    expect(host).toContain("parent ? copy.occasionsBusiness : copy.today");
    expect(host).toContain('d.id === "create" && active !== "create" && !insideEvent');
  });
  it("seating off leaves no ghost section or menu destination", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("hasSeating={d.seating}");
    expect(dash).toContain('{d.seating && (');
    expect(menu).toContain('hasSeating || d.id !== "hall"');
  });
  it("labels reused are language-pure EN/AR pairs", () => {
    for (const k of ["menuMyEvents", "menuOverview", "invitationLinks", "guests",
      "dashGroupTonight", "dashGroupSeating", "dashGroupAccess"] as const) {
      expect(en[k], k).toMatch(/[A-Za-z]/);
      expect(en[k], k).not.toMatch(/[؀-ۿ]/);
      expect(ar[k], k).toMatch(/[؀-ۿ]/);
      expect(ar[k], k).not.toMatch(/[A-Za-z]/);
    }
  });
});
