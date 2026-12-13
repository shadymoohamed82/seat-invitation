/**
 * Details Wave 2, Slice 4 — /home division.
 *
 * Pinned here (audit Screen D /home + Wave 2 table; decisions:
 * finished-events tab now, archiving later, "my halls" division
 * now — shell only, full my-halls home is its own later round):
 *
 * - Upcoming | Finished split: the boundary is the event DATE
 *   passed at the venue (Africa/Cairo, the shared days-to-go
 *   rule) — an event earlier today is still tonight/upcoming,
 *   never finished; yesterday at the venue is finished even
 *   while UTC still calls it today. Finished never in Upcoming.
 * - Search above the cards, Arabic-tolerant basics (ة/ه, ي/ى,
 *   hamza forms, diacritics/tatweel, Arabic-Indic digits),
 *   token-AND over name + venue + date.
 * - Section order in the rendered division: search, segmented,
 *   Upcoming panel, My templates, My halls, Finished panel —
 *   templates above Finished, finished hidden until its tab.
 * - New copy exists in both languages (purity suite scans it).
 */
import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getDict } from "@/lib/i18n";
import { homeEventState } from "@/app/home/organizer-home";
import {
  homeEventSearchText,
  matchesSearchText,
  normalizeSearchText,
} from "@/app/home/home-division";
import HomeDivision from "@/app/home/HomeDivision";
import HomeHalls from "@/app/home/HomeHalls";

Object.assign(globalThis, { React });
const en = getDict("en");
const ar = getDict("ar");

describe("homeEventState — venue-timezone date boundary", () => {
  it("an event earlier today (venue) is tonight, not finished", () => {
    // 10:00 UTC = 12:00 Cairo; the 09:00 wall-time event is today.
    const now = new Date("2026-12-12T10:00:00Z");
    expect(homeEventState({ date: "2026-12-12T09:00:00" }, now)).toBe("tonight");
    expect(homeEventState({ date: "2026-12-12T19:00:00" }, now)).toBe("tonight");
  });

  it("yesterday at the venue is finished even while UTC is still that day", () => {
    // 22:30 UTC on the 12th = 00:30 Cairo on the 13th.
    const now = new Date("2026-12-12T22:30:00Z");
    expect(homeEventState({ date: "2026-12-12T19:00:00" }, now)).toBe("finished");
    expect(homeEventState({ date: "2026-12-13T19:00:00" }, now)).toBe("tonight");
    expect(homeEventState({ date: "2026-12-14T19:00:00" }, now)).toBe("upcoming");
  });

  it("finished is never upcoming; unreadable stays upcoming", () => {
    const now = new Date("2026-12-12T10:00:00Z");
    expect(homeEventState({ date: "2020-01-10T19:00:00" }, now)).toBe("finished");
    expect(homeEventState({ date: "not-a-date" }, now)).toBe("upcoming");
  });
});

describe("home search — Arabic-tolerant basics", () => {
  const text = homeEventSearchText({
    name: "حفلة الشركة السنوية",
    venueName: "قاعة النيل الكبرى",
    date: "2027-03-12T19:00:00",
  });

  it("ة/ه, ي/ى and hamza variants match", () => {
    expect(matchesSearchText(text, "حفله الشركه")).toBe(true);
    expect(matchesSearchText(text, "الكبرى")).toBe(true);
    expect(matchesSearchText(text, "الكبري")).toBe(true);
    expect(matchesSearchText(normalizeSearchText("إفطار رمضان"), "افطار")).toBe(true);
  });

  it("diacritics and tatweel in the query are forgiven", () => {
    expect(matchesSearchText(text, "حَفْلَة")).toBe(true);
    expect(matchesSearchText(text, "حفلــة")).toBe(true);
  });

  it("Arabic-Indic digits match the date; tokens are ANDed", () => {
    expect(matchesSearchText(text, "٢٠٢٧")).toBe(true);
    expect(matchesSearchText(text, "النيل 2027")).toBe(true);
    expect(matchesSearchText(text, "النيل 2028")).toBe(false);
    expect(matchesSearchText(text, "")).toBe(true);
    expect(matchesSearchText(text, "فرح")).toBe(false);
  });

  it("Latin names match case-insensitively", () => {
    const latin = homeEventSearchText({
      name: "Meridian Annual Dinner",
      venueName: "Grand Hall",
      date: "2027-03-12T19:00:00",
    });
    expect(matchesSearchText(latin, "meridian grand")).toBe(true);
    expect(matchesSearchText(latin, "MERIDIAN")).toBe(true);
  });
});

