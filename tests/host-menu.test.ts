/**
 * Details Wave 2 slice 5 — host menu (Screen M).
 * One nav model drives mobile bottom bar + More sheet + desktop
 * rail; anchors only into the dashboard groups (slice 3). Guest +
 * door surfaces stay menu-free; the AI robot floats above the bar.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  HOST_MENU_DESTINATIONS,
  badgeLabel,
  currentDestinationForGroup,
  destinationsFor,
} from "@/components/host-menu/hostMenuModel";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) =>
  fs.readFileSync(path.join(__dirname, "..", "src", p), "utf8");

describe("host menu — one nav model", () => {
  it("bar is Overview · Guests · Hall · Door · More, in order", () => {
    expect(destinationsFor("bar").map((d) => d.id)).toEqual([
      "overview", "guests", "hall", "door", "more",
    ]);
  });
  it("More sheet is Settings · Templates · Print · Duplicate · My events", () => {
    expect(destinationsFor("more").map((d) => d.id)).toEqual([
      "settings", "templates", "print", "duplicate", "my-events",
    ]);
  });
  it("rail reuses the same destinations, My events last (bottom)", () => {
    const rail = destinationsFor("rail").map((d) => d.id);
    expect(rail).toEqual([
      "overview", "guests", "hall", "door",
      "settings", "templates", "print", "duplicate", "my-events",
    ]);
    expect(new Set(HOST_MENU_DESTINATIONS.map((d) => d.id)).size).toBe(
      HOST_MENU_DESTINATIONS.length,
    );
  });
  it("anchor map lands in existing dashboard groups only", () => {
    const href = Object.fromEntries(
      HOST_MENU_DESTINATIONS.map((d) => [d.id, d.href]),
    );
    expect(href.overview).toBe("#dashboard-tonight");
    expect(href.guests).toBe("#dashboard-guests");
    expect(href.hall).toBe("#dashboard-seating");
    expect(href.door).toBe("#dashboard-access");
    expect(href.templates).toBe("#dashboard-share");
    expect(href.print).toBe("#dashboard-share");
    expect(href["my-events"]).toBe("/home");
  });
  it("scroll-spy group resolves to the current destination", () => {
    expect(currentDestinationForGroup("tonight")).toBe("overview");
    expect(currentDestinationForGroup("guests")).toBe("guests");
    expect(currentDestinationForGroup("seating")).toBe("hall");
    expect(currentDestinationForGroup("access")).toBe("door");
    expect(currentDestinationForGroup("share")).toBe("more");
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
    expect(ar.menuMore).toBe("المزيد");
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
  it("dashboard mounts the menu once and registers the bottom bar for the robot", () => {
    expect(read("components/Dashboard.tsx")).toContain("<HostMenu");
    expect(read("app/events/[id]/page.tsx")).toContain("hasBottomBar");
  });
  it("menu chrome is print-hidden and logical-property only", () => {
    const menu = read("components/host-menu/HostMenu.tsx");
    expect(menu).toContain("print:hidden");
    expect(menu).not.toMatch(/\b(ml-|mr-|pl-|pr-|text-left|text-right|left-|right-)/);
    const css = read("app/globals.css");
    expect(css).toContain("--host-bar-h");
    // Robot sits above the bar below lg, returns to corner at rail width.
    expect(css).toMatch(/\.ai-icon\[data-bottom-bar="true"\]/);
  });
});
