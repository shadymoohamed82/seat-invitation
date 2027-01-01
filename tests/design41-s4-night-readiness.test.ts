/**
 * Design41 S4 — Night readiness (Design40 §1.6/§3.4).
 * Night leads with ONE verdict (ready / not-ready + blocker /
 * during live counts), ONE gold primary (Open the door), the door
 * credential + checklist row in reach, and print / report /
 * host-access / config behind the room's one More disclosure.
 * Characterisation preserved: credential only in Night, exactly
 * once; confirmation-only has no Night room; legacy print/report/
 * access hashes open the More they now live behind.
 * Honesty: the dashboard payload carries no door-credential-exists
 * flag, so the verdict never claims the link was shared — it is
 * built only from phase + arrived/expected counts it can prove.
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
import NightVerdict, { nightReadiness } from "@/components/dashboard/NightReadiness";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");
function render(lang: "en" | "ar", el: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, { initialLang: lang, initialDict: getDict(lang) }, el),
  );
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ");

describe("S4 — readiness states from provable facts only", () => {
  it("before + people expected = ready, no blockers", () => {
    const r = nightReadiness({ phase: "before", arrived: 0, expected: 128 });
    expect(r.state).toBe("ready");
    expect(r.blockers).toEqual([]);
    expect(r.stillExpected).toBe(128);
  });
  it("before + empty door list = not-ready with the named blocker", () => {
    const r = nightReadiness({ phase: "before", arrived: 0, expected: 0 });
    expect(r.state).toBe("not-ready");
    expect(r.blockers).toEqual(["empty-door-list"]);
  });
  it("during = live counts; still-expected never negative", () => {
    const r = nightReadiness({ phase: "during", arrived: 86, expected: 128 });
    expect(r.state).toBe("during");
    expect(r.stillExpected).toBe(42);
    expect(nightReadiness({ phase: "during", arrived: 130, expected: 128 }).stillExpected).toBe(0);
    // Walk-ins inside with nobody confirmed is still a live door.
    expect(nightReadiness({ phase: "during", arrived: 3, expected: 0 }).state).toBe("during");
    // Doors open and the list is empty: the blocker, said plainly.
    expect(nightReadiness({ phase: "during", arrived: 0, expected: 0 }).state).toBe("not-ready");
  });
  it("after = final counts, never a stale not-ready nag", () => {
    expect(nightReadiness({ phase: "after", arrived: 0, expected: 0 }).state).toBe("during");
    expect(nightReadiness({ phase: "after", arrived: 90, expected: 128 }).stillExpected).toBe(38);
  });
});

describe("S4 — verdict copy, counts once with units, EN/AR purity", () => {
  it("ready EN/AR", () => {
    const en = render("en", React.createElement(NightVerdict, { phase: "before", arrived: 0, expected: 128 }));
    expect(en).toContain('data-night-state="ready"');
    expect(text(en)).toContain("Ready for doors.");
    expect(text(en)).toContain("128 people expected");
    const ar = render("ar", React.createElement(NightVerdict, { phase: "before", arrived: 0, expected: 128 }));
    expect(text(ar)).toContain("128");
    expect(text(ar)).not.toMatch(/[A-Za-z]/);
  });
  it("not-ready names the blocker and links to Guests, EN/AR", () => {
    const en = render("en", React.createElement(NightVerdict, { phase: "before", arrived: 0, expected: 0 }));
    expect(en).toContain('data-night-state="not-ready"');
    expect(text(en)).toMatch(/door list is empty/i);
    expect(en).toContain('href="#place-guests"');
    const ar = render("ar", React.createElement(NightVerdict, { phase: "before", arrived: 0, expected: 0 }));
    expect(text(ar)).not.toMatch(/[A-Za-z]/);
  });
  it("during EN/AR live counts", () => {
    const en = render("en", React.createElement(NightVerdict, { phase: "during", arrived: 86, expected: 128 }));
    expect(en).toContain('data-night-state="during"');
    expect(text(en)).toContain("86 of 128 people are inside");
    expect(text(en)).toContain("42 people still expected");
    const ar = render("ar", React.createElement(NightVerdict, { phase: "during", arrived: 86, expected: 128 }));
    expect(text(ar)).not.toMatch(/[A-Za-z]/);
  });
});

describe("S4 — Night composition: verdict, one gold, credential, row, More", () => {
  const dash = read("src/components/Dashboard.tsx");
  const night = dash.slice(dash.indexOf('placeProps("night")'));

  it("order: verdict → gold Open-the-door → credential → checklist → More", () => {
    const at = (s: string) => night.indexOf(s);
    expect(at("<NightVerdict")).toBeGreaterThan(-1);
    expect(at("<NightVerdict")).toBeLessThan(at("data-night-primary"));
    expect(at("data-night-primary")).toBeLessThan(at("<DoorCredentialPanel"));
    expect(at("<DoorCredentialPanel")).toBeLessThan(at("<DoorSetupChecklist"));
    expect(at("<DoorSetupChecklist")).toBeLessThan(at("data-night-more"));
  });
  it("exactly one gold in Night, and it is Open the door to /door", () => {
    // Two source primaries in mutually exclusive readiness
    // branches; exactly one renders (guests when not-ready,
    // Open-the-door otherwise), door demoted to quiet there.
    expect(night.match(/btn-primary/g)).toHaveLength(2);
    expect(night.match(/data-night-primary/g)).toHaveLength(2);
    expect(night).toContain('night?.state === "not-ready" ? (');
    expect(night).toContain("data-night-door-quiet");
    expect(night).toContain("href={`/door?event=${eventId}`}");
    expect(night).toContain("dict.homeOpenDoor");
    // The small underlined header voice is gone for EVERY place —
    // primaries live in-body, so placeProps never passes a nextStep.
    expect(dash.split("nextStep: null").length - 1).toBe(1);
    expect(dash).not.toMatch(/nextStep: placeId/);
  });
  it("print, report, host access and config live behind the one More", () => {
    const more = night.indexOf("data-night-more");
    for (const s of ["<HostAccessPanel", "{printSection}", "{nightReport}", 'room="night"']) {
      expect(night.indexOf(s), s).toBeGreaterThan(more);
    }
    // Legacy hashes open the More they now live behind.
    for (const id of ["print-plan", "print-cards", "print-pack", "night-report", "dashboard-access"]) {
      expect(night).toContain(`"${id}"`);
    }
  });
  it("explainer paragraph and repeated count line deleted from the lead", () => {
    expect(dash).not.toContain("doorCheckInWhat");
    expect(dash).not.toContain("data-door-counts");
  });
  it("credential still Night-only, exactly once in the composer", () => {
    expect(dash.match(/<DoorCredentialPanel/g)).toHaveLength(1);
    expect(dash.indexOf("<DoorCredentialPanel")).toBeGreaterThan(dash.indexOf('placeProps("night")'));
  });
  it("checklist is one disclosure row; explainer demoted inside it", () => {
    const checklist = read("src/components/dashboard/DoorSetupChecklist.tsx");
    expect(checklist).toContain("data-door-checklist-row");
    expect(checklist).toContain("<details");
    expect(checklist).toContain("doorCheckInWhat");
    expect(checklist).toContain("#night-pin");
    expect(checklist).not.toContain("/door?event=");
  });
  it("credential create is no longer a second gold competing with Open-the-door", () => {
    expect(read("src/components/dashboard/DoorCredentialPanel.tsx")).not.toContain("btn-primary");
  });
  it("Dashboard ratchet holds (≤265 lines, never raised)", () => {
    expect(dash.split("\n").length - 1).toBeLessThanOrEqual(265);
  });
});
