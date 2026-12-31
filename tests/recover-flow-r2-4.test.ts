/**
 * R2-4 — landing cleanup + smarter lost-link recovery.
 * Proves: landing has no recovery form, only quiet footer links;
 * demo artefact reads registry identity (no hardcoded black);
 * recovery asks one question first with three paths; phone
 * without event context explains + routes to ask-the-host (no
 * public event list); nothing path has copy-text + door fallback;
 * invite error states link to /invite/recover; EN/AR purity of
 * the new keys. Cannot prove: live look (screenshots) or the
 * resend API (its own tests, unchanged).
 */
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import ResendLink from "@/components/ResendLink";
import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");
function render(lang: "en" | "ar", el: React.ReactElement) {
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, { initialLang: lang, initialDict: getDict(lang), children: el }),
  );
}

describe("R2-4 landing", () => {
  const page = read("src/app/page.tsx");
  it("recovery form is gone; quiet footer links remain", () => {
    expect(page).not.toContain("ResendLink");
    expect(page).toContain('href="/invite/recover"');
    expect(page).toContain('localizedHref("/home", lang)');
    expect(page).toContain('href="/door"');
    expect(page).toContain("data-utility-guest"); // explained footer utility
    // Slice 2: returning organizer signs in from the top bar.
    expect(page).toContain("<PublicHeader"); // Detail30 one public header
    expect(read("src/components/design/PublicHeader.tsx")).toContain("dict.landingHostSignIn");
    expect(page).toContain('data-entrance="organizing"');
    expect(page).toContain("data-utility-door");
  });
  it("order: header/promise, persona doors, demo, journey, footer", () => {
    const at = (s: string) => page.indexOf(s);
    expect(at("<PublicHeader")).toBeGreaterThan(-1);
    expect(at("<PublicHeader")).toBeLessThan(at("data-landing-hero"));
    expect(at("data-live-demo-artefact")).toBeLessThan(at("data-entrances"));
    // Slice B: one how-it-works (SelfServeJourney); the old
    // 4-beat strip (homeJourney*) left the landing.
    expect(page).not.toContain("homeJourneyInvite");
    expect(at("data-entrances")).toBeLessThan(at("<PublicFooter")); // Coherence36 one footer
    expect(at("data-utility-guest")).toBeGreaterThan(at("data-entrances"));
  });
  it("demo artefact uses registry identity, labelled live demo, no hardcoded black hero", () => {
    // Coherence36: hero depicts the catalogue wedding entry —
    // registry identity by construction, no hand-built theme.
    expect(page).toContain('catalogueEntry("wedding")');
    expect(page).toContain("<TemplateWorldPreview");
    expect(page).toContain("dict.landingLiveDemo");
    expect(page).not.toContain("#171310");
    expect(page).not.toContain("night-curtain");
  });
});

describe("R2-4 recovery flow", () => {
  it("one question first, three paths, no form up front (EN+AR)", () => {
    const html = render("en", React.createElement(ResendLink, {}));
    expect(html).toContain("What do you still have?");
    expect(html).toContain("The code on my invitation");
    expect(html).toContain("My phone number");
    expect(html).toContain("Nothing — ask the host");
    expect(html).not.toContain("<input");
    const htmlAr = render("ar", React.createElement(ResendLink, {}));
    expect(htmlAr).toContain("إيه اللي لسه معاك؟");
    expect(htmlAr).not.toContain("<input");
  });
  it("phone without event context: explains, no lookup form, routes onward", () => {
    const html = render("en", React.createElement(ResendLink, { initialPath: "phone" }));
    expect(html).toContain("cannot look you up by phone alone");
    expect(html).not.toContain("<input");
    expect(html).toContain("Nothing — ask the host");
  });
  it("phone with event context: name + phone form", () => {
    const html = render("en", React.createElement(ResendLink, { eventId: "evt-1", initialPath: "phone" }));
    expect(html).toContain("Enter your name and your phone number");
    expect(html).toContain("<input");
  });
  it("nothing path: copy-text for host + door fallback, nothing auto-sent", () => {
    const html = render("en", React.createElement(ResendLink, { initialPath: "nothing" }));
    expect(html).toContain("I lost my invitation link");
    expect(html).toContain("Copy message");
    expect(html).toContain("At the door");
    expect(html).toContain("nothing is sent automatically");
  });
  it("invite error states link to recover, no embedded form", () => {
    const states = read("src/components/invite/InviteFlowStates.tsx");
    expect(states).not.toContain("ResendLink");
    expect(states).toContain('href="/invite/recover"');
  });
  it("new keys exist in both dicts and stay language-pure", () => {
    const keys = Object.keys(en).filter((k) => k.startsWith("recover") || k.startsWith("landing"));
    expect(keys.length).toBeGreaterThan(15);
    for (const k of keys as (keyof typeof en)[]) {
      expect(ar[k], k).toBeTruthy();
      expect(String(ar[k]).replace(/\{[^}]*\}/g, ""), k).not.toMatch(/[A-Za-z]/);
      expect(String(en[k]), k).not.toMatch(/[\u0600-\u06FF]/);
    }
  });
});
