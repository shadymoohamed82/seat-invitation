/**
 * Clarity slice B (base 2a5d4b4 + ci260 overlay):
 * - CmdK on /home is an accelerator beside the wayfinding frame,
 *   never its replacement; signed-out items carry no private data.
 * - Signed-out /home anchor landing: every /home#… tile destination
 *   the landing band links to exists signed-out, named, with a
 *   sign-in next step.
 * - /events/new header carries a labelled exit + honest draft fate.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getDict } from "@/lib/i18n";
import { homePaletteItems } from "@/app/home/HomeCommandPalette";
import { filterPalette } from "@/components/host-menu/CommandPalette";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const en = getDict("en");
const ar = getDict("ar");
const events = [
  { id: "evt-1", name: "Private Gala" },
  { id: "evt-2", name: "سرّي" },
];

describe("home CmdK destinations", () => {
  it("signed-in: events, templates, halls, new, help + own events", () => {
    const items = homePaletteItems(en, true, events);
    const hrefs = items.map((i) => i.href);
    for (const href of ["#events", "/templates", "#my-halls", "/events/new", "/studio", "/help#journeys", "/events/evt-1"])
      expect(hrefs, href).toContain(href);
    expect(items.find((i) => i.href === "/templates")?.label).toBe(en.templatesTitle);
    expect(items.find((i) => i.href === "#my-halls")?.label).toBe(en.homeHallsTitle);
    expect(items.find((i) => i.href === "/events/new")?.label).toBe(en.newEvent);
    expect(items.find((i) => i.href === "/help#journeys")?.label).toBe(en.trustFooterHelp);
  });

  it("signed-out: no private data even if events are passed by mistake", () => {
    const items = homePaletteItems(en, false, events);
    const blob = JSON.stringify(items);
    expect(blob).not.toContain("Private Gala");
    expect(blob).not.toContain("evt-1");
    const hrefs = items.map((i) => i.href);
    for (const href of ["#signin", "/templates", "#my-halls", "/events/new", "/studio", "/help#journeys"])
      expect(hrefs, href).toContain(href);
    expect(hrefs).not.toContain("#events");
  });

  it("labels follow the reader language and filter in Arabic", () => {
    const items = homePaletteItems(ar, false, []);
    expect(items.find((i) => i.href === "/templates")?.label).toBe(ar.templatesTitle);
    expect(filterPalette(items, "قاعات").map((i) => i.href)).toContain("#my-halls");
    expect(en.homeCommandOpen).toBeTruthy();
    expect(ar.homeCommandOpen).toBeTruthy();
    expect(ar.homeCommandOpen).not.toMatch(/[A-Za-z]/);
  });

  it("mounted signed-in over own events; frame nav stays; guest/door clean", () => {
    // Crowding diet 2026-12-19: signed-out search over nothing
    // owned was crowding; the palette is signed-in only now.
    const page = read("src/app/home/page.tsx");
    expect(page).toContain("<HomeCommandPalette");
    expect(page).not.toContain("signedIn={false}");
    expect(page).toContain("signedIn");
    expect(page).toContain("<HostHeader"); // accelerator, not nav replacement
    const palette = read("src/app/home/HomeCommandPalette.tsx");
    expect(palette).toContain('from "@/components/host-menu/CommandPalette"');
    expect(palette).toContain("aria-haspopup=\"dialog\"");
    expect(palette).toContain("aria-activedescendant");
    expect(palette).toContain("ArrowDown");
    expect(palette).toContain("metaKey");
    for (const f of ["src/components/InviteFlow.tsx", "src/app/door/page.tsx"])
      expect(read(f)).not.toContain("HomeCommandPalette");
  });
});

describe("signed-out anchor landing", () => {
  it("every band tile anchor exists signed-out with its tile name", () => {
    const page = read("src/app/home/page.tsx");
    const anchors = read("src/app/home/HomeSignedOutAnchors.tsx");
    for (const id of ["clients", "calendar", "team", "repeat"])
      expect(anchors, id).toContain(`id: "${id}"`);
    // S5: my-halls anchor is a sign-in row in the anchors leaf.
    expect(anchors).toContain('id: "my-halls"');
    expect(anchors).toContain("organizerTileClients");
    expect(anchors).toContain('href="#signin"');
    expect(page).toContain("<HomeSignedOutAnchors");
    // The band's dead signed-out tiles are gone from this page
    // (the band itself stays on the landing).
    expect(page).not.toContain("<OrganizerBand");
  });

  it("signin + anchor rows carry scroll margin and a :target cue", () => {
    const form = read("src/app/home/HomeSignInForm.tsx");
    expect(form.match(/id="signin"/g)).toHaveLength(2);
    expect(form.match(/scroll-mt-8/g)?.length).toBeGreaterThanOrEqual(2);
    const css = read("src/app/identity.css");
    expect(css).toContain("clarity3-b");
    expect(css).toContain(".home-anchor:target");
  });
});

describe("events/new exit affordance", () => {
  it("labelled exit in the header area, honest draft fate, EN/AR", () => {
    const form = read("src/components/new-event/ExitCreation.tsx");
    expect(read("src/components/NewEventForm.tsx")).toContain("<ExitCreation");
    expect(form).toContain("dict.newEventExit");
    expect(form).toContain("dict.newEventExitWhat");
    expect(form).toContain('signedIn ? "/home" : "/"');
    expect(en.newEventExit).toBeTruthy();
    expect(ar.newEventExit).toBeTruthy();
    expect(ar.newEventExit).not.toMatch(/[A-Za-z]/);
    expect(ar.newEventExitWhat).not.toMatch(/[A-Za-z]/);
    // Draft persistence landed (clarity remainder): the copy now
    // promises the device-saved draft the code actually keeps.
    expect(en.newEventExitWhat).toContain("saved on this device");
  });
});
