import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isMeaningfulDraft,
  parseNewEventDraft,
  serializeNewEventDraft,
  NEW_EVENT_DRAFT_MAX_AGE_MS,
  type NewEventDraft,
} from "@/lib/shared/new-event-draft";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) =>
  fs.readFileSync(path.join(process.cwd(), p), "utf8");
const NOW = 1_800_000_000_000;
const draft: NewEventDraft = {
  savedAt: NOW, name: "Layla and Omar", date: "2027-05-01",
  eventType: "wedding", venueId: "grand-hall", noHall: true,
  meals: [], linkMode: "general", pickMode: "instant",
  doorMode: "name-list", seatingOff: true, handDesignId: null,
  inviteText: "", touched: ["meals", "linkMode", "doorMode"],
};

/** Clarity remainder Slice B: draft persistence, Christmas CTA
 *  above the fold on a phone, recover exit, /docs + landing
 *  re-verified. Behaviour first, source pins second. */
describe("create-flow draft persistence", () => {
  it("round-trips a meaningful draft exactly", () => {
    expect(parseNewEventDraft(serializeNewEventDraft(draft), NOW))
      .toEqual(draft);
  });
  it("drops expired, future, malformed and wrong-version drafts", () => {
    const old = { ...draft, savedAt: NOW - NEW_EVENT_DRAFT_MAX_AGE_MS - 1 };
    expect(parseNewEventDraft(serializeNewEventDraft(old), NOW)).toBeNull();
    const future = { ...draft, savedAt: NOW + 60_000 };
    expect(parseNewEventDraft(serializeNewEventDraft(future), NOW)).toBeNull();
    expect(parseNewEventDraft("{nope", NOW)).toBeNull();
    expect(parseNewEventDraft(null, NOW)).toBeNull();
    const v2 = JSON.stringify({ v: 2, ...draft });
    expect(parseNewEventDraft(v2, NOW)).toBeNull();
  });
  it("rejects unknown enums and oversized fields, never half-applies", () => {
    const bad = JSON.stringify({ v: 1, ...draft, doorMode: "retina" });
    expect(parseNewEventDraft(bad, NOW)).toBeNull();
    const long = JSON.stringify({ v: 1, ...draft, name: "x".repeat(201) });
    expect(parseNewEventDraft(long, NOW)).toBeNull();
    const meals = JSON.stringify({
      v: 1, ...draft, meals: [{ en: "Fish" }],
    });
    expect(parseNewEventDraft(meals, NOW)).toBeNull();
  });
  it("untouched defaults are not a draft", () => {
    const { savedAt: _s, ...rest } = draft;
    expect(isMeaningfulDraft({
      ...rest, name: "", date: "", inviteText: "", touched: [],
    })).toBe(false);
    expect(isMeaningfulDraft(rest)).toBe(true);
  });
  it("wiring: restore before AI prefill, clear on created, discard resets", () => {
    const hook = read("src/components/new-event/useNewEventForm.ts");
    expect(hook.indexOf("useNewEventDraft({"))
      .toBeLessThan(hook.indexOf("applyAiPrefill({"));
    const wiring = read("src/components/new-event/useNewEventDraft.ts");
    expect(wiring).toContain("parseNewEventDraft(raw, Date.now())");
    expect(wiring).toContain("venues.some((v) => v.id === draft.venueId)");
    expect(wiring).toContain("if (!created) return;");
    expect(wiring).toContain("function discardDraft()");
    // Photos / custom hall / template-carried never persist.
    const pure = read("src/lib/shared/new-event-draft.ts");
    expect(pure).not.toMatch(/^\s+(photo|customLayout|templateCarried)\??:/m);
  });
  it("copy is honest and language-pure EN/AR", () => {
    expect(en.newEventExitWhat).toContain("saved on this device");
    expect(en.newEventExitWhat.toLowerCase()).not.toContain("discard");
    expect(en.newEventDraftRestored).toBeTruthy();
    expect(en.newEventDraftDiscard).toBeTruthy();
    for (const s of [ar.newEventExitWhat, ar.newEventDraftRestored,
      ar.newEventDraftDiscard]) {
      expect(s).toBeTruthy();
      expect(s).not.toMatch(/[A-Za-z]/);
    }
    const exit = read("src/components/new-event/ExitCreation.tsx");
    expect(exit).toContain("dict.newEventDraftRestored");
    expect(exit).toContain("dict.newEventDraftDiscard");
    expect(exit).toContain('role="status"');
  });
});

describe("christmas CTA reachable on a phone", () => {
  it("mobile scene is a cropped banner, desktop scene untouched", () => {
    const css = read("src/app/identity.css");
    expect(css).toContain(".xmas-scene { block-size: 13.5rem; }");
    expect(css).toContain(".xmas-scene svg { block-size: 100%; }");
    const band = read("src/components/design/ChristmasEdition.tsx");
    expect(band).toContain('preserveAspectRatio="xMidYMid slice"');
    expect(band).toContain('className="xmas-cta"');
  });
});

describe("no dead ends: recover, docs, landing re-verified", () => {
  it("recover offers one quiet labelled way home", () => {
    const page = read("src/app/invite/recover/page.tsx");
    expect(page).toContain('href="/"');
    expect(page).toContain("dict.notFoundBack");
    expect(ar.notFoundBack).not.toMatch(/[A-Za-z]/);
  });
  it("/docs exit present in the reader's language", () => {
    // Identity33: the exit is the ONE public header (brand home
    // + labelled sign-in, both localized), never a docs-only copy.
    const page = read("src/app/docs/page.tsx");
    expect(page).toContain('<PublicHeader dict={dict} lang={lang} currentPath="/docs" />');
    const header = read("src/components/design/PublicHeader.tsx");
    expect(header).toContain('href={localizedHref("/", lang)}');
    expect(header).toContain('href={localizedHref("/home", lang)}');
    expect(header).toContain("dict.landingHostSignIn");
    expect(header).toContain("<ThemeToggle />");
    expect(header).toContain("<LanguageToggle />");
  });
  it("landing still has exactly one gold CTA path", () => {
    const page = read("src/app/page.tsx");
    // Leap (2026-12-17): the one gold CTA lives in the hero;
    // the organizer band is demoted quiet. Exactly one total.
    expect((page + read("src/components/design/TwoFaceArtefact.tsx")).split("btn-primary").length - 1).toBe(1); // Design40 CTA in artefact
    expect(page).not.toContain("<OrganizerNav");
    // Simplify1: organizer band component deleted (was unmounted);
    // the landing page alone carries the one gold CTA.
    expect(page).not.toContain("OrganizerBand");
  });
});
