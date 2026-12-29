/**
 * Design29 lane C — organizer/studio cohesion.
 * One verdict/notice/field primitive (room-state), bento room
 * cards, skeletons shaped like the Home room that arrives,
 * error/success at the point of action, no bare counters, no
 * raw-white/hex/opacity-faded text in studio or dashboard.
 * Characterisation: Night absent door-off, preview=published
 * untouched, counts keep their units, no copy changed.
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
import { LanguageProvider } from "@/components/LanguageProvider";
import RoomDoors, { PhaseLine } from "@/components/dashboard/RoomDoors";
import ExceptionInbox from "@/components/dashboard/ExceptionInbox";
import { StateNotice, VerdictLine } from "@/components/shared/room-state";
import type { PlaceCaps } from "@/components/dashboard/dashboardPlaces";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");
const flagship: PlaceCaps = { hasHall: true, hasSeating: true, hasDoor: true, hasMeals: true };
const doorOff: PlaceCaps = { hasHall: false, hasSeating: false, hasDoor: false, hasMeals: false };
const future = new Date(Date.now() + 60 * 86400_000).toISOString();

function render(lang: "en" | "ar", el: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, { initialLang: lang, initialDict: getDict(lang) }, el),
  );
}

describe("lane C — bento room cards, Night absent door-off", () => {
  it("door-off: two spatial cards, Guests wide, no Night ghost (EN+AR)", () => {
    for (const lang of ["en", "ar"] as const) {
      const html = render(lang, React.createElement(RoomDoors, { caps: doorOff } as never));
      expect(html).toContain('data-room-doors="2"');
      expect(html).not.toContain('data-room-door="night"');
      expect(html.match(/chrome-card/g)).toHaveLength(2);
      expect(html).toContain("sm:col-span-2");
      expect(html).toContain(getDict(lang).menuGuests.replace("&", "&amp;"));
    }
  });
  it("door-on: three cards, Night present with its state line", () => {
    const html = render("en", React.createElement(RoomDoors, { caps: flagship } as never));
    expect(html).toContain('data-room-doors="3"');
    expect(html).toContain('data-room-door="night"');
    expect(html).toContain("Door check-in and your door team");
  });
});

describe("lane C — one verdict, one notice", () => {
  it("verdict is the confident 22px line; phase line uses it", () => {
    const html = render("ar", React.createElement(PhaseLine, { phase: "before" }));
    expect(html).toContain('data-phase-line="before"');
    expect(html).toContain("text-[22px]");
    expect(html).toContain("كل حاجة بتتجهز.");
  });
  it("no dashboard/studio surface re-copies the old 20px verdict", () => {
    for (const dir of ["src/components/dashboard", "src/components/studio"]) {
      for (const f of fs.readdirSync(dir)) {
        if (f.endsWith(".tsx")) expect(read(`${dir}/${f}`), f).not.toContain("text-[20px]");
      }
    }
  });
  it("notice: danger is an alert, success a status, token edge only", () => {
    const danger = renderToStaticMarkup(
      React.createElement(StateNotice, { tone: "danger", children: "Nope — try again." }));
    expect(danger).toContain('role="alert"');
    expect(danger).toContain("var(--chrome-danger)");
    const ok = renderToStaticMarkup(
      React.createElement(StateNotice, { tone: "success", children: "Saved." }));
    expect(ok).toContain('role="status"');
    expect(ok).toContain("var(--chrome-success)");
    expect(renderToStaticMarkup(React.createElement(VerdictLine, { children: "Ready." })))
      .toContain("text-[22px]");
  });
  it("point-of-action notices replace the copied boxes + raw red", () => {
    for (const f of [
      "src/components/dashboard/BulkSeating.tsx",
      "src/components/dashboard/ApprovalQueue.tsx",
      "src/components/dashboard/SeatingRuleAddForm.tsx",
      "src/components/dashboard/SeatingRulesList.tsx",
      "src/components/dashboard/ShareLinkSheet.tsx",
      "src/components/studio/StudioClient.tsx",
      "src/components/studio/StudioShare.tsx",
      "src/components/studio/studio-publish-flow.tsx",
    ]) {
      const src = read(f);
      expect(src, f).toContain("StateNotice");
      expect(src, f).not.toContain("text-red-");
      expect(src, f).not.toContain('rounded-xl border p-3 text-sm font-bold');
    }
  });
});

describe("lane C — skeletons shaped like the room that arrives", () => {
  it("dashboard skeleton: verdict + needs rows + bento cards, no KPI tiles/constellation", () => {
    const src = read("src/components/dashboard/DashboardStates.tsx");
    expect(src).not.toContain("TableConstellation");
    expect(src).not.toContain("grid-cols-4");
    expect(src).toContain("sm:col-span-2");
    const route = read("src/components/shared/RouteSkeleton.tsx");
    const dash = route.slice(route.indexOf('case "dashboard"'), route.indexOf('case "guests"'));
    expect(dash).not.toContain("<Stats />");
    expect(dash).toContain("sm:col-span-2");
  });
});

describe("lane C — empty state next step, counters, fields", () => {
  it("calm empty carries one next step to Guests (EN+AR), 44px", () => {
    for (const lang of ["en", "ar"] as const) {
      const html = render(lang, React.createElement(ExceptionInbox, {
        guests: [] as never, seatRequests: 0, eventDate: future,
        eventId: "e1", eventName: "Occasion", onApprove: () => {},
      } as never));
      expect(html).toContain(getDict(lang).calmInboxEmpty);
      expect(html).toContain('href="#place-guests"');
      expect(html).toContain("min-h-11");
      expect(html).toContain(getDict(lang).menuGuests.replace("&", "&amp;"));
    }
  });
  it("seat-request title carries no bare counter", () => {
    expect(read("src/components/dashboard/ApprovalQueue.tsx"))
      .not.toContain("{requests.length}");
  });
  it("studio/dashboard: no raw white field, hex fallback or faded text", () => {
    // Named exclusions: the WhatsApp share card and the QR tile
    // are paper-white by truth (preview = what guests see).
    const excluded = new Set(["StudioShareCard.tsx", "ShareLinkSheet.tsx"]);
    for (const dir of ["src/components/dashboard", "src/components/studio"]) {
      for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith(".tsx") || excluded.has(f)) continue;
        const src = read(`${dir}/${f}`);
        expect(src, f).not.toContain("bg-white");
        expect(src, f).not.toMatch(/#3B2A1E|#C9A227/);
        expect(src, f).not.toMatch(/(?<!disabled:)opacity-(50|60|70|75|80|90)\b/);
      }
    }
  });
  it("44px floors: needs rows, snooze, night-report copy", () => {
    expect(read("src/components/dashboard/ExceptionInbox.tsx")).not.toContain("min-h-9");
    expect(read("src/components/dashboard/ProducerCards.tsx")).toContain("min-w-11");
    expect(read("src/components/dashboard/NightReport.tsx")).toContain("min-h-11");
  });
});
