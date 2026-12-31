/**
 * UX-A entry / navigation / IA (Shady: entering, a stranger does
 * not understand what is offered, where to start, who goes where).
 * Prior slices built the arc, the who-row and the 3-door map; this
 * contract pins the remaining confusion shut:
 * - one primary start per kind of person, on the canonical map;
 * - no dead door (the door-team section listed no link at all),
 *   no self-links, no three competing "start" destinations;
 * - simple occasions reachable from the choice point, not only
 *   after demo + organiser band + journey;
 * - signed-out /home: simple start first, professional preview
 *   behind progressive disclosure, demo explained where offered;
 * - empty states carry their next step.
 */
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PLATFORM_MAP, primaryStartFor } from "@/lib/platform-map";
import { PlatformMap } from "@/components/trust/PlatformMap";

Object.assign(globalThis, { React });
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, n: string) => s.split(n).length - 1;

describe("one clear start per kind of person (canonical map)", () => {
  it("each door has exactly one primary listed destination", () => {
    for (const door of PLATFORM_MAP) {
      const primaries = door.destinations.filter((d) => d.primary);
      expect(primaries, door.id).toHaveLength(1);
      expect(primaries[0].listed, door.id).toBe(true);
      expect(primaries[0].href, door.id).toBeTruthy();
      expect(primaryStartFor(door.id)?.route).toBe(primaries[0].route);
    }
    // Simple start = pick your occasion; guest = recover; door = door screen.
    expect(primaryStartFor("organiser")?.href).toBe("/studio"); // Simplify2
    expect(primaryStartFor("guest")?.href).toBe("/invite/recover");
    expect(primaryStartFor("door")?.href).toBe("/door");
  });

  it("organiser listed destinations are start / returning / unsure — no competing starts, no self-help", () => {
    const organiser = PLATFORM_MAP.find((d) => d.id === "organiser")!;
    const listed = organiser.destinations.filter((d) => d.listed).map((d) => d.href);
    expect(listed).toEqual(["/studio", "/home", "/solutions"]);
  });

  it("the door-team door is not a dead end: it lists the door screen", () => {
    const door = PLATFORM_MAP.find((d) => d.id === "door")!;
    expect(door.destinations.filter((d) => d.listed && d.href)).not.toHaveLength(0);
  });

  it("map render: primary marked once per door, current page never links to itself", () => {
    const html = renderToStaticMarkup(
      React.createElement(PlatformMap, { lang: "en", currentPath: "/help" }),
    );
    expect(count(html, "data-map-primary")).toBe(3);
    expect(html).not.toContain('href="/help"');
    expect(html).toContain('href="/door"');
    const ar = renderToStaticMarkup(
      React.createElement(PlatformMap, { lang: "ar", currentPath: "/help" }),
    );
    expect(count(ar, "data-map-primary")).toBe(3);
  });
});

describe("landing choice point", () => {
  const page = read("src/app/page.tsx");

  it("simple/other occasions and 'not sure' are reachable from the persona choice", () => {
    // Two-face hero: guest CTA starts in the one Create (/studio
    // via ctaGuestHref, rendered by TwoFaceArtefact); the
    // invitations entrance card below leads to starting designs.
    expect(page).toContain('data-entrance="invitations"');
    expect(page).toContain('ctaGuestHref={localizedHref("/studio", lang)}');
    expect(page).toContain('href={localizedHref("/templates", lang)} data-entrance="invitations"');
    expect(read("src/components/design/TwoFaceArtefact.tsx")).toContain(
      "href={organizer ? ctaOrganizerHref : ctaGuestHref}",
    );
    expect(page).not.toContain("<PersonaCards");
    expect(page).not.toContain("<OccasionsDoor");
  });

  it("the arc reads as a journey, not as tappable cards", () => {
    const arcStart = page.indexOf("data-platform-arc");
    const arc = page.slice(arcStart, page.indexOf("</section>", arcStart)); // leap: arc section only
    expect(arc).not.toContain("chrome-card");
    expect(arc).not.toContain("<Link");
  });
});

describe("help: map first, no duplicate sections, where-am-I shown", () => {
  const help = read("src/app/help/page.tsx");
  const chrome = read("src/components/trust/TrustChrome.tsx");

  it("help does not re-tell what the map already says (start / guest)", () => {
    expect(help).not.toContain("trustHelpStartTitle");
    expect(help).not.toContain("trustHelpGuestTitle");
    expect(help).toContain("<PlatformMap");
    // Price/refund/password/API answers stay — the map cannot
    // say those. Refund terms approved 2026-12-22 (shared card).
    for (const k of ["pricePreviewTitle", "trustHelpPasswordTitle", "trustHelpApiTitle"])
      expect(help, k).toContain(k);
  });

  it("shell title is the where-am-I, and the footer never self-links", () => {
    // Crowding diet 2026-12-19: breadcrumb repeated the title.
    expect(help).not.toContain("data-where-am-i");
    expect(help).toContain('currentPath="/help"');
    expect(chrome).toContain("currentPath");
  });
});

describe("home: simple first, professional disclosed, empty states act", () => {
  const home = read("src/app/home/page.tsx");

  it("signed-out is start + sign-in only; professional preview is collapsed", () => {
    // Crowding diet 2026-12-19: anchor chips duplicated the two
    // divisions' own headings/actions and are gone.
    const signedOut = home.slice(0, home.indexOf("SignedInHome"));
    expect(signedOut).not.toContain('href: "#start"');
    expect(signedOut).not.toContain('href: "#organizer-tools"');
    expect(signedOut).not.toContain('href: "#my-halls"');
    expect(signedOut).not.toContain('href: "#home-templates"');
    expect(home).toContain("data-professional-preview");
    // The preview content itself survives inside the disclosure.
    expect(home).toContain("<HomeSignedOutAnchors");
    expect(home.indexOf("data-professional-preview")).toBeLessThan(
      home.indexOf("<HomeSignedOutAnchors"),
    );
  });

  it("the sample offered on signed-out home is explained as a sample", () => {
    expect(home).toContain("data-home-demo-explained");
    // Copy lives in the dicts (one source); home renders it once.
    expect(home.split("dict.homeDemoExplained").length - 1).toBe(1);
    expect(read("src/lib/i18n/en.ts")).toContain(
      'homeDemoExplained: "The sample is a sample company dinner — not a real event.');
    expect(read("src/lib/i18n/ar.ts")).toContain(
      'homeDemoExplained: "النموذج ده عشاء شركة تجريبي — مش مناسبة حقيقية.');
  });

  it("signed-in empty state and ready-templates carry their next step and purpose", () => {
    // S5: Today hero owns the empty start (one gold step); the
    // ready-templates catalogue left home for Create.
    expect(home).toContain("<TodayHero");
    expect(home).not.toContain("data-ready-templates-what");
  });
});

describe("research accounting is recorded", () => {
  it("docs/ux-ia.md names the studied entries and what does not transfer", () => {
    const doc = read("docs/ux-ia.md");
    for (const name of ["Partiful", "Paperless Post", "Luma"]) expect(doc).toContain(name);
    expect(doc.toLowerCase()).toContain("does not transfer");
    expect(doc).toContain("Merge order");
  });
});
