/**
 * Host menu — S8 places edition. One nav model derived from the
 * dashboard places leaf drives mobile bottom bar + desktop rail;
 * the bar is exactly the visible places (off capabilities absent,
 * confirmation-only has no Door), Share replaces Templates/Print
 * labels, no More sheet. Guest + door surfaces stay menu-free.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  HOST_MENU_DESTINATIONS,
  badgeLabel,
  destinationsFor,
  visibleDestinations,
} from "@/components/host-menu/hostMenuModel";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) =>
  fs.readFileSync(path.join(__dirname, "..", "src", p), "utf8");
const flagship = { hasHall: true, hasSeating: true, hasDoor: true, hasMeals: false };
const confirmationOnly = { hasHall: false, hasSeating: false, hasDoor: false, hasMeals: false };

describe("host menu — one nav model from places", () => {
  it("bar is Overview · Guests · Hall · Door · Share, in order", () => {
    expect(destinationsFor("bar").map((d) => d.id)).toEqual([
      "home", "guests", "invitation", "night",
    ]);
  });
  it("rail adds Settings · Duplicate · My events last (bottom)", () => {
    expect(destinationsFor("rail").map((d) => d.id)).toEqual([
      "home", "guests", "invitation", "night",
      "people-access", "settings", "duplicate", "my-events",
    ]);
    expect(new Set(HOST_MENU_DESTINATIONS.map((d) => d.id)).size).toBe(
      HOST_MENU_DESTINATIONS.length,
    );
  });
  it("confirmation-only: no Hall/Door ghost in bar or rail", () => {
    expect(visibleDestinations("bar", confirmationOnly).map((d) => d.id)).toEqual([
      "home", "guests", "invitation",
    ]);
    expect(visibleDestinations("rail", confirmationOnly).map((d) => d.id)).toEqual([
      "home", "guests", "invitation", "people-access", "settings", "duplicate", "my-events",
    ]);
    expect(visibleDestinations("bar", flagship)).toHaveLength(4);
  });
  it("place hashes are canonical; no Templates/Print/More destinations", () => {
    const href = Object.fromEntries(
      HOST_MENU_DESTINATIONS.map((d) => [d.id, d.href]),
    );
    expect(href.home).toBe("#place-home");
    expect(href.guests).toBe("#place-guests");
    expect(href.night).toBe("#place-night");
    expect(href.invitation).toBe("#place-invitation");
    expect(href["my-events"]).toBe("/home");
    expect(HOST_MENU_DESTINATIONS.map((d) => d.id)).not.toContain("templates");
    expect(HOST_MENU_DESTINATIONS.map((d) => d.id)).not.toContain("print");
    expect(HOST_MENU_DESTINATIONS.map((d) => d.id)).not.toContain("more");
  });
  it("badge: zero hides, counts cap at 99+", () => {
    expect(badgeLabel(0)).toBeNull();
    expect(badgeLabel(4)).toBe("4");
    expect(badgeLabel(120)).toBe("99+");
  });
  it("labels are language-pure EN/AR pairs", () => {
    for (const d of HOST_MENU_DESTINATIONS) {
      expect(en[d.labelKey], d.id).toMatch(/[A-Za-z]/);
      expect(en[d.labelKey], d.id).not.toMatch(/[؀-ۿ]/);
      expect(ar[d.labelKey], d.id).toMatch(/[؀-ۿ]/);
      expect(ar[d.labelKey], d.id).not.toMatch(/[A-Za-z]/);
    }
    expect(ar.menuOverview).toBe("نظرة عامة");
    expect(ar.menuInvitation).toBe("الدعوة");
  });
});

describe("host menu — surfaces", () => {
  it("guest + door pages contain no menu", () => {
    for (const p of [
      "app/invite/[token]/page.tsx",
      "app/invite/general/[eventId]/page.tsx",
      "app/door/page.tsx",
      "app/checkin/page.tsx",
      "components/InviteFlow.tsx",
      "features/door/door-view.tsx",
      "features/door/door-picker.tsx",
      "components/door/door-shell.tsx",
    ]) {
      expect(read(p), p).not.toContain("HostMenu");
      expect(read(p), p).not.toContain("host-menu");
    }
  });
  it("dashboard mounts the menu once with caps + active place", () => {
    const dash = read("components/Dashboard.tsx");
    expect(dash).toContain("<HostMenu");
    expect(dash).toContain("caps={caps}");
    expect(dash).toContain("activePlace={place.active}");
    expect(read("app/events/[id]/page.tsx")).toContain("hasBottomBar");
  });
  it("menu chrome is print-hidden, logical-property only, no scroll-spy/sheet", () => {
    const menu = read("components/host-menu/HostMenu.tsx");
    expect(menu).toContain("print:hidden");
    expect(menu).not.toMatch(/\b(ml-|mr-|pl-|pr-|text-left|text-right|left-|right-)/);
    expect(menu).not.toContain("IntersectionObserver");
    expect(menu).not.toContain("sheetRow");
    const css = read("app/globals.css");
    expect(css).toContain("--host-bar-h");
    expect(css).toMatch(/\.ai-icon\[data-bottom-bar="true"\]/);
  });
});
