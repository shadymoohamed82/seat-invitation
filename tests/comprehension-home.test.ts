/**
 * Comprehension slice B (Shady 2026-12-17): /home reads as clear
 * divisions — where am I, what needs me now, my events/occasions,
 * templates, halls, business tools — each labelled in plain words
 * with one obvious next step, signed-out and signed-in.
 *
 * Structural pins only (source order + rendered leaves): behaviour
 * (auth, nextPath, persona, anchors, CmdK, claim, flags) is pinned
 * by the existing suites and must not move.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getDict } from "@/lib/i18n";
import HomeDivision from "@/app/home/HomeDivision";
import HomeNeedsYou from "@/app/home/HomeNeedsYou";
import HomeSignedOutAnchors from "@/app/home/HomeSignedOutAnchors";

Object.assign(globalThis, { React });
const en = getDict("en");
const ar = getDict("ar");
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const page = read("src/app/home/page.tsx");
const signedOut = page.slice(page.indexOf("{!session ? ("), page.indexOf("<SignedInHome"));
const signedIn = page.slice(page.indexOf("async function SignedInHome"));

describe("signed-out /home: labelled divisions in reading order", () => {
  it("start, sign-in, how-it-works, organizer tools, halls, templates", () => {
    const at = (s: string) => signedOut.indexOf(s);
    // Crowding diet 2026-12-19: anchor chips duplicated the two
    // divisions' own headings/actions ("New event" three times
    // above the fold) and are gone; divisions name themselves.
    // Professional divisions survive below, behind one collapsed
    // disclosure, never as equal nav.
    expect(signedOut).not.toContain("<HomeBusinessNav");
    for (const href of ["#start", "#signin"])
      expect(signedOut, href).not.toContain(`href: "${href}"`);
    for (const href of ["#organizer-tools", "#my-halls", "#home-templates"])
      expect(signedOut, href).not.toContain(`href: "${href}"`);
    // S5: journey left signed-out home (second landing); preview
    // disclosure still wraps the anchor rows.
    expect(signedOut).not.toContain("<SelfServeJourney");
    expect(at("data-professional-preview")).toBeLessThan(at("<HomeSignedOutAnchors"));
    // Start (one gold) before the sign-in form (actions-first pin).
    expect(at('id="start"')).toBeLessThan(at("<HomeSignInForm"));
    expect(at("dict.newEvent")).toBeLessThan(at("<HomeSignInForm"));
    // Claim explanation grouped with sign-in, not stranded below.
    expect(at("<HomeSignInForm")).toBeLessThan(at("dict.homeClaimSignedOut"));
    // S5: halls/templates shells left; their anchors are rows in
    // the collapsed preview, help/privacy quiet at the foot.
    expect(at("<HomeSignedOutAnchors")).toBeLessThan(at('href="/help"'));
  });

  it("exactly one gold primary in the signed-out page body; demo quiet, no CmdK", () => {
    expect(signedOut.match(/btn-gold/g)).toHaveLength(1);
    expect(signedOut).toContain("dict.exploreDemo");
    // Crowding diet: no search palette over events not owned yet;
    // it returns signed-in, over own events.
    expect(signedOut).not.toContain("signedIn={false}");
    expect(signedIn).toContain("<HomeCommandPalette");
  });

  it("every landing-band anchor still lands, named (anchors leaf)", () => {
    const html = renderToStaticMarkup(React.createElement(HomeSignedOutAnchors, { dict: en }));
    expect(html).toContain('id="organizer-tools"');
    for (const id of ["clients", "calendar", "team", "repeat", "my-halls", "home-templates"])
      expect(html, id).toContain(`id="${id}"`);
    expect(html).toContain(en.organizerBandTitle);
    expect(html).toContain('href="#signin"');
    expect(html).toContain('id="my-halls"'); // S5 sign-in row
  });
});

describe("signed-in /home: needs first, divisions labelled", () => {
  it("order: action, needs-you, shared, business (gated), events, profile/assistant demoted", () => {
    const at = (s: string) => signedIn.indexOf(s);
    expect(at("dict.newEvent")).toBeLessThan(at("<HomeNeedsYou"));
    // What needs me now beats the business sections and the list.
    expect(at("<HomeNeedsYou")).toBeLessThan(at("<HomeBusiness\n"));
    expect(at("<HomeNeedsYou")).toBeLessThan(at('id="events"'));
    // S5: business room below occasions, never before them.
    expect(at('id="events"')).toBeLessThan(at("<HomeBusiness\n"));
    // Profile / ribbon no longer interrupt the events; the
    // assistant is ONE smart strip in the work (under needs),
    // not a generic card demoted below the events.
    expect(at('id="events"')).toBeLessThan(at("<HomeProfile"));
    expect(at('id="events"')).toBeLessThan(at("<EditionRibbon"));
    expect(at("<HomeNeedsYou")).toBeLessThan(at("<SmartStrip"));
    expect(at("<SmartStrip")).toBeLessThan(at('id="events"'));
    expect(signedIn).not.toContain("AiJourneyStrip");
    expect(signedIn).not.toContain("AgentEntryCard");
    // Other-view door + claim stay last.
    expect(at("<HomeProfile")).toBeLessThan(at("<ClaimLegacyEvent"));
  });

  it("divisions carry plain headings: business, events/occasions, templates anchor", () => {
    expect(signedIn).toContain("dict.homeBusinessNavLabel");
    expect(signedIn).toContain("dict.homeIntro");
    expect(signedIn).toContain('id="events"');
    expect(page).toContain('id="home-templates"');
    // Personal/starter get the same map the business nav gives organizers.
    expect(signedIn).toContain('href: "#home-needs"');
    expect(signedIn).toContain('href: "#events"');
    // S5: catalogue left the personal map (Create owns designs).
    expect(signedIn).not.toContain('href: "#home-templates"');
  });

  it("exactly one gold primary in the signed-in page body", () => {
    // S5: the one gold is the Today hero's next step.
    expect(signedIn.match(/btn-gold/g) ?? []).toHaveLength(0);
    expect(read("src/app/home/TodayHero.tsx").match(/btn-gold/g)).toHaveLength(1);
  });

  it("persona + flag behaviour untouched", () => {
    for (const s of ["deriveHomePersona", "{business && (", "showHalls={business}",
      "personal={!business}", "teamWorkspacesEnabled()", "accessFunnelEnabled()",
      '"/home?view=business"', '"/home?view=personal"'])
      expect(signedIn, s).toContain(s);
    expect(page).toContain("safeNextPath");
    expect(page).toContain("redirect(nextPath)");
  });
});

describe("division leaves: plain labels, no competing gold", () => {
  const labels = {
    upcoming: en.homeUpcoming, finished: en.homeFinished,
    searchLabel: en.homeSearchLabel, searchPlaceholder: en.homeSearchPlaceholder,
    clear: en.homeSearchClear, noUpcoming: en.homeNoUpcoming,
    noFinished: en.homeNoFinished, noResults: en.homeNoSearchResults,
  };

  it("HomeDivision: visible search label, tabs named with counts, selected tab not gold", () => {
    const html = renderToStaticMarkup(React.createElement(HomeDivision, {
      labels, upcoming: [], finished: [], templates: null, halls: null,
    }));
    expect(html).toContain(en.homeSearchLabel);
    expect(html).toContain(`${en.homeUpcoming} · 0`);
    expect(html).toContain(`${en.homeFinished} · 0`);
    expect(html).not.toContain("btn-gold");
    expect(read("src/app/home/HomeDivision.tsx")).not.toContain("btn-gold");
  });

  it("HomeNeedsYou: named, items are 44px links, empty says so plainly", () => {
    const empty = renderToStaticMarkup(React.createElement(HomeNeedsYou, { items: [], dict: en }));
    expect(empty).toContain('id="home-needs"');
    expect(empty).toContain(en.needsYouTitle);
    expect(empty).toContain(en.needsNone);
    const full = renderToStaticMarkup(React.createElement(HomeNeedsYou, {
      items: [{ label: "Gala — 2 waiting", href: "/events/e1#non-responders" }], dict: en,
    }));
    expect(full).toContain('href="/events/e1#non-responders"');
    expect(full).toContain("min-h-11");
  });

  it("reused division copy exists in EN and AR (no new dict keys needed)", () => {
    for (const dict of [en, ar])
      for (const key of ["homeBusinessNavLabel", "homeIntro", "homeSignedOutCeremony",
        "homeStarterWhat", "templatesTitle", "needsYouTitle"] as const)
        expect(dict[key].length, key).toBeGreaterThan(0);
  });
});
