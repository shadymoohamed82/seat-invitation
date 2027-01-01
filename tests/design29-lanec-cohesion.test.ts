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
import { visiblePlaces } from "@/components/dashboard/dashboardPlaces";
import ExceptionInbox from "@/components/dashboard/ExceptionInbox";
import { StateNotice, VerdictLine } from "@/components/shared/room-state";
import { PhaseLine } from "@/components/dashboard/DashboardStates";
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

describe("lane C — rooms by data, Night absent door-off (Rebuild38: no room-door cards)", () => {
  it("door-off: three rooms, no Night ghost; door-on adds Night", () => {
    expect(visiblePlaces(doorOff).map((p) => p.id)).toEqual(["home", "guests", "invitation"]);
    expect(visiblePlaces(flagship).map((p) => p.id)).toEqual(["home", "guests", "invitation", "night"]);
    expect(read("src/components/Dashboard.tsx")).not.toContain("RoomDoors");
  });
});

describe("lane C — one verdict, one notice", () => {
  it("verdict is the Design40 sys-verdict (28px title) line; phase line uses it", () => {
    const html = render("ar", React.createElement(VerdictLine, { dataAttrs: { "data-phase-line": "before" }, children: getDict("ar").phaseBefore }));
    // Product41 delete-first: PhaseLine folded into DashboardStates;
    // Dashboard renders it as the headline fallback. Pin both seams
    // and the real component's behaviour for every phase (AR + EN),
    // stronger than the old Dashboard-source string pin.
    expect(read("src/components/dashboard/DashboardStates.tsx"))
      .toContain('dataAttrs={{ "data-phase-line": phase }}');
    expect(read("src/components/Dashboard.tsx"))
      .toContain("fallback={<PhaseLine phase={phase} />}");
    expect(fs.existsSync(path.resolve("src/components/dashboard/PhaseLine.tsx"))).toBe(false);
    for (const [phase, label] of [
      ["before", "كل حاجة بتتجهز."],
      ["during", "المناسبة شغالة دلوقتي."],
      ["after", "خلصت — شكرًا لكم."],
    ] as const) {
      const phaseHtml = render("ar", React.createElement(PhaseLine, { phase }));
      expect(phaseHtml, phase).toContain(`data-phase-line="${phase}"`);
      expect(phaseHtml, phase).toContain("sys-verdict");
      expect(phaseHtml, phase).toContain(label);
    }
    const enHtml = render("en", React.createElement(PhaseLine, { phase: "before" }));
    expect(enHtml).toContain('data-phase-line="before"');
    expect(enHtml).toContain("sys-verdict");
    expect(enHtml).toContain("Coming together.");
    expect(html).toContain('data-phase-line="before"');
    expect(html).toContain("sys-verdict");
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
      .toContain("sys-verdict");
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
  it("dashboard skeleton: verdict + needs rows, bento/KPI cards deleted", () => {
    const src = read("src/components/dashboard/DashboardStates.tsx");
    expect(src).not.toContain("TableConstellation");
    expect(src).not.toContain("grid-cols-4");
    expect(src).not.toContain("sm:col-span-2"); // Product41: card skeleton deleted with cards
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
