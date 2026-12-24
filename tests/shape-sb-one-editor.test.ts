import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * S-B one editor (shape transformation, after S-A tokens):
 * the invitation has ONE editor and ONE preview renderer.
 * - Studio (create door) previews through the real guest
 *   renderer, never its own fake markup.
 * - Settings is operational; design (look + identity) lives
 *   inside the editor surface, anchors preserved.
 * - The settings side mini-preview (tap-to-type duplicate of
 *   name/date/invite-text fields + editor tap-to-edit) is gone.
 */
const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("S-B one editor", () => {
  it("studio preview is the real guest renderer, not fake markup", () => {
    const src = read("src/components/studio/StudioPreview.tsx");
    expect(src).toContain("OccasionCeremony");
    expect(src).toContain("WeddingCeremony");
    expect(src).toContain("studioFilm(draft)");
    expect(src).toContain("ceremonyFeedFromFilm");
    expect(src).not.toContain("studioPreviewModel");
    expect(src).not.toContain('data-part="names"');
    expect(src).toContain("data-studio-preview");
  });

  it("settings side mini-preview and its inline-edit lib are deleted", () => {
    expect(existsSync(join(root, "src/components/settings/SettingsGuestPreview.tsx"))).toBe(false);
    expect(existsSync(join(root, "src/lib/shared/inline-edit-validation.ts"))).toBe(false);
    const form = read("src/components/SettingsForm.tsx");
    expect(form).not.toContain("SettingsGuestPreview");
    expect(form).not.toContain("320px");
  });

  it("design lives inside the editor, settings face is operational", () => {
    const form = read("src/components/SettingsForm.tsx");
    expect(form).toContain("designExtras=");
    const lookAt = form.indexOf("<SettingsInvitationLookSection");
    const extrasAt = form.indexOf("designExtras=");
    expect(lookAt).toBeGreaterThan(extrasAt);
    const shell = read("src/components/settings/InvitationEditorShell.tsx");
    expect(shell).toContain("designExtras");
    const film = read("src/components/settings/WeddingFilmSection.tsx");
    expect(film).toContain("designExtras");
  });

  it("inline-edit copy is gone from both dictionaries", () => {
    for (const lang of ["en", "ar"]) {
      const dict = read(`src/lib/i18n/${lang}.ts`);
      expect(dict).not.toContain("inlineEditHint");
      expect(dict).not.toContain("inlineNameRequired");
    }
  });

  it("design with the editor in the Invitation room (Transform4)", () => {
    const groups = read("src/components/settings/settingsGroups.ts");
    const invitation = groups.slice(groups.indexOf("invitation: ["));
    const order = ["settings-invite", "settings-wedding-film",
      "settings-theme", "settings-identity"];
    const positions = order.map((f) => invitation.indexOf(`"${f}"`));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });
});

describe("T1 wedding masterpiece + preview=published parity", () => {
  it("preview opens sealed-first like the published page, everywhere", () => {
    const studio = read("src/components/studio/StudioPreview.tsx");
    expect(studio).toContain("WeddingCeremony");
    expect(studio).toContain("alwaysSealed");
    expect(studio).not.toContain("startOpen");
    const shell = read("src/components/settings/InvitationEditorShell.tsx");
    expect(shell).toContain("WeddingCeremony");
    expect(shell).not.toContain("startOpen");
  });

  it("editor preview exists with the film off (published ceremony)", () => {
    const shell = read("src/components/settings/InvitationEditorShell.tsx");
    expect(shell).toContain("!occasion && !film.enabled");
  });

  it("couple-typed families/place/details reach the guest ceremony", () => {
    // Design44 extract: details/story chapters live in the sibling.
    const ceremony = read("src/components/invite/WeddingCeremony.tsx")
      + read("src/components/invite/WeddingCeremonyDetails.tsx");
    for (const field of ["families", "locationNote", "doorsTime", "dress", "parking", "children"]) {
      expect(ceremony, field).toContain(`rich?.${field}`);
    }
    expect(ceremony).toContain("dict.ceremonyClosingWarmth");
    for (const lang of ["en", "ar"]) {
      expect(read(`src/lib/i18n/${lang}.ts`)).toContain("ceremonyClosingWarmth");
    }
  });
});
