/**
 * Big-check round: editor depth + organizer honesty.
 * Preview tap-to-edit mapping, multi-photo cap plan, hidden
 * section stays guest-invisible, calendar/repeat truncation math.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import {
  guestSections,
  planPhotoSelection,
  previewPartSection,
  toggleSection,
} from "@/lib/shared/invitation-editor";
import { emptyWeddingFilm } from "@/lib/shared/wedding-film";
import { calendarStrip, repeatCandidates } from "@/lib/shared/focus-order";

describe("preview tap-to-edit lands on a real section", () => {
  it("maps every promised part", () => {
    expect(previewPartSection("names")).toBe("cover");
    expect(previewPartSection("photo")).toBe("gallery");
    expect(previewPartSection("story")).toBe("story");
    expect(previewPartSection("music")).toBe("music");
  });
  it("editor shell opens the section before scrolling (no silent no-op)", () => {
    const shell = fs.readFileSync("src/components/settings/InvitationEditorShell.tsx", "utf8");
    const editor = fs.readFileSync("src/components/settings/InvitationEditor.tsx", "utf8");
    expect(shell).toContain("EDITOR_OPEN_EVENT");
    expect(editor).toContain("addEventListener(EDITOR_OPEN_EVENT");
    expect(editor).toContain('id={`editor-section-${id}`}');
    expect(editor).toContain('id={field === "storyEn" ? "film-story-en" : undefined}');
  });
});

describe("multi-photo pick", () => {
  it("takes what fits and counts the rest", () => {
    expect(planPhotoSelection(0, 5, 7)).toEqual({ take: 5, skipped: 0 });
    expect(planPhotoSelection(5, 5, 7)).toEqual({ take: 2, skipped: 3 });
    expect(planPhotoSelection(7, 3, 7)).toEqual({ take: 0, skipped: 3 });
    expect(planPhotoSelection(0, 0, 7)).toEqual({ take: 0, skipped: 0 });
  });
  it("gallery input accepts several at once", () => {
    const editor = fs.readFileSync("src/components/settings/InvitationEditor.tsx", "utf8");
    expect(editor).toContain('type="file" multiple');
    expect(editor).toContain("editorPhotosSkipped");
  });
});

describe("hidden section is an editable draft, never a guest ghost", () => {
  it("hidden story with content is absent for guests", () => {
    const film = toggleSection(
      { ...emptyWeddingFilm(), storyEn: "We met by the sea." },
      "story",
    );
    expect(guestSections(film, { hasVenue: false, countdownLive: false }))
      .not.toContain("story");
    expect(film.storyEn).toBe("We met by the sea."); // content kept
  });
  it("editor opens the hidden body with the draft note", () => {
    const editor = fs.readFileSync("src/components/settings/InvitationEditor.tsx", "utf8");
    expect(editor).toContain("editorHiddenDraft");
    expect(editor).not.toContain("{isOpen && !hidden && (");
  });
  it("touch targets are 44px and programme remove is named right", () => {
    const editor = fs.readFileSync("src/components/settings/InvitationEditor.tsx", "utf8");
    expect(editor).toContain("aria-label={dict.filmProgrammeRemove}");
    expect(editor).not.toContain('aria-label={dict.filmRemovePhoto}\n                  onClick={() => set({ program:');
    expect(editor.match(/min-h-11 min-w-11/g)?.length).toBeGreaterThanOrEqual(4);
  });
});

describe("organizer truncation is honest", () => {
  const ev = (id: string, date: string, state: "upcoming" | "finished") =>
    ({ id, name: id, date, clientLabel: null, state });
  it("calendar shows soonest 6 of 9, so 3 more must be said", () => {
    const events = Array.from({ length: 9 }, (_, i) =>
      ev(`e${i}`, `2027-0${1 + Math.floor(i / 3)}-1${i % 3}`, "upcoming"));
    const shown = calendarStrip(events).reduce((n, m) => n + m.items.length, 0);
    expect(shown).toBe(6);
    expect(events.length - shown).toBe(3);
  });
  it("repeat shows latest 3 finished", () => {
    const events = Array.from({ length: 5 }, (_, i) =>
      ev(`f${i}`, `2026-0${i + 1}-01`, "finished"));
    expect(repeatCandidates(events)).toHaveLength(3);
  });
  it("home business says the overflow in both languages' keys", () => {
    const home = fs.readFileSync("src/app/home/HomeBusiness.tsx", "utf8");
    expect(home).toContain("homeCalendarMore");
    expect(home).toContain("homeRepeatMore");
    for (const f of ["src/lib/i18n/en.ts", "src/lib/i18n/ar.ts"]) {
      const dict = fs.readFileSync(f, "utf8");
      for (const k of ["homeCalendarMore", "homeRepeatMore", "editorHiddenDraft", "editorPhotosSkipped"])
        expect(dict).toContain(k);
    }
  });
});
