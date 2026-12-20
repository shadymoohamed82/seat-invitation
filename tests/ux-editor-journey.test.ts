/**
 * UX-B invitation journey: a first-time host landing in Settings
 * gets a plain numbered map (names/date → design/photos → guest
 * replies → preview → share it yourself), every step anchor
 * really exists, the two save models are stated in plain words,
 * nothing is sent automatically, and long names cannot break
 * the 390px preview.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { journeySteps } from "@/components/settings/InvitationJourneyGuide";

const read = (p: string) => fs.readFileSync(p, "utf8");
const guide = read("src/components/settings/InvitationJourneyGuide.tsx");
const page = read("src/app/events/[id]/settings/page.tsx");
const shell = read("src/components/settings/InvitationEditorShell.tsx");
const preview = read("src/components/invite/OccasionCeremony.tsx"); // S-B: one preview = real renderer
const details = read("src/components/settings/SettingsDetailsSection.tsx");

describe("journey map steps", () => {
  it("editor hosts: names → design/photos → replies → preview → share", () => {
    const steps = journeySteps(true);
    expect(steps.map((s) => s.anchor)).toEqual([
      "settings-name",
      "settings-wedding-film",
      "settings-group-guests",
      "editor-preview",
      "editor-share",
    ]);
  });

  it("non-editor events never point at editor-only anchors", () => {
    const anchors = journeySteps(false).map((s) => s.anchor);
    expect(anchors).not.toContain("editor-preview");
    expect(anchors).not.toContain("editor-share");
    expect(anchors).toContain("settings-theme");
    expect(anchors).toContain("settings-group-guests");
  });

  it("every step has plain words in both languages, one rendered", () => {
    for (const host of [true, false]) {
      for (const s of journeySteps(host)) {
        expect(s.en.length).toBeGreaterThan(3);
        expect(s.ar.length).toBeGreaterThan(3);
        expect(/[؀-ۿ]/.test(s.en)).toBe(false);
        expect(/[A-Za-z]/.test(s.ar)).toBe(false);
      }
    }
    // One language rendered: the component picks by lang, never both.
    expect(guide).toContain('lang === "ar" ? s.ar : s.en');
  });

  it("states both save models and that sending is manual", () => {
    expect(guide).toContain("saves itself as you type");
    expect(guide).toContain("nothing is sent to guests automatically");
    expect(guide).toContain("مش بيتبعت حاجة للضيوف لوحدها");
  });
});

describe("anchors the map points at really exist", () => {
  it("preview and share anchors are always rendered by the shell", () => {
    expect(shell).toContain('id="editor-preview"');
    expect(shell).toContain('id="editor-share"');
    // Share anchor wraps the guest entry, so it exists even when
    // the entry itself renders nothing (unknown link mode).
    expect(shell.indexOf('id="editor-share"')).toBeLessThan(
      shell.indexOf("<EditorGuestEntry"),
    );
  });

  it("guide is wired into the settings page by event type", () => {
    expect(page).toContain("InvitationJourneyGuide");
    expect(page).toContain("OCCASION_SETTINGS_KEYS");
  });

  it("jump targets clear the sticky nav", () => {
    expect(details).toContain('id="settings-name" className="block scroll-mt-24"');
    expect(shell).toContain("scroll-mt-24");
  });
});

describe("long names and 390px preview", () => {
  it("preview words wrap anywhere in the real renderer", () => {
    expect(preview).toContain("[overflow-wrap:anywhere]");
    expect(read("src/components/wedding-film/WeddingFilmSection.tsx"))
      .toContain("[overflow-wrap:anywhere]");
  });

  it("tap-to-edit targets are at least 44px tall", () => {
    // Editor preview tap targets live in the shell/renderer.
    expect(read("src/components/settings/InvitationEditor.tsx")).toContain("min-h-11");
  });

  it("name field follows the typed language direction", () => {
    expect(details).toContain('dir="auto"');
  });
});
