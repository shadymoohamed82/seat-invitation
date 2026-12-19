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

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const en = getDict("en");
const ar = getDict("ar");

describe("home CmdK destinations", () => {
  // Simplify1: command palette deleted — destinations it repeated
  // (own occasions, templates, halls, new, studio, help) are listed
  // on /home itself and in the spine; one way per job, no second
  // search surface carrying event names.
  it("no palette on /home; frame nav and own occasions stay", () => {
    const page = read("src/app/home/page.tsx");
    expect(page).not.toContain("HomeCommandPalette");
    expect(page).toContain("<HostHeader");
    expect(page).toContain("home.upcoming");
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
