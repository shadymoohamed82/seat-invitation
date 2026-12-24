/**
 * UX-B invitation journey, Transform3: the numbered guide card
 * died — rooms are the map. What survives here: preview/share
 * anchors really exist, nothing is sent automatically, and long
 * names cannot break the 390px preview.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
const read = (p: string) => fs.readFileSync(p, "utf8");
const page = read("src/app/events/[id]/settings/page.tsx");
const shell = read("src/components/settings/InvitationEditorShell.tsx");
const preview = read("src/components/invite/OccasionCeremony.tsx"); // S-B: one preview = real renderer
const details = read("src/components/settings/SettingsDetailsSection.tsx");

describe("rooms are the map (Transform3: guide card dead)", () => {
  it("no journey guide above the settings form; old pin link redirects", () => {
    expect(page).not.toContain("InvitationJourneyGuide");
    expect(page).toContain("SettingsLegacyRedirect");
    expect(fs.existsSync("src/components/settings/InvitationJourneyGuide.tsx")).toBe(false);
  });

  it("sending stays manual in the share copy the host actually sees", () => {
    const en = read("src/lib/i18n/en.ts");
    expect(en.toLowerCase()).toContain("nothing is sent");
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

  it("settings page carries no guide wiring by event type", () => {
    expect(page).not.toContain("OCCASION_SETTINGS_KEYS");
  });

  it("jump targets clear the sticky nav", () => {
    expect(details).toContain('id="settings-name" className="block scroll-mt-24"');
    expect(shell).toContain("scroll-mt-24");
  });
});

describe("long names and 390px preview", () => {
  it("preview names clamp and balance, never break Arabic mid-word (Design40 §3.8)", () => {
    expect(preview).not.toContain("[overflow-wrap:anywhere]");
    expect(preview).toContain("break-words");
    expect(read("src/components/invite/occasion-ceremony.module.css"))
      .toContain("text-wrap: balance");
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
