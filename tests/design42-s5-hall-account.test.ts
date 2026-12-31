/**
 * Design42 S5 — Hall surface + account home (Design40 §3.1/§3.5).
 *
 * Hall: one status row on occasion Home; tap 1 opens the focused
 * hall surface (map leads), tap 2 opens ONE of the five seating
 * tools (one-open law). Deep links (#vip/#swap/#place-hall) open
 * the surface at the right tool — Needs-you rows never land dead.
 * Confirmation-only / hall-view occasions render no seating ghost
 * (Dashboard gates mounting by data; SeatingSections renders
 * nothing while the hall surface is closed).
 *
 * Account home: Today → Needs-you (max 3 + "and N more") →
 * occasions → asset rows (business disclosures, anchors kept) →
 * ONE More disclosure (profile · other view · claim · operator).
 * Persona-true: personal/starter never see business/hall rows.
 * Gold ration: Today step is the signed-in home's one filled
 * gold above the fold; asset-row actions are quiet until opened.
 */
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { getDict } from "@/lib/i18n";
import HomeNeedsYou from "@/app/home/HomeNeedsYou";
import {
  HALL_TOOLS,
  hallSurfaceForHash,
  nextHallSurface,
  type HallSurfaceState,
} from "@/components/dashboard/hall-surface";

Object.assign(globalThis, { React });
const en = getDict("en");
const ar = getDict("ar");
const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");

const closed: HallSurfaceState = { eventId: "e1", open: false, tool: null };

describe("hall surface state (one-open law, deep links)", () => {
  it("five tools, in organizer order", () => {
    expect(HALL_TOOLS).toEqual(["vip", "suggestions", "rules", "bulk", "swap"]);
  });

  it("tap 1 opens the hall (map leads, no tool forced open)", () => {
    const s = nextHallSurface(closed, { type: "toggle-hall", eventId: "e1" });
    expect(s).toEqual({ eventId: "e1", open: true, tool: null });
    // Closing the hall closes the tool with it — no orphan panel.
    const openTool = nextHallSurface(s, { type: "toggle-tool", eventId: "e1", tool: "vip" });
    expect(nextHallSurface(openTool, { type: "toggle-hall", eventId: "e1" }))
      .toEqual({ eventId: "e1", open: false, tool: null });
  });

  it("only one tool open at a time; re-tapping closes it", () => {
    let s = nextHallSurface(closed, { type: "toggle-tool", eventId: "e1", tool: "vip" });
    expect(s).toEqual({ eventId: "e1", open: true, tool: "vip" });
    s = nextHallSurface(s, { type: "toggle-tool", eventId: "e1", tool: "swap" });
    expect(s.tool).toBe("swap"); // vip closed by opening swap
    s = nextHallSurface(s, { type: "toggle-tool", eventId: "e1", tool: "swap" });
    expect(s).toEqual({ eventId: "e1", open: true, tool: null });
  });

  it("state is per occasion — another event starts closed", () => {
    const s = nextHallSurface(closed, { type: "toggle-tool", eventId: "e2", tool: "rules" });
    expect(s).toEqual({ eventId: "e2", open: true, tool: "rules" });
    const other = nextHallSurface(s, { type: "toggle-hall", eventId: "e3" });
    expect(other).toEqual({ eventId: "e3", open: true, tool: null });
  });

  it("deep links open the surface at the right tool; strangers ignored", () => {
    expect(hallSurfaceForHash("#vip", "e1")).toEqual({ eventId: "e1", open: true, tool: "vip" });
    expect(hallSurfaceForHash("#swap", "e1")?.tool).toBe("swap");
    expect(hallSurfaceForHash("#place-hall", "e1")).toEqual({ eventId: "e1", open: true, tool: null });
    expect(hallSurfaceForHash("#guests", "e1")).toBeNull();
    expect(hallSurfaceForHash("", "e1")).toBeNull();
  });
});

describe("hall surface wiring (owned files, Dashboard untouched)", () => {
  const map = read("src/components/dashboard/HallMapSection.tsx");
  const seating = read("src/components/dashboard/SeatingSections.tsx");

  it("hall row first: status facts with units, aria-expanded, map only when open", () => {
    expect(map).toContain("data-hall-row");
    expect(map).toContain("aria-expanded");
    expect(map).toContain("dict.hallRowFact");
    expect(map).toContain("data-hall-surface");
    // The heavy SeatMap mounts inside the open surface, never in
    // Home's first paint scroll.
    expect(map.indexOf("data-hall-row")).toBeLessThan(map.indexOf("<SeatMap"));
    expect(map).toContain("surface.open &&");
  });

  it("VIP assign flow auto-opens the map it taps on", () => {
    expect(map).toContain("assignGuestId");
    expect(map).toContain('if (assignGuestId) openHall(eventId, "vip")');
  });

  it("seating tools: nothing while closed, five one-open rows when open", () => {
    expect(seating).toContain("if (!surface.open) return null");
    expect(seating).toContain("aria-expanded");
    expect(seating).toContain("data-seating-tool");
    for (const name of ["VipAssign", "SuggestionsSection", "SeatingRulesPanel", "BulkSeating", "SwapSection"]) {
      expect(seating, name).toContain(name);
    }
    // No-seating reason line survives (never silently absent).
    expect(seating).toContain("vipNeedsSeating");
  });

  it("tool panels: hairline rows, no serif cards, repeated apply is not gold", () => {
    for (const f of ["VipAssign", "SuggestionsSection", "SwapSection", "BulkSeating", "SeatingRulesPanel"]) {
      const src = read(`src/components/dashboard/${f}.tsx`);
      expect(src, f).not.toContain("card-admin");
      expect(src, f).not.toContain("font-serif");
    }
    const suggestions = read("src/components/dashboard/SuggestionsSection.tsx");
    expect(suggestions).not.toContain("background: theme.gold");
  });
});

