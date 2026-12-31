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
    expect(header).toContain('href={localizedHref("/home", lang)}');
    expect(header).toContain("dict.menuMyEvents");
    expect(header).not.toContain("dict.navOrganizerHome");
    expect(header.indexOf("dict.menuMyEvents")).toBeLessThan(header.indexOf("<h1"));
  });
  it("place named in plain words, no Dashboard jargon eyebrow", () => {
    // Transform2: the repeated "Home · Live" eyebrow is deleted;
    // the rooms nav names the place in plain words instead.
    expect(header).not.toContain("dict.menuHome");
    expect(header).not.toContain("dict.live");
    expect(header).not.toContain("{dict.dashboard} ·");
    expect(menu).toContain("dict[d.labelKey]");
  });
  it("pills are pages/actions only; Guests/Share/Door are places (S8, declutter4 delete pass)", () => {
    const order = ["dict.eventSettings",
      "dict.reportTitle"].map((k) => header.indexOf(k));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(header).toContain('id="settings-link"');
    expect(header).not.toContain("dict.invitationLinks");
    expect(header).not.toContain("#dashboard-share");
  });
  it("no gold in the slim bar; the room owns the next step", () => {
    expect(header.match(/btn-gold/g) ?? []).toHaveLength(0);
    expect(header).toContain("min-h-12");
  });
  it("places named by the heading landed on (S8 single source)", () => {
    expect(menu).toContain("visibleDestinations");
    expect(menu).toContain("dict[d.labelKey]");
    expect(menu).toContain("dict.menuLabel");
    expect(menu).toContain("{eventName}");
  });
  it("exactly one place lit, from activePlace — no scroll-spy, no sheet", () => {
    expect(menu).toContain("activePlace === d.place");
    expect(menu).not.toContain("IntersectionObserver");
    expect(menu).not.toContain("sheetRow");
    expect(menu).not.toContain("templates");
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
    expect(dash).toContain("caps={caps}");
    expect(dash).toContain("{caps.hasHall && venue && (");
    // Design41 S4: Night room gate is nightVisible(caps) — door
    // truth derived from caps in dashboardPlaces, same no-ghost law.
    expect(dash).toContain("{nightVisible(caps) && (");
    expect(dash).not.toContain("{caps.hasDoor && (");
    expect(menu).toContain("visibleDestinations");
  });
  it("labels reused are language-pure EN/AR pairs", () => {
    for (const k of ["menuMyEvents", "menuHome", "invitationLinks", "guests",
      "menuGuests", "menuInvitation", "menuNight"] as const) {
      expect(en[k], k).toMatch(/[A-Za-z]/);
      expect(en[k], k).not.toMatch(/[؀-ۿ]/);
      expect(ar[k], k).toMatch(/[؀-ۿ]/);
      expect(ar[k], k).not.toMatch(/[A-Za-z]/);
    }
  });
});
