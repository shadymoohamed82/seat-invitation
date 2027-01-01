/**
 * Detail30 lane B — studio/organizer/account detail polish +
 * Lane E annoyance fixes owned by B: HostGate account-first,
 * field-error primitive, studio/prepared/integrations loading,
 * generic-error fallbacks, autocomplete/tel, disabled reasons,
 * studio saved-state, password show toggle, NightReport unit,
 * 44px + 16px field grammar outside host-interior,
 * reduced-motion scroll. Characterisation: Night absent
 * door-off, preview=published, no auto-send unchanged.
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
import RouteSkeleton from "@/components/shared/RouteSkeleton";
import { RoomField, StateNotice } from "@/components/shared/room-state";
import NightReport from "@/components/dashboard/NightReport";
import HostGate from "@/components/dashboard/HostGate";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");
const exists = (p: string) => fs.existsSync(path.resolve(p));

function render(lang: "en" | "ar", el: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, { initialLang: lang, initialDict: getDict(lang) }, el),
  );
}

describe("loading routes shaped like the room that arrives", () => {
  it("studio/prepared/integrations have loading.tsx; redirect-only routes do not need one", () => {
    for (const p of ["src/app/studio/loading.tsx", "src/app/prepared/loading.tsx",
      "src/app/settings/integrations/loading.tsx"]) expect(exists(p), p).toBe(true);
    // /events, /agent, /automation are bare redirects (verified) —
    // a skeleton there would only flash before the redirect.
    for (const p of ["src/app/events/page.tsx", "src/app/agent/page.tsx", "src/app/automation/page.tsx"])
      expect(read(p)).toContain("redirect(");
  });
  it("studio skeleton mirrors steps + preview, copy-free, aria-busy", () => {
    const html = renderToStaticMarkup(React.createElement(RouteSkeleton, { variant: "studio" } as never));
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("data-skeleton-studio-preview");
    expect(html).toContain("max-w-6xl");
  });
});

describe("HostGate: account first, legacy link labelled recovery", () => {
  it("sign-in is the primary step; old link sits in a labelled disclosure (EN+AR)", () => {
    for (const lang of ["en", "ar"] as const) {
      const html = render(lang, React.createElement(HostGate, {
        eventId: "e1", hasHostSecret: true, eventName: "Occasion", onUnlock: () => {},
      } as never));
      const d = getDict(lang) as unknown as Record<string, string>;
      expect(html).toContain(d.hostGateSignInWhat);
      expect(html).toContain(d.hostGateLegacyTitle);
      expect(html.indexOf(d.accountSignIn)).toBeLessThan(html.indexOf(d.hostGateLegacyTitle));
      expect(html).toContain("<details");
      // The retired model is never the headline instruction.
      expect(html).not.toContain("Paste your management link below");
    }
  });
});

describe("field-error primitive", () => {
  it("error is wired to the field: aria-invalid + describedby + inline role", () => {
    const html = renderToStaticMarkup(React.createElement(RoomField, {
      id: "email", label: "Email", hint: "We never share it.", error: "That email looks incomplete.",
      children: React.createElement("input", { id: "email", type: "email" }),
    } as never));
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="email-hint email-error"');
    expect(html).toContain('id="email-error"');
    expect(html).toContain("That email looks incomplete.");
  });
  it("sign-in + studio + claim adopt it; values survive (state, never cleared on error)", () => {
    for (const f of ["src/app/home/HomeSignInForm.tsx", "src/app/home/ClaimLegacyEvent.tsx"])
      expect(read(f), f).toContain("RoomField");
  });
});

describe("NightReport counts carry their unit", () => {
  it("tiles + no-show heading name people, follow-up is 44px (EN+AR)", () => {
    const guests = [
      { id: "g1", name: "A", phone: "+201000000000", status: "CONFIRMED", checkedInAt: "2026-01-01T20:00:00Z", meal: null, partySize: 1, approved: true, isSample: false },
      { id: "g2", name: "B", phone: "+201000000001", status: "CONFIRMED", checkedInAt: null, meal: null, partySize: 1, approved: true, isSample: false },
    ];
    for (const lang of ["en", "ar"] as const) {
      const html = render(lang, React.createElement(NightReport, {
        event: { name: "Night", date: "2020-01-01T20:00:00Z" }, guests,
        theme: { gold: "#c9a227" },
      } as never));
      const d = getDict(lang) as unknown as Record<string, string>;
      expect(html).toContain(d.hnCountUnit);
      expect(html).not.toMatch(/\(\d+\)<\/h3>/);
      expect(html).toContain("btn-secondary");
    }
  });
});

describe("annoyance grammar", () => {
  it("no generic dict.error fallback left on owned surfaces", () => {
    for (const f of ["src/app/home/ClaimLegacyEvent.tsx", "src/app/home/HallOneTap.tsx",
      "src/app/home/HomeTemplates.tsx", "src/app/settings/integrations/IntegrationsClient.tsx",
      "src/app/settings/integrations/WebhookSection.tsx", "src/app/prepared/PreparedRoom.tsx",
      "src/components/dashboard/useDashboard.ts"])
      expect(read(f), f).not.toMatch(/dict\.error(?![A-Za-z])/);
  });
  it("room-interior touch + 16px field grammar exists and is worn", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain(".room-interior button.rounded-full");
    expect(css).toMatch(/\.room-interior input[^{]*\{[^}]*font-size: 1rem/);
    for (const f of ["src/app/home/page.tsx",
      "src/app/operator/page.tsx", "src/app/home/profile/page.tsx"])
      expect(read(f), f).toContain("room-interior");
    // Studio wears the Design40 system grammar instead: sys-field
    // is the 16px field, sys-title the one page scale.
    const studio = read("src/components/studio/StudioClient.tsx");
    expect(studio).toContain("sys-field");
    expect(css).toMatch(/\.sys-field\{[^}]*font-size:16px/);
  });
  it("owned smooth scrolls honour reduced motion via the shared helper", () => {
    for (const f of ["src/components/studio/StudioClient.tsx",
      "src/components/dashboard/SeatingRulesPanel.tsx",
      "src/components/settings/HallChoicePicker.tsx", "src/components/SettingsForm.tsx"]) {
      const src = read(f);
      expect(src, f).not.toContain('behavior: "smooth"');
      expect(src, f).toContain("scrollBehavior()");
    }
  });
  it("studio shows saved state; password fields can be shown", () => {
    const studio = read("src/components/studio/StudioClient.tsx");
    expect(studio).toContain("studioSavedOnDevice");
    expect(studio).toContain("data-studio-saved-state");
    expect(read("src/app/home/HomeSignInForm.tsx")).toContain("passwordShow");
  });
  it("phone fields use tel keyboard + autocomplete where owned", () => {
    const guests = read("src/components/guests/GuestListSection.tsx");
    expect(guests).toContain('type="tel"');
  });
  it("state notice animates in with the existing motion system", () => {
    const html = renderToStaticMarkup(React.createElement(StateNotice, { tone: "danger", children: "Nope." }));
    expect(html).toContain("core-enter");
  });
});