describe("account home: today → needs (max 3) → occasions → asset rows → one More", () => {
  const page = read("src/app/home/page.tsx");
  const signedIn = page.slice(page.indexOf("async function SignedInHome"));

  it("Needs-you shows 3 rows and expands the rest in place (WorldClass39)", () => {
    const items = Array.from({ length: 5 }, (_, i) => ({
      label: `Event ${i} — waiting`,
      href: `/events/e${i}#non-responders`,
    }));
    const html = renderToStaticMarkup(React.createElement(HomeNeedsYou, { items, dict: en }));
    // 3 visible rows; the other 2 live inside the disclosure,
    // reachable in place — never dropped, never a link to a
    // section that does not hold them.
    expect(html.match(/\/events\/e\d#non-responders/g)).toHaveLength(5);
    const detailsAt = html.indexOf("<details");
    expect(detailsAt).toBeGreaterThan(html.indexOf("/events/e2#non-responders"));
    expect(html.indexOf("/events/e3#non-responders")).toBeGreaterThan(detailsAt);
    expect(html).toContain(en.homeNeedsMore.replace("{count}", "2"));
    expect(html).not.toContain("font-serif");
    expect(html).not.toContain("chrome-card");
  });

  it("one More disclosure holds profile, other-view door and claim", () => {
    expect(signedIn.match(/data-home-more/g)).toHaveLength(1);
    const moreAt = signedIn.indexOf("data-home-more");
    expect(signedIn.indexOf("<HomeProfile")).toBeGreaterThan(moreAt);
    expect(signedIn.indexOf("<ClaimLegacyEvent")).toBeGreaterThan(moreAt);
    expect(signedIn.indexOf('"/home?view=business"')).toBeGreaterThan(moreAt);
    // The old standalone claim disclosure merged into More.
    expect(signedIn).not.toContain("data-home-claim-details");
  });

  it("asset rows: templates + halls are disclosures with anchors, business-gated halls", () => {
    expect(signedIn).toContain('asset="templates"');
    expect(signedIn).toContain('id="home-templates"');
    const halls = read("src/app/home/HomeHalls.tsx");
    expect(halls).toContain('id="my-halls"');
    expect(halls).toContain('asset="halls"');
    // Halls row only for business — no hall ghost for a couple.
    expect(signedIn).toContain("{business && <HomeHalls");
  });

  it("duplication deleted: no standalone team button, hint below occasions", () => {
    expect(signedIn).not.toContain("dict.teamHomeEntry");
    const at = (s: string) => signedIn.indexOf(s);
    expect(at('id="events"')).toBeLessThan(at("<ContextualHint"));
    expect(at("<HomeNeedsYou")).toBeLessThan(at('id="events"'));
  });

  it("business assets are disclosure rows; nav chips deleted; team action quiet", () => {
    const biz = read("src/app/home/HomeBusiness.tsx");
    expect(biz).not.toContain("<HomeBusinessNav");
    expect(biz).not.toContain('from "./HomeBusinessNav"');
    expect(biz).not.toContain("btn-gold");
    expect(biz).not.toContain("chrome-card");
    for (const id of ['id="calendar"', 'id="clients"', 'id="team"', 'id="repeat"']) {
      expect(biz, id).toContain(id);
    }
    for (const asset of ["calendar", "clients", "team", "repeat"]) {
      expect(biz, asset).toContain(`asset="${asset}"`);
    }
    expect(read("src/app/home/HomeAssetRow.tsx")).toContain("data-home-asset");
    // Duplicate entry survives inside the repeat row.
    expect(biz).toContain("/duplicate");
  });

  it("profile + shared: hairline, no serif card headings", () => {
    for (const f of ["HomeProfile", "HomeShared", "HomeHalls"]) {
      const src = read(`src/app/home/${f}.tsx`);
      expect(src, f).not.toContain("font-serif text-2xl");
    }
    expect(read("src/app/home/HomeShared.tsx")).not.toContain("chrome-card");
  });
});

describe("S5 copy: dict parity + language purity", () => {
  it("new keys exist in both dicts, one language each", () => {
    for (const key of ["hallRowFact", "homeNeedsMore", "hallToolVipFact", "hallToolSeatedFact", "hallToolSuggestionsFact", "hallToolRulesFact"] as const) {
      expect(en[key], `en ${key}`).toBeTruthy();
      expect(ar[key], `ar ${key}`).toBeTruthy();
      expect(en[key], `en ${key}`).not.toMatch(/[؀-ۿ]/);
      expect(ar[key].replace(/\{\w+\}/g, ""), `ar ${key}`).not.toMatch(/[A-Za-z]{2,}/);
    }
    expect(en.hallRowFact).toContain("{tables}");
    expect(ar.hallRowFact).toContain("{tables}");
    expect(Object.keys(en).length).toBe(Object.keys(ar).length);
  });
});
