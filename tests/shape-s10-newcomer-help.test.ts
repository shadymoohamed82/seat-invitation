/**
 * Shape S10 — newcomer help finish (plan §5, §6 S10).
 * Help as "I want to…" journeys (≤4 steps, ending on real
 * screens), empty states that teach by example with the action
 * attached, one contextual teddy hint at a time (dismissible,
 * never repeats), ⌘K for returners, and the first-visit made
 * thing without ever opening a help page.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EMPTY_COPY, HELP_JOURNEYS, helpJourneys } from "@/lib/help-journeys";
import {
  CONTEXTUAL_HINTS,
  hintStorageKey,
  pickHint,
} from "@/lib/contextual-hints";
import { filterPalette } from "@/components/host-menu/CommandPalette";
import { homePaletteItems } from "@/app/home/HomeCommandPalette";
import { getDict } from "@/lib/i18n";

const root = path.join(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");
const ARABIC = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;

/** Real routes a journey step may land on (no invented screens). */
const REAL = new Set([
  "/studio", "/templates", "/home", "/home#events", "/events/new",
  "/events", "/prepared", "/help", "/halls", "/team",
]);

describe("S10 help journeys", () => {
  it("five journeys in the person's words, each ≤4 steps", () => {
    expect(HELP_JOURNEYS.map((j) => j.id)).toEqual([
      "make", "send", "replies", "door", "reuse",
    ]);
    for (const j of HELP_JOURNEYS) {
      expect(j.steps.length, j.id).toBeGreaterThanOrEqual(2);
      expect(j.steps.length, j.id).toBeLessThanOrEqual(4);
      expect(REAL.has(j.href), `${j.id} ${j.href}`).toBe(true);
      // Ends on a real screen, not on help itself.
      expect(j.href).not.toBe("/help");
    }
  });

  it("EN pure English, AR pure Arabic", () => {
    for (const j of helpJourneys("en")) {
      expect(ARABIC.test(j.title + j.steps.map((s) => s.label).join(" ")), j.id).toBe(false);
    }
    for (const j of helpJourneys("ar")) {
      // Hrefs are URLs (allowed); words must be Arabic.
      expect(LATIN.test(j.title), j.id).toBe(false);
      for (const s of j.steps) expect(LATIN.test(s.label), `${j.id} ${s.label}`).toBe(false);
    }
  });

  it("/help renders journeys, old generic checklist gone", () => {
    const page = read("src/app/help/page.tsx");
    expect(page).toContain("helpJourneys");
    expect(page).toContain('id="journeys"');
    expect(page).not.toContain("getting-started-checklist");
    expect(page).not.toContain("CHECKLIST");
  });
});

describe("S10 contextual teddy hint discipline", () => {
  it("one at a time: first undismissed wins, dismissed never returns", () => {
    const home = CONTEXTUAL_HINTS.filter((h) => h.surface === "home");
    expect(home.length).toBeGreaterThanOrEqual(2);
    expect(pickHint("home", new Set())?.id).toBe(home[0].id);
    expect(pickHint("home", new Set([home[0].id]))?.id).toBe(home[1].id);
    expect(pickHint("home", new Set(home.map((h) => h.id)))).toBeNull();
    expect(pickHint("prepared", new Set())?.surface).toBe("prepared");
  });

  it("storage key is per hint id, stable", () => {
    expect(hintStorageKey("home-send-one-first")).toBe("si-hint-dismissed:home-send-one-first");
  });

  it("hint copy EN/AR pure, teddy never named", () => {
    for (const h of CONTEXTUAL_HINTS) {
      expect(ARABIC.test(h.en.text + (h.en.action ?? "")), h.id).toBe(false);
      expect(LATIN.test(h.ar.text), h.id).toBe(false);
      if (h.ar.action) expect(LATIN.test(h.ar.action), h.id).toBe(false);
    }
    const all = read("src/lib/contextual-hints.ts") + read("src/components/help/ContextualHint.tsx");
    expect(all).not.toMatch(/teddy named|his name is/i);
  });

  it("mounted only in organizer rooms — never guest/door/formal", () => {
    const mounts: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const p = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".tsx") && read(p).includes("<ContextualHint"))
          mounts.push(p);
      }
    };
    walk("src/app");
    walk("src/components");
    // Home hint waits until an occasion exists (no duplicate voice).
    expect(read("src/app/home/page.tsx")).toContain(
      "home.upcoming.length + home.past.length > 0",
    );
    expect(mounts.sort()).toEqual([
      "src/app/home/page.tsx",
      "src/app/prepared/page.tsx",
    ]);
  });

  it("component dismisses persistently and renders one hint", () => {
    const c = read("src/components/help/ContextualHint.tsx");
    expect(c).toContain("hintStorageKey");
    expect(c).toContain("localStorage.setItem");
    expect(c).toContain("pickHint");
    expect(c).toContain("data-contextual-hint");
  });
});

describe("S10 empty states teach by example", () => {
  it("shared teaching empty state: example + one action", () => {
    const c = read("src/components/help/TeachingEmptyState.tsx");
    expect(c).toContain("data-teaching-empty");
    expect(c).toContain("example");
    expect(c).toContain("SeatMascot");
  });

  it("zero occasions on /home teaches with sample + studio action", () => {
    const home = read("src/app/home/page.tsx");
    expect(home).toContain("<TeachingEmptyState");
    expect(home).toContain('href: "/studio"');
    expect(home).not.toContain("{dict.homeNoEventsWhat}</p>");
  });

  it("zero guests teaches send-to-one-person-first", () => {
    const guests = read("src/components/guests/GuestListSection.tsx");
    expect(guests).toContain("<TeachingEmptyState");
    expect(EMPTY_COPY.en.guestsExample).toContain("one person first");
    expect(ARABIC.test(EMPTY_COPY.ar.guestsExample)).toBe(true);
    expect(LATIN.test(EMPTY_COPY.ar.guestsExample)).toBe(false);
    expect(ARABIC.test(EMPTY_COPY.en.occasionsExample)).toBe(false);
    expect(LATIN.test(EMPTY_COPY.ar.occasionsExample)).toBe(false);
  });
});

describe("S10 ⌘K for returners + first visit", () => {
  it("home palette reaches studio and help journeys", () => {
    const items = homePaletteItems(getDict("en"), true, []);
    expect(items.map((i) => i.href)).toContain("/studio");
    expect(items.map((i) => i.href)).toContain("/help#journeys");
  });

  it("filter ignores case, Arabic diacritics and tatweel", () => {
    const items = [
      { id: "a", label: "قاعاتي", href: "#my-halls" },
      { id: "b", label: "Templates", href: "/templates" },
    ];
    expect(filterPalette(items, "قَاعَات").map((i) => i.id)).toEqual(["a"]);
    expect(filterPalette(items, "قاعــات").map((i) => i.id)).toEqual(["a"]);
    expect(filterPalette(items, "TEMP").map((i) => i.id)).toEqual(["b"]);
  });

  it("first visit: landing gold goes to studio, no help page needed", () => {
    const landing = read("src/app/page.tsx");
    expect(landing).toContain('href="/studio"');
    const welcome = read("src/components/studio/StudioWelcome.tsx");
    expect(welcome).toContain("data-studio-welcome");
  });
});
