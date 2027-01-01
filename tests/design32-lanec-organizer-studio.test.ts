/**
 * Design32 Lane C — organizer/studio wayfinding + states audit.
 * Named back everywhere an owned surface opens (never a lone
 * arrow), breadcrumb parent on the report, 44px floor on the
 * plain pills / gold solids / standalone quiet links that sat
 * under it, disabled reasons where a gate had none, and the
 * dark-mode leaks (bg-white/60 card, hard gold hex, opacity
 * text) moved onto existing tokens. No logic/data change:
 * hrefs, handlers and copy keys are the ones already shipped.
 */
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BackLink } from "@/components/shared/back-link";
import { getDict } from "@/lib/i18n";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");

describe("lane C — named back navigation", () => {
  it("BackLink renders destination words, 44px, RTL-flipping chevron (EN+AR)", () => {
    for (const lang of ["en", "ar"] as const) {
      const label = getDict(lang).menuMyEvents;
      const html = renderToStaticMarkup(
        React.createElement(BackLink, { href: "/home", label }),
      );
      expect(html).toContain('href="/home"');
      expect(html).toContain(label);
      expect(html).toContain("back-link"); // Coherence36 Lane D: 44px via .back-link min-height token
      expect(read("src/app/globals.css")).toMatch(/\.back-link \{[^}]*min-height: var\(--control-min-h\)/);
      expect(html).toContain("rtl:-scale-x-100");
      expect(html).toContain("data-back-link");
      // Words carry the meaning; no aria-label duplicating them.
      expect(html).not.toContain("aria-label");
    }
  });

  it("occasion header back is named, not icon-only", () => {
    const h = read("src/components/dashboard/DashboardHeader.tsx");
    expect(h).toContain('<BackLink href={localizedHref("/home", lang)} label={dict.menuMyEvents} />');
    expect(h).not.toContain("h-11 w-11 shrink-0 items-center justify-center text-lg");
  });

  it("studio and report open with a named back; report crumb parent is the event", () => {
    expect(read("src/app/studio/page.tsx")).toContain(
      '<BackLink href={localizedHref("/home", lang)} label={dict.menuMyEvents} />',
    );
    const report = read("src/app/events/[id]/report/page.tsx");
    expect(report).toContain("label={dict.reportBackToEvent}");
    expect(report).toContain("parent={{ href: `/events/${id}`, label: event.name }}");
  });

  it("profile back keeps its words and dirty guard through BackLink", () => {
    const signed = read("src/app/home/profile/SignedInProfile.tsx");
    expect(signed).toContain("label={dict.profileBackHome}");
    expect(signed).toContain("dict.profileUnsavedLeave");
    expect(read("src/app/home/profile/page.tsx")).toContain(
      '<BackLink href="/home" label={dict.profileBackHome} />',
    );
  });
});

describe("lane C — 44px floor, no plain sub-44 pill/link in owned dirs", () => {
  const roots = [
    "src/app/home", "src/app/events", "src/app/studio",
    "src/components/dashboard", "src/components/studio", "src/components/shared",
  ];
  function tsx(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      return e.isDirectory() ? tsx(p) : p.endsWith(".tsx") ? [p] : [];
    });
  }
  it("every rounded-full/underline action carries a floor class", () => {
    const offenders: string[] = [];
    for (const file of roots.flatMap(tsx)) {
      const src = read(file);
      for (const m of src.matchAll(
        /<(button|a|Link|summary)\b[^>]*?className=(?:"([^"]*)"|\{`([^`]*)`\})/gs,
      )) {
        const cls = (m[2] ?? m[3] ?? "").replace(/\$\{[^}]*\}/g, " ");
        if (/\b(btn-gold|chrome-btn-secondary|pill-action|min-h-11|min-h-12|h-11|h-12|min-h-14)\b/.test(cls)) continue;
        if (!/rounded-full|underline|cursor-pointer/.test(cls)) continue;
        // Inline links inside a sentence keep the WCAG inline
        // exception: claim-open + privacy/help in prose.
        if (/ClaimLegacyEvent|HomeSignInForm/.test(file)) continue;
        offenders.push(`${file}: ${cls.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("lane C — disabled reasons + dark-token cohesion", () => {
  it("password/confirm gates and the claim gate say why, EN+AR", () => {
    const panel = read("src/app/home/profile/AccountDataPanel.tsx");
    // WorldClass39: inline EN/AR ternaries moved to the dicts
    // (language purity); pin consumer + both wordings.
    expect(panel).toContain("dict.accountDataPasswordHint");
    expect(panel).toContain("dict.accountDataErasureHint");
    expect(read("src/lib/i18n/en.ts")).toContain(
      'accountDataPasswordHint: "Enter your password to continue."',
    );
    expect(read("src/lib/i18n/ar.ts")).toContain(
      'accountDataPasswordHint: "اكتب كلمة السر عشان تكمل."',
    );
    expect(read("src/lib/i18n/en.ts")).toContain(
      "tick the confirmation to continue",
    );
    expect(read("src/app/home/ClaimLegacyEvent.tsx")).toContain(
      "dict.enterHostLinkFirst",
    );
  });

  it("no bg-white/60 card, hard gold hex, or opacity-70 chrome text remains", () => {
    expect(read("src/app/home/profile/ProfileDefaultsSection.tsx"))
      .not.toContain("bg-white/60");
    for (const f of [
      "src/components/studio/StudioLookPicker.tsx",
      "src/components/studio/StudioWorldPicker.tsx",
    ]) {
      expect(read(f)).not.toContain("#D9A441");
      expect(read(f)).toContain("var(--brand-gold)");
    }
    expect(read("src/app/events/[id]/open/OpenEventClient.tsx"))
      .not.toContain("opacity-70");
    expect(read("src/app/events/[id]/report/page.tsx"))
      .not.toContain("opacity-70");
    expect(read("src/components/dashboard/HallMapSection.tsx"))
      .toContain('chromeInk="var(--card-live-ink)"');
  });
});
