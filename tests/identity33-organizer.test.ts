/**
 * Identity33 Lane B — one organizer identity.
 * Every organizer surface mounts OrganizerShell (sky/night
 * ground, cloud cards, bold sans display, one vivid pill
 * primary, one nav/back/footer/theme + state grammar);
 * guest/door/public never do. Existing tokens only — this
 * lane touched no tokens/globals/public/guest/door file.
 * Content: NN/g empty (status→teach→path), Carbon first-use
 * vs no-results, GOV.UK what→fix; copy stays dictionary-owned.
 */
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import OrganizerShell from "@/components/organizer/OrganizerShell";
import { getDict } from "@/lib/i18n";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");

const SHELL_SURFACES = [
  "src/app/studio/page.tsx",
  "src/app/home/page.tsx",
  "src/app/home/profile/page.tsx",
  "src/components/Dashboard.tsx",
  "src/app/events/[id]/open/page.tsx",
  "src/app/events/[id]/report/page.tsx",
  "src/components/DuplicateForm.tsx",
  "src/components/NewEventForm.tsx",
  "src/app/halls/new/page.tsx",
  "src/app/prepared/page.tsx",
  "src/app/team/page.tsx",
  "src/app/settings/integrations/page.tsx",
  "src/app/operator/page.tsx",
  "src/app/_frame/CalmExit.tsx",
];

describe("identity33 — one shell on every organizer surface", () => {
  it("all named surfaces mount OrganizerShell; redirects stay one-home", () => {
    for (const f of SHELL_SURFACES) {
      expect(read(f), f).toContain("OrganizerShell");
    }
    // guests/settings/agent/automation are redirect doors into
    // the shelled rooms — one home, no second identity.
    expect(read("src/app/events/[id]/guests/page.tsx")).toContain("#place-guests");
    expect(read("src/app/agent/page.tsx")).toContain("/prepared#waiting");
    expect(read("src/app/automation/page.tsx")).toContain("/prepared#watching");
    expect(read("src/app/events/page.tsx")).toContain('redirect("/home")');
    expect(read("src/app/halls/page.tsx")).toContain('redirect("/home")');
  });

  it("organizer loading states join the shell (no bare skeleton)", () => {
    const loadings = [
      "home", "home/profile", "studio", "team", "prepared", "operator",
      "settings/integrations", "halls/new", "events/new",
      "events/[id]", "events/[id]/guests", "events/[id]/settings",
      "events/[id]/duplicate", "events/[id]/report",
    ];
    for (const d of loadings) {
      expect(read(`src/app/${d}/loading.tsx`), d).toContain("OrganizerShell");
    }
  });

  it("shell renders one footer grammar EN+AR, omitted when app-like", () => {
    for (const lang of ["en", "ar"] as const) {
      const dict = getDict(lang);
      const html = renderToStaticMarkup(
        React.createElement(OrganizerShell, {
          footerBrand: dict.brand,
          footerTagline: dict.tagline,
          children: React.createElement("p", null, "x"),
        }),
      );
      expect(html).toContain("data-organizer-identity");
      expect(html).toContain(dict.brand);
      expect(html).toContain(dict.tagline);
      expect(html).toContain("<footer");
    }
    const bare = renderToStaticMarkup(
      React.createElement(OrganizerShell, { children: React.createElement("p", null, "x") }),
    );
    expect(bare).not.toContain("<footer");
  });
});

describe("identity33 — vivid pill / cloud / bold sans grammar", () => {
  const css = read("src/components/organizer/organizer-identity.module.css");
  it("uses existing scene/vivid tokens only, no raw hex", () => {
    expect(css).toContain("var(--vivid)");
    expect(css).toContain("var(--scene-sky-horizon)");
    expect(css).toContain("var(--scene-deep)");
    expect(css).not.toMatch(/#[0-9a-fA-F]{6}\b/);
  });
  it("one primary, cloud cards, deep active, vivid next, named back", () => {
    expect(css).toContain(":global(.btn-primary)");
    expect(css).toContain("border-radius: 999px");
    expect(css).toContain(":global(.card)");
    expect(css).toContain(":global(.wayfinding-link.is-active)");
    expect(css).not.toContain(":global(.wayfinding-link.is-next)"); // Design40 residuals: nav never carries the vivid primary
    expect(css).toContain(":global([data-back-link])");
    expect(css).toContain(":global(.state-notice)");
    expect(css).toContain("prefers-reduced-motion");
    expect(css).toContain('@media print');
  });
  it("organizer titles are bold sans; invitation preview keeps its world", () => {
    expect(read("src/app/home/TodayHero.tsx")).toContain("chrome-title");
    expect(read("src/components/studio/StudioClient.tsx")).toContain("sys-title");
    expect(read("src/components/host-menu/HostMenu.tsx")).toContain("var(--scene-deep)");
    expect(read("src/components/host-menu/HostMenu.tsx")).not.toContain("var(--night)");
    expect(read("src/components/NavSpine.tsx")).not.toContain("vividNext");
    expect(read("src/components/NavSpine.tsx")).not.toContain("goldNext");
  });
  it("no inline gold-hairline layer remains in organizer (preview excepted)", () => {
    const roots = ["src/app/home", "src/app/operator", "src/app/halls", "src/components/dashboard", "src/components/host-menu"];
    for (const root of roots) {
      const walk = (d: string): string[] =>
        fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
          const p = path.join(d, e.name);
          return e.isDirectory() ? walk(p) : p.endsWith(".tsx") ? [p] : [];
        });
      for (const f of walk(root)) {
        if (f.endsWith("InviteHeaderPreview.tsx")) continue;
        expect(read(f), f).not.toContain("gold-hairline");
      }
    }
  });
});

describe("identity33 — content hierarchy / empty / error", () => {
  it("first-use empty ≠ no-results, and no-results carries clear path", () => {
    const div = read("src/app/home/HomeDivision.tsx");
    expect(div).toContain('data-home-empty={searching ? "no-results" : "first-use"}');
    expect(div).toContain("onClear");
    expect(div).toContain("clearLabel");
  });
  it("team/prepared empties are visible cloud states with teach+path copy", () => {
    expect(read("src/app/team/TeamPanel.tsx")).toContain("data-team-empty");
    expect(read("src/app/prepared/PreparedRoom.tsx")).toContain("data-prepared-empty");
    for (const lang of ["en", "ar"] as const) {
      expect(getDict(lang).teamEmpty.length).toBeGreaterThan(20);
      expect(getDict(lang).automationInboxEmpty.length).toBeGreaterThan(20);
    }
  });
  it("guest exit unchanged: CalmExit organizer flag is opt-in only", () => {
    const calm = read("src/app/_frame/CalmExit.tsx");
    expect(calm).toContain("organizer = false");
    expect(calm).toContain("UnknownInviteExit");
    const guest = calm.slice(calm.indexOf("UnknownInviteExit"));
    expect(guest).not.toContain("OrganizerShell");
  });
});
