/**
 * Platform map gate (2026-12-17). Shady entered the platform and
 * could not tell who goes where or what he was supposed to do.
 * This test makes that structurally impossible to repeat quietly:
 * every page route must sit on the one canonical map
 * (src/lib/platform-map.ts) under exactly one plain door, with a
 * plain-words name and purpose in both languages. A new page that
 * is not on the map fails here until someone decides where it
 * belongs and what a stranger should understand from its name.
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  breadcrumbForPath,
  destinationForPath,
  doorForPath,
  OPERATOR_ROUTES,
  PLATFORM_MAP,
} from "@/lib/platform-map";

function pageRoutes(dir: string, prefix = ""): string[] {
  const routes: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      routes.push(...pageRoutes(join(dir, entry.name), `${prefix}/${entry.name}`));
    } else if (entry.name === "page.tsx") {
      routes.push(prefix === "" ? "/" : prefix);
    }
  }
  return routes;
}

const ARABIC = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;

describe("platform map", () => {
  const routes = pageRoutes(join(process.cwd(), "src/app"));
  const mapped = PLATFORM_MAP.flatMap((door) =>
    door.destinations.map((d) => d.route),
  );

  it("every page route is on the map exactly once (or operator-only)", () => {
    for (const route of routes) {
      const onMap = mapped.filter((r) => r === route).length;
      const operator = (OPERATOR_ROUTES as readonly string[]).includes(route);
      expect(onMap + (operator ? 1 : 0), `route ${route}`).toBe(1);
    }
  });

  it("the map names no route that does not exist", () => {
    for (const route of mapped) {
      expect(routes, `mapped route ${route}`).toContain(route);
    }
  });

  it("three plain doors, named by who you are", () => {
    expect(PLATFORM_MAP.map((d) => d.id)).toEqual(["organiser", "guest", "door"]);
    for (const door of PLATFORM_MAP) {
      expect(door.en.length).toBeGreaterThan(3);
      expect(ARABIC.test(door.ar)).toBe(true);
      expect(LATIN.test(door.ar)).toBe(false);
      expect(ARABIC.test(door.en)).toBe(false);
    }
  });

  it("every destination explains itself plainly in both languages", () => {
    for (const door of PLATFORM_MAP) {
      for (const d of door.destinations) {
        expect(d.en.length, d.route).toBeGreaterThan(3);
        expect(d.whatEn.length, d.route).toBeGreaterThan(10);
        expect(ARABIC.test(d.ar), d.route).toBe(true);
        expect(ARABIC.test(d.whatAr), d.route).toBe(true);
        // Language purity: Arabic copy carries no Latin words.
        expect(LATIN.test(d.ar.replace(/\bQR\b/g, "")), d.route).toBe(false);
        expect(LATIN.test(d.whatAr.replace(/\bQR\b/g, "")), d.route).toBe(false);
        expect(ARABIC.test(d.en), d.route).toBe(false);
        expect(ARABIC.test(d.whatEn), d.route).toBe(false);
      }
    }
  });

  it("guest and door copy never mentions price or accounts as a duty", () => {
    for (const door of PLATFORM_MAP.filter((d) => d.id !== "organiser")) {
      for (const d of door.destinations) {
        expect(d.whatEn.toLowerCase()).not.toMatch(/price|pay|subscribe/);
        expect(d.whatAr).not.toMatch(/سعر|ادفع|اشتراك/);
      }
    }
  });

  it("listed destinations have a real href to a mapped route", () => {
    for (const door of PLATFORM_MAP) {
      for (const d of door.destinations.filter((x) => x.listed)) {
        expect(d.href, d.route).toBeTruthy();
        expect(destinationForPath(d.href as string), d.route).not.toBeNull();
      }
    }
  });

  it("door resolution: static beats parameterised, operator is ours", () => {
    expect(doorForPath("/events/new")).toBe("organiser");
    expect(destinationForPath("/events/new")?.destination.route).toBe("/events/new");
    expect(doorForPath("/events/abc-123/guests")).toBe("organiser");
    expect(doorForPath("/invite/some-token")).toBe("guest");
    expect(doorForPath("/invite/general/abc-123")).toBe("guest");
    expect(doorForPath("/door")).toBe("door");
    expect(doorForPath("/operator")).toBe("operator");
    expect(doorForPath("/no-such-page")).toBeNull();
  });

  it("breadcrumb: door then page, current marked and never self-linked", () => {
    const crumbs = breadcrumbForPath("/events/abc-123/guests");
    expect(crumbs).toHaveLength(2);
    expect(crumbs[0].current).toBe(false);
    expect(crumbs[0].href).toBeTruthy();
    expect(crumbs[1].current).toBe(true);
    expect(crumbs[1].href).toBeNull();
    expect(breadcrumbForPath("/no-such-page")).toEqual([]);
  });
});
