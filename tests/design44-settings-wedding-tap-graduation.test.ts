/**
 * Design44 lane A — settings wedding tap parity + graduation honesty:
 *  1. Settings editor: the film-off wedding preview (the exact
 *     published ceremony, sealed-first) wires onPreviewTap like
 *     Studio/film-on — seal opens as guests meet it, opened parts
 *     tap to their editor, one honest hint above it.
 *  2. Wedding families + invitation words are tap targets in the
 *     preview (44px, button only when editing); guests (no
 *     onPreviewTap) keep the plain published paragraphs.
 *  3. Graduation has exactly two real folio looks today (paper /
 *     foil, distinct grounds) — presented as two, no empty third
 *     slot, no "more looks" ghost, folio motif differs per look.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { previewPartSection } from "@/lib/shared/invitation-editor";
import {
  studioHasMoreLooks,
  studioLookPatterns,
} from "@/lib/shared/studio-looks";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const shell = read("src/components/settings/InvitationEditorShell.tsx");
const wedding = read("src/components/invite/WeddingCeremony.tsx");
const film = read("src/components/wedding-film/WeddingFilmSection.tsx");
const editor = read("src/components/settings/InvitationEditor.tsx");
const details = read("src/components/settings/SettingsDetailsSection.tsx");
const picker = read("src/components/studio/StudioLookPicker.tsx");

describe("1 · settings film-off wedding preview taps like Studio", () => {
  it("film-off branch passes onPreviewTap and shows the one hint", () => {
    const branch = shell.slice(shell.indexOf("!film.enabled && previewEvent"));
    expect(branch).toContain("onPreviewTap={previewTap}");
    expect(branch).toContain("dict.designPreviewTapHint");
    expect(branch).toContain("alwaysSealed");
  });

  it("hint honestly names opening + the tappable words, EN/AR", () => {
    for (const lang of ["en", "ar"] as const) {
      const hint = getDict(lang).designPreviewTapHint;
      expect(hint.length).toBeGreaterThan(20);
    }
    expect(getDict("en").designPreviewTapHint).toMatch(/seal/i);
    expect(getDict("en").designPreviewTapHint).toMatch(/words/i);
  });

  it("families/inviteText parts land on real fields", () => {
    expect(previewPartSection("families")).toBe("cover");
    expect(previewPartSection("inviteText")).toBe("cover");
    expect(shell).toContain("film-families-");
    expect(shell).toContain("settings-invite-text");
    expect(editor).toContain('"film-families-en"');
    expect(editor).toContain('"film-families-ar"');
    expect(details).toContain('id="settings-invite-text"');
  });
});

describe("2 · families + invitation words are preview tap targets", () => {
  it("ceremony: buttons only in preview, 44px, guest <p> untouched", () => {
    expect(wedding).toContain('onPreviewTap("families")');
    expect(wedding).toContain('onPreviewTap("inviteText")');
    expect(wedding).toContain("dict.designEditFamilies");
    expect(wedding).toContain("dict.designEditInviteText");
    // guest paragraphs remain the non-preview branch
    expect(wedding).toContain('data-part="families"');
    expect(wedding).toContain("{event.inviteText}");
    const familiesBtn = wedding.slice(
      wedding.indexOf('onPreviewTap("families")') - 200,
      wedding.indexOf('onPreviewTap("families")') + 400);
    expect(familiesBtn).toContain("min-h-11");
    const wordsBtn = wedding.slice(
      wedding.indexOf('onPreviewTap("inviteText")') - 200,
      wedding.indexOf('onPreviewTap("inviteText")') + 400);
    expect(wordsBtn).toContain("min-h-11");
  });

  it("film renderer families tap too (film-on settings parity)", () => {
    expect(film).toContain('onPreviewTap("families")');
    expect(film).toContain("dict.designEditFamilies");
    expect(film).toContain("min-h-11");
  });

  it("edit labels exist in both languages (purity parity)", () => {
    for (const lang of ["en", "ar"] as const) {
      const d = getDict(lang);
      expect(d.designEditFamilies.length).toBeGreaterThan(3);
      expect(d.designEditInviteText.length).toBeGreaterThan(3);
    }
    expect(getDict("ar").designEditFamilies).not.toMatch(/[A-Za-z]/);
    expect(getDict("ar").designEditInviteText).not.toMatch(/[A-Za-z]/);
    expect(getDict("en").designEditFamilies).not.toMatch(/[\u0600-\u06FF]/);
  });
});

describe("3 · graduation: two real folio looks, presented as two", () => {
  it("exactly two, distinct grounds/motifs, no more-looks ghost", () => {
    const looks = studioLookPatterns("graduation", true);
    expect(looks.map((l) => l.patternId)).toEqual(
      ["quiet-editorial", "midnight-foil"]);
    expect(looks[0].theme.bg).not.toBe(looks[1].theme.bg);
    expect(looks[0].motif).not.toBe(looks[1].motif);
    expect(studioHasMoreLooks("graduation")).toBe(false);
  });

  it("picker grid follows the real count — no empty third slot", () => {
    expect(picker).toContain("looks.length === 2");
    expect(picker).toContain("sm:grid-cols-2");
  });

  it("folio motif is distinct per look (paper rule vs foil frame)", () => {
    expect(picker).toContain("midnight-foil");
    expect(picker).toMatch(/variant/);
  });
});
