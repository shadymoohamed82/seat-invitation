/**
 * Details Wave 1, Slice 4 — /home actions-first + starter skeleton.
 *
 * Wave 0 visual verdict (§4/§5.4): signed-out /home buried the
 * "New event" / "Explore the demo" actions below the sign-in form
 * and said "Sign in" three times (form heading, submit button,
 * templates card). Create-account + forgot-password already exist
 * and are NOT rebuilt here. On /events/new the starter row's
 * initial HTML was a bare "Loading…" (audit H9).
 *
 * Pinned here:
 * - signed-out /home renders the actions BEFORE the sign-in form;
 * - exactly one exact "Sign in" label on the signed-out surface
 *   (the submit button) — heading and templates action say what
 *   they are instead;
 * - the picker's initial render (what SSR puts in the first HTML,
 *   effects never run) is a shaped starter skeleton naming the
 *   starter section — no bare visible "Loading…".
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// HomeSignInForm reads useRouter — stub it; static markup never
// navigates.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/home",
  useSearchParams: () => new URLSearchParams(),
}));

// JSX in components under test compiles to React.createElement here.
Object.assign(globalThis, { React });

// Registers the English dict useLang falls back to in bare renders.
import { getDict } from "@/lib/i18n";
import HomeSignInForm from "@/app/home/HomeSignInForm";
import TemplatePicker from "@/components/TemplatePicker";

const en = getDict("en");
const ar = getDict("ar");

function readSource(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

describe("signed-out /home: actions first, one Sign in", () => {
  const page = readSource("src/app/home/page.tsx");
  const signedOut = page.slice(
    page.indexOf("{!session ? ("),
    page.indexOf("<SignedInHome"),
  );

  it("renders New event + Explore demo above the sign-in form", () => {
    const formAt = signedOut.indexOf("<HomeSignInForm");
    expect(formAt).toBeGreaterThan(-1);
    expect(signedOut.indexOf("dict.newEvent")).toBeGreaterThan(-1);
    expect(signedOut.indexOf("dict.newEvent")).toBeLessThan(formAt);
    expect(signedOut.indexOf("dict.exploreDemo")).toBeGreaterThan(-1);
    expect(signedOut.indexOf("dict.exploreDemo")).toBeLessThan(formAt);
  });

  it("templates card action is not a third 'Sign in'", () => {
    // S5: templates shell left signed-out home entirely.
    expect(signedOut).not.toContain("dict.accountSignIn");
    expect(signedOut).not.toContain("dict.homeTemplatesSignInAction");
  });

  it("form heading is not a second 'Sign in'; the button keeps it", () => {
    const html = renderToStaticMarkup(React.createElement(HomeSignInForm));
    expect(html).toContain(en.homeSignInHeading);
    expect(html.split(`>${en.accountSignIn}<`).length - 1).toBe(1);
    // Create-account + forgot-password already existed (Wave 0
    // correction) — they stay, unrebuilt.
    expect(html).toContain(en.accountNeedAccount);
    expect(html).toContain(en.accountForgot);
  });

  it("new labels exist in both languages and differ from Sign in", () => {
    for (const dict of [en, ar]) {
      expect(dict.homeSignInHeading.length).toBeGreaterThan(0);
      expect(dict.homeTemplatesSignInAction.length).toBeGreaterThan(0);
      expect(dict.homeSignInHeading).not.toBe(dict.accountSignIn);
      expect(dict.homeTemplatesSignInAction).not.toBe(dict.accountSignIn);
    }
  });
});

describe("/events/new starter row: shaped skeleton in initial HTML", () => {
  it("initial render names the starters and shapes four rows", () => {
    const html = renderToStaticMarkup(
      React.createElement(TemplatePicker, {
        onSelect: () => {},
        selectedId: null,
        onClear: () => {},
        signedIn: false,
      }),
    );
    expect(html).toContain(en.templatesStartersTitle);
    expect(html).toContain(en.templatesStartersHint);
    expect(html.split('data-starter-skeleton-row="true"').length - 1).toBe(4);
    expect(html).toContain("skeleton");
    // No bare visible loading line (R2-5): the wait is named once
    // for screen readers inside the aria-busy status region.
    expect(html).not.toContain(`>${en.loading}<`);
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain(en.nightBeingSet);
  });
});
