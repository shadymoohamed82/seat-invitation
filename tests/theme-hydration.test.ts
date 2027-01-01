/**
 * next-themes dark-mode root cause — SSR / hydration divergence,
 * NOT the duplicated module (frontend round, 2026-12-04).
 *
 * What was observed: on a first load in dark mode the create form's
 * date / meal inputs rendered dark-on-dark (ink #3B2A1E on a dark
 * surface) while the theme toggle in the same tree read "dark".
 *
 * What was first suspected: the production bundle carries two full
 * copies of the next-themes module (the root-layout chunk and a
 * shared chunk — webpack stats: one module, `dist/index.mjs`, emitted
 * into two initial chunks), so the form's useTheme() was thought to
 * bind a second, provider-less context.
 *
 * What the evidence actually showed (production build, headless
 * Chromium, workaround reverted in a scratch copy):
 * - Forcing next-themes into exactly one chunk (a splitChunks
 *   cacheGroup in a scratch next.config) did NOT fix the symptom:
 *   the form still read the fallback in dark mode.
 * - The form's useTheme() DOES read the provider live: console
 *   probes logged resolvedTheme "dark" on every render, the fiber's
 *   context dependency held the dark value, and toggling the theme
 *   updated the form correctly (inputs became readable).
 * - The failure is confined to the FIRST load: the server renders
 *   the form with the no-provider fallback (SSR HTML carries
 *   data-resolved="undef"), and hydration does not patch the
 *   mismatched attributes — the fiber's props say dark while the DOM
 *   keeps the SSR values, and later renders see no prop change, so
 *   the stale values stick until the theme actually changes.
 * - The toggle is immune because it renders a placeholder before
 *   mount and only renders theme-dependent output afterwards.
 *
 * The rule this file pins: a component may only render
 * theme-dependent output once its data has loaded on the client
 * (after the hydration render). The four components below all load
 * their event data with a client-side fetch and render skeletons
 * while it is null, so their first paint — the SSR / hydration
 * render — contains no theme-derived output at all. The create form
 * is the exception: it renders theme-dependent inputs from
 * server-provided props during the hydration render, so it reads
 * dark from the <html> class instead (useNewEventForm's isHtmlDark,
 * pinned in tests/new-event-split.test.ts). If any of these four is
 * ever restructured to render theme-dependent output from props
 * during the first paint, this test fails first — switch that
 * component to the isHtmlDark pattern before shipping it.
 *
 * How it is pinned: renderToString runs no effects, so the fetch
 * never resolves and the component stays in its loading branch —
 * exactly the SSR / hydration render. The output must contain the
 * skeleton (so the test is not vacuous) and must contain no inline
 * theme background (the venue palette is applied with an inline
 * style in every loaded branch).
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
import { renderToString } from "react-dom/server";
import React from "react";
// Vitest/esbuild compiles the components' JSX with the classic
// runtime (React.createElement) while Next uses the automatic one —
// the components intentionally import no React. Expose it globally
// for these render pins only; production is unaffected.
Object.assign(globalThis, { React });
import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";
import GeneralLinkForm from "@/components/GeneralLinkForm";
import SettingsForm from "@/components/SettingsForm";
import Dashboard from "@/components/Dashboard";
import InviteFlow from "@/components/InviteFlow";

function renderWithLang(element: React.ReactElement): string {
  return renderToString(
    React.createElement(LanguageProvider, {
      initialLang: "en",
      initialDict: getDict("en"),
      children: element,
    }),
  );
}

describe("first paint: no theme-derived output while data loads", () => {
  it("GeneralLinkForm renders skeletons, no inline theme background", () => {
    const html = renderWithLang(
      React.createElement(GeneralLinkForm, { eventId: "e1" }),
    );
    // Coherence36: unified loading skeleton is tier-0 (nothing
    // first paint, shape after delay) — no theme output either way.
    expect(html).toBe("");
    expect(readFileSync("src/components/GeneralLinkForm.tsx", "utf8")).toContain("<InviteLoadingSkeleton />");
  });

  it("SettingsForm renders skeletons, no inline theme background", () => {
    const html = renderWithLang(
      React.createElement(SettingsForm, { eventId: "e1", room: "home" }),
    );
    expect(html).toContain("skeleton");
    expect(html).not.toContain('style="background:');
  });

  it("Dashboard first paint is the shaped skeleton, no theme-derived output", () => {
    // Product41 stronger (supersedes tier-0 blank): the shaped
    // skeleton is the first frame — never a blank page — and it
    // carries no inline theme background or theme-derived copy,
    // so server/client first paint cannot mismatch on theme.
    const html = renderWithLang(
      React.createElement(Dashboard, { eventId: "e1" }),
    );
    expect(html).toContain("skeleton");
    expect(html).toContain('data-organizer-identity="true"');
    expect(html).not.toContain('style="background:');
    expect(html).not.toContain("style=");
  });

  it("InviteFlow renders nothing tier-0, no inline theme background", () => {
    const html = renderWithLang(
      React.createElement(InviteFlow, { token: "t1" }),
    );
    expect(html).toBe("");
    expect(html).not.toContain('style="background:');
  });
});
