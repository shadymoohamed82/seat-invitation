/**
 * Check2 slice A — editor/guest depth (2026-12-16).
 * (1) Occasion preview tap-to-edit parity with wedding: tapping
 *     name/photo/programme/place/countdown/music in the live
 *     preview opens+focuses that editor section; guests (no
 *     onPreviewTap) see no editor affordance and links stay links.
 * (2) Name-field undo parity: the event name joins the same
 *     session history as film edits — one blur commit = one step,
 *     undo/redo walk name and film steps in order.
 * (3) Distinct cover-photo slot: coverPhoto is its own slot,
 *     gallery photos are moments; legacy photos[0] still opens
 *     when no cover is set; total photo cap is unchanged.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { previewPartSection } from "@/lib/shared/invitation-editor";
import {
  emptySnapshotHistory,
  recordSnapshotEdit,
  redoSnapshot,
  undoSnapshot,
} from "@/lib/shared/editor-history";
import {
  effectivePhotos,
  emptyWeddingFilm,
  filmForDuplicate,
  filmHasContent,
  galleryPhotoCap,
  validateWeddingFilm,
} from "@/lib/shared/wedding-film";
import { ceremonyFeedFromFilm } from "@/lib/shared/ceremony-feed";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");
const PNG = "data:image/png;base64,iVBORw0KGgo=";
const photo = (captionEn: string) => ({ dataUrl: PNG, captionEn, captionAr: "" });

describe("occasion preview tap-to-edit parity", () => {
  it("every occasion preview part maps to a real editor section", () => {
    expect(previewPartSection("names")).toBe("cover");
    expect(previewPartSection("photo")).toBe("gallery");
    expect(previewPartSection("programme")).toBe("programme");
    expect(previewPartSection("location")).toBe("location");
    expect(previewPartSection("countdown")).toBe("countdown");
    expect(previewPartSection("music")).toBe("music");
    expect(previewPartSection("story")).toBe("story");
  });

  it("shell wires the occasion preview like the wedding preview, with its own hint", () => {
    const shell = read("src/components/settings/InvitationEditorShell.tsx");
    expect(shell).toContain("onPreviewTap={previewTap}");
    // All three previews receive the handler: occasion, wedding
    // film-on, and wedding film-off (Design44 — the film-off
    // preview is the exact published ceremony, tap parity too).
    expect(shell.match(/onPreviewTap=\{previewTap\}/g)).toHaveLength(3);
    expect(shell).toContain("dict.editorPreviewTapHintOccasion");
    // Field focus targets exist for the new parts.
    expect(shell).toContain("film-programme-add");
    expect(shell).toContain("film-map-place");
  });

  it("occasion ceremony exposes tap targets only in editor preview", () => {
    const ceremony = read("src/components/invite/OccasionCeremony.tsx");
    const sections = read("src/components/invite/OccasionCeremonySections.tsx");
    expect(ceremony).toContain("onPreviewTap");
    for (const part of ['"names"', '"photo"', '"countdown"', '"music"'])
      expect(ceremony).toContain(`onPreviewTap(${part})`);
    for (const part of ['"programme"', '"location"', '"photo"'])
      expect(sections).toContain(`tap(${part})`);
    // Guest path unchanged: no handler = plain ceremony, music toggles.
    expect(ceremony).toContain("onPreviewTap ?");
    // Editor preview must not navigate away via calendar/directions.
    expect(sections).toContain("onPreviewTap\n    ?");
  });

  it("editor fields carry the focus ids the shell scrolls to", () => {
    const editor = read("src/components/settings/InvitationEditor.tsx");
    for (const id of ["editor-name", "film-programme-add", "film-map-place", "film-add-photo", "film-music"])
      expect(editor).toContain(`id="${id}"`);
    // Duplicate settings-name id (details label) must not shadow focus.
    expect(editor).not.toContain('id="settings-name"');
  });
});

describe("name-field undo parity", () => {
  it("name commit is one step; undo/redo walk name and film in order", () => {
    const film0 = emptyWeddingFilm();
    const film1 = { ...film0, storyEn: "Us" };
    let h = emptySnapshotHistory();
    h = recordSnapshotEdit(h, { film: film0, name: "Layla & Omar" }, { film: film0, name: "Layla and Omar" }, 0);
    h = recordSnapshotEdit(h, { film: film0, name: "Layla and Omar" }, { film: film1, name: "Layla and Omar" }, 5000);
    expect(h.past).toHaveLength(2);
    const u1 = undoSnapshot(h, { film: film1, name: "Layla and Omar" })!;
    expect(u1.snapshot).toEqual({ film: film0, name: "Layla and Omar" });
    const u2 = undoSnapshot(u1.history, u1.snapshot)!;
    expect(u2.snapshot.name).toBe("Layla & Omar");
    const r1 = redoSnapshot(u2.history, u2.snapshot)!;
    expect(r1.snapshot.name).toBe("Layla and Omar");
    // A fresh edit after undo clears redo, name steps included.
    const branched = recordSnapshotEdit(u2.history, u2.snapshot, { film: film0, name: "New name" }, 9000);
    expect(branched.future).toHaveLength(0);
    // No-op name commit records nothing.
    expect(recordSnapshotEdit(h, { film: film1, name: "X" }, { film: film1, name: "X" }, 9999)).toBe(h);
  });

  it("shell records name saves and PATCHes undo/redo back, serialized", () => {
    const shell = read("src/components/settings/InvitationEditorShell.tsx");
    expect(shell).toContain("recordSnapshotEdit");
    expect(shell).toContain("undoSnapshot");
    expect(shell).toContain("onNameCommit");
    expect(shell).toContain("saveChain");
    const editor = read("src/components/settings/InvitationEditor.tsx");
    expect(editor).toContain("onNameCommit");
    // Uncommitted typing keeps native text undo in the name field.
    expect(editor).toContain("stopPropagation");
  });
});

describe("distinct cover-photo slot", () => {
  it("cover validates, duplicates as a copy, and counts as content", () => {
    const film = { ...emptyWeddingFilm(), coverPhoto: photo("Cover"), photos: [photo("Moment")] };
    const result = validateWeddingFilm(JSON.parse(JSON.stringify(film)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.film.coverPhoto?.captionEn).toBe("Cover");
    const copy = filmForDuplicate(result.film);
    copy.coverPhoto!.captionEn = "Changed";
    expect(result.film.coverPhoto?.captionEn).toBe("Cover");
    expect(filmHasContent({ ...emptyWeddingFilm(), coverPhoto: photo("C") })).toBe(true);
    // Legacy row without the slot validates to null.
    const legacy = validateWeddingFilm(emptyWeddingFilm());
    expect(legacy.ok && legacy.film.coverPhoto).toBeNull();
    // Junk cover is refused with a plain reason, never stored.
    const junk = validateWeddingFilm({ ...emptyWeddingFilm(), coverPhoto: { dataUrl: "https://x/y.png" } });
    expect(junk).toEqual({ ok: false, reason: "cover-photo-not-image" });
  });

  it("total cap unchanged: cover + gallery together stay within seven", () => {
    expect(galleryPhotoCap({ coverPhoto: null })).toBe(7);
    expect(galleryPhotoCap({ coverPhoto: photo("C") })).toBe(6);
    const over = validateWeddingFilm({
      ...emptyWeddingFilm(),
      coverPhoto: photo("C"),
      photos: Array.from({ length: 7 }, (_, i) => photo(String(i))),
    });
    expect(over).toEqual({ ok: false, reason: "too-many-photos" });
  });

  it("guest projection: distinct cover opens, gallery keeps every moment; legacy unchanged", () => {
    const withCover = { ...emptyWeddingFilm(), coverPhoto: photo("Cover"), photos: [photo("A"), photo("B")] };
    expect(effectivePhotos(withCover).map((p) => p.captionEn)).toEqual(["Cover", "A", "B"]);
    const feed = ceremonyFeedFromFilm(withCover, "birthday");
    expect(feed?.photos.map((p) => p.captionEn)).toEqual(["Cover", "A", "B"]);
    const legacy = { ...emptyWeddingFilm(), photos: [photo("First"), photo("Second")] };
    expect(effectivePhotos(legacy).map((p) => p.captionEn)).toEqual(["First", "Second"]);
    // Cover alone is content guests see (hero), no gallery ghost needed.
    expect(ceremonyFeedFromFilm({ ...emptyWeddingFilm(), coverPhoto: photo("Only") }, "henna")?.photos)
      .toHaveLength(1);
  });

  it("editor offers the slot; guest film hero honours it", () => {
    const editor = read("src/components/settings/InvitationEditor.tsx");
    expect(editor).toContain("coverPhoto");
    expect(editor).toContain("dict.editorCoverPhoto");
    expect(editor).toContain("dict.editorCoverPhotoWhat");
    expect(read("src/components/wedding-film/WeddingFilmSection.tsx")).toContain("effectivePhotos(film)");
  });

  it("new copy exists in both languages, language-pure", () => {
    for (const key of ["editorPreviewTapHintOccasion", "editorCoverPhoto", "editorCoverPhotoWhat",
      "editorCoverPhotoAdd", "editorCoverPhotoRemove", "editorGalleryPhotos",
      "designEditProgramme", "designEditPlace", "designEditCountdown"] as const) {
      expect(en[key].length).toBeGreaterThan(0);
      expect(ar[key].length).toBeGreaterThan(0);
      expect(ar[key]).not.toMatch(/[A-Za-z]/);
    }
  });
});