describe("HomeDivision — order, segmented, honest empties", () => {
  const labels = {
    upcoming: en.homeUpcoming,
    finished: en.homeFinished,
    searchLabel: en.homeSearchLabel,
    searchPlaceholder: en.homeSearchPlaceholder,
    clear: en.homeSearchClear,
    noUpcoming: en.homeNoUpcoming,
    noFinished: en.homeNoFinished,
    noResults: en.homeNoSearchResults,
  };
  const item = (id: string, name: string) => ({
    id,
    searchText: homeEventSearchText({ name, venueName: null, date: "2027-03-12T19:00:00" }),
    node: React.createElement("article", { key: id }, name),
  });
  const html = renderToStaticMarkup(
    React.createElement(HomeDivision, {
      labels,
      upcoming: [item("u1", "Upcoming Gala")],
      finished: [item("f1", "Finished Gala")],
      templates: React.createElement("section", null, "TEMPLATES-SLOT"),
      halls: React.createElement("section", null, "HALLS-SLOT"),
    }),
  );

  it("order: search, segmented, upcoming, templates, halls, finished", () => {
    const at = (s: string) => html.indexOf(s);
    expect(at(en.homeSearchPlaceholder)).toBeGreaterThan(-1);
    expect(at(en.homeSearchPlaceholder)).toBeLessThan(at('role="tablist"'));
    expect(at('role="tablist"')).toBeLessThan(at("Upcoming Gala"));
    expect(at("Upcoming Gala")).toBeLessThan(at("TEMPLATES-SLOT"));
    expect(at("TEMPLATES-SLOT")).toBeLessThan(at("HALLS-SLOT"));
    // My templates above Finished (audit Screen D).
    expect(at("HALLS-SLOT")).toBeLessThan(at("Finished Gala"));
  });

  it("segmented shows both tabs with counts; finished starts hidden", () => {
    expect(html).toContain(en.homeUpcoming);
    expect(html).toContain(en.homeFinished);
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-selected="false"');
    const finishedPanel = html.slice(html.indexOf('id="home-panel-finished"'));
    expect(finishedPanel.slice(0, 200)).toContain("hidden");
  });

  it("empty lists say so in words, per tab", () => {
    const empty = renderToStaticMarkup(
      React.createElement(HomeDivision, {
        labels,
        upcoming: [],
        finished: [],
        templates: null,
        halls: null,
      }),
    );
    expect(empty).toContain(en.homeNoUpcoming);
    expect(empty).toContain(en.homeNoFinished);
  });
});

describe("My halls shell + new copy, both languages", () => {
  it("honest empty state, no fake halls, one next action", () => {
    for (const dict of [en, ar]) {
      const html = renderToStaticMarkup(
        React.createElement(HomeHalls, { dict }),
      );
      expect(html).toContain(dict.homeHallsTitle);
      expect(html).toContain(dict.homeHallsEmpty);
      // Wave 3 Slice 3: the builder exists now — the empty state's
      // one action is Add my hall, not start-an-event.
      expect(html).toContain('href="/halls/new"');
    }
  });

  it("every new key exists in EN and AR", () => {
    const keys = [
      "homeFinished",
      "homeSearchLabel",
      "homeSearchPlaceholder",
      "homeSearchClear",
      "homeNoFinished",
      "homeNoSearchResults",
      "homeHallsTitle",
      "homeHallsEmpty",
      "homeHallsAction",
      "homeTemplatesEmpty",
    ] as const;
    for (const key of keys) {
      expect(en[key].length).toBeGreaterThan(0);
      expect(ar[key].length).toBeGreaterThan(0);
    }
  });
});
