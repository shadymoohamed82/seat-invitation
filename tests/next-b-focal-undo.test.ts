/**
 * Slice B — photo focal point + editor undo (2026-12-16).
 * Focal: host point persists in the film JSON, guest feed
 * carries it re-normalised, every guest crop honours it.
 * Undo: section remove/reorder + field edits, typing/drag
 * bursts coalesce to one step, redo cleared by a new edit,
 * history bounded. Autosave safety is structural (undo flows
 * through the same serialized save) and asserted on source.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  focalFromPointer,
  focalObjectPosition,
  isFocalCentred,
  normalizeFocalAxis,
  nudgeFocal,
} from "@/lib/shared/photo-focal";
import {
  emptyWeddingFilm,
  filmForDuplicate,
  validateWeddingFilm,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";
import { ceremonyFeedFromFilm, localizeCeremonyFeed } from "@/lib/shared/ceremony-feed";
import {
  EDITOR_HISTORY_CAP,
  emptyEditorHistory,
  recordEdit,
  redoEdit,
  undoEdit,
} from "@/lib/shared/editor-history";
import { moveSection, toggleSection } from "@/lib/shared/invitation-editor";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");
const PNG = "data:image/png;base64,iVBORw0KGgo=";

function filmWithPhoto(focalX?: number, focalY?: number): WeddingFilm {
  const film = emptyWeddingFilm();
  film.photos = [{ dataUrl: PNG, captionEn: "Us", captionAr: "", focalX, focalY }];
  film.hallPhoto = { dataUrl: PNG, captionEn: "", captionAr: "", focalX: 20, focalY: 80 };
  return film;
}

describe("focal point rules", () => {
  it("absent/invalid = centre, values clamp and round, 50 = absent", () => {
    expect(normalizeFocalAxis(undefined)).toBeUndefined();
    expect(normalizeFocalAxis("30")).toBeUndefined();
    expect(normalizeFocalAxis(Number.NaN)).toBeUndefined();
    expect(normalizeFocalAxis(-40)).toBe(0);
    expect(normalizeFocalAxis(140)).toBe(100);
    expect(normalizeFocalAxis(33.6)).toBe(34);
    expect(normalizeFocalAxis(50)).toBeUndefined();
    expect(focalObjectPosition(undefined)).toBe("50% 50%");
    expect(focalObjectPosition({ focalX: 25, focalY: 75 })).toBe("25% 75%");
    expect(isFocalCentred({})).toBe(true);
    expect(isFocalCentred({ focalX: 25 })).toBe(false);
  });

  it("pointer maps to percents, clamped at the frame edges", () => {
    const rect = { left: 100, top: 50, width: 200, height: 100 };
    expect(focalFromPointer(rect, 150, 75)).toEqual({ focalX: 25, focalY: 25 });
    expect(focalFromPointer(rect, 0, 999)).toEqual({ focalX: 0, focalY: 100 });
    expect(focalFromPointer(rect, 200, 100)).toEqual({ focalX: undefined, focalY: undefined });
  });

  it("keyboard nudge is physical and clamped (no RTL mirror)", () => {
    expect(nudgeFocal({ focalX: 98, focalY: 2 }, 10, -10)).toEqual({ focalX: 100, focalY: 0 });
    expect(nudgeFocal({}, -2, 0)).toEqual({ focalX: 48, focalY: undefined });
  });
});

describe("focal persistence + guest feed", () => {
  it("validateWeddingFilm keeps focal on cover/gallery + hall photo, drops junk", () => {
    const film = filmWithPhoto(25, 75);
    film.photos.push({ dataUrl: PNG, captionEn: "", captionAr: "", focalX: 999, focalY: -5 });
    const result = validateWeddingFilm(JSON.parse(JSON.stringify(film)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.film.photos[0]).toMatchObject({ focalX: 25, focalY: 75 });
    expect(result.film.photos[1]).toMatchObject({ focalX: 100, focalY: 0 });
    expect(result.film.hallPhoto).toMatchObject({ focalX: 20, focalY: 80 });
    // Legacy row without focal validates to centre (undefined).
    const legacy = validateWeddingFilm({ ...emptyWeddingFilm(), photos: [{ dataUrl: PNG, captionEn: "", captionAr: "" }] });
    expect(legacy.ok && legacy.film.photos[0].focalX).toBeUndefined();
  });

  it("duplicate carries focal as a copy, not a reference", () => {
    const film = filmWithPhoto(25, 75);
    const copy = filmForDuplicate(film);
    expect(copy.photos[0]).toMatchObject({ focalX: 25, focalY: 75 });
    copy.photos[0].focalX = 90;
    expect(film.photos[0].focalX).toBe(25);
  });

  it("ceremony feed carries focal EN and AR alike", () => {
    const feed = ceremonyFeedFromFilm(filmWithPhoto(25, 75), "wedding");
    expect(feed?.photos[0]).toMatchObject({ focalX: 25, focalY: 75 });
    for (const lang of ["en", "ar"] as const) {
      const rich = localizeCeremonyFeed(feed!, lang);
      expect(focalObjectPosition(rich.photos[0])).toBe("25% 75%");
    }
  });

  it("every guest crop honours focal; venue photos untouched", () => {
    const wedding = read("src/components/invite/WeddingCeremony.tsx")
      + read("src/components/invite/WeddingSealedEnvelope.tsx"); // cover extracted 2026-12-20
    // Invite35: sealed cover crops (both worlds) honour focal.
    expect(wedding.match(/focalObjectPosition\(cover\)/g)).toHaveLength(2);
    expect(wedding.match(/focalObjectPosition\(hero\)/g)).toHaveLength(2);
    expect(wedding.match(/focalObjectPosition\(photo\)/g)).toHaveLength(2);
    expect(read("src/components/invite/OccasionCeremony.tsx")).toContain("focalObjectPosition(hero)");
    expect(read("src/components/invite/OccasionCeremonySections.tsx")).toContain("focalObjectPosition(photo)");
    const film = read("src/components/wedding-film/WeddingFilmSection.tsx");
    expect(film).toContain("focalObjectPosition(hero)");
    expect(film).toContain("focalObjectPosition(photo)");
    expect(film).toContain("focalObjectPosition(film.hallPhoto)");
    // Host picker is tap/drag + keyboard, on cover/gallery/hall/legacy.
    const picker = read("src/components/settings/PhotoFocalPicker.tsx");
    expect(picker).toContain("onPointerDown");
    expect(picker).toContain("setPointerCapture");
    expect(picker).toContain("ArrowLeft");
    expect(read("src/components/settings/InvitationEditor.tsx")).toContain("PhotoFocalPicker");
    expect(read("src/components/settings/HallChoicePicker.tsx")).toContain("PhotoFocalPicker");
    expect(read("src/components/settings/WeddingFilmSection.tsx")).toContain("PhotoFocalPicker");
  });

  it("API schema accepts focal percents only in range", () => {
    const schema = read("src/lib/shared/api-schemas/events.ts");
    expect(schema).toContain("focalX: z.number().min(0).max(100).optional()");
    expect(schema).toContain("focalY: z.number().min(0).max(100).optional()");
  });
});

describe("editor undo history", () => {
  it("section remove and reorder undo/redo exactly", () => {
    const base = emptyWeddingFilm();
    let h = emptyEditorHistory();
    const removed = toggleSection(base, "gallery");
    h = recordEdit(h, base, removed, 0);
    const moved = moveSection(removed, "story", -1);
    h = recordEdit(h, removed, moved, 5000);
    const step1 = undoEdit(h, moved)!;
    expect(step1.film).toBe(removed);
    const step2 = undoEdit(step1.history, step1.film)!;
    expect(step2.film).toBe(base);
    expect(step2.film.hiddenSections).toEqual([]);
    const redo = redoEdit(step2.history, step2.film)!;
    expect(redo.film).toBe(removed);
    expect(redo.film.hiddenSections).toEqual(["gallery"]);
  });

  it("a typing burst is one step; a later burst is another", () => {
    const base = emptyWeddingFilm();
    let h = emptyEditorHistory();
    let current = base;
    for (const [i, storyEn] of ["O", "Ou", "Our"].entries()) {
      const next = { ...current, storyEn };
      h = recordEdit(h, current, next, i * 120);
      current = next;
    }
    expect(h.past).toHaveLength(1);
    const later = { ...current, storyEn: "Our story" };
    h = recordEdit(h, current, later, 5000);
    expect(h.past).toHaveLength(2);
    expect(undoEdit(h, later)!.film.storyEn).toBe("Our");
  });

  it("a focal drag (photos stream) is one step", () => {
    const base = filmWithPhoto(undefined, undefined);
    let h = emptyEditorHistory();
    let current = base;
    for (const [i, focalX] of [55, 62, 70].entries()) {
      const next = { ...current, photos: [{ ...current.photos[0], focalX }] };
      h = recordEdit(h, current, next, i * 80);
      current = next;
    }
    expect(h.past).toHaveLength(1);
    expect(undoEdit(h, current)!.film.photos[0].focalX).toBeUndefined();
  });

  it("discrete clicks never coalesce; new edit clears redo; cap holds", () => {
    const base = emptyWeddingFilm();
    let h = emptyEditorHistory();
    const a = { ...base, designId: "garden-dusk" as const };
    const b = { ...a, designId: "quiet-line" as const };
    h = recordEdit(h, base, a, 0);
    h = recordEdit(h, a, b, 100);
    expect(h.past).toHaveLength(2);
    const undone = undoEdit(h, b)!;
    expect(undone.history.future).toHaveLength(1);
    const branched = recordEdit(undone.history, undone.film, { ...undone.film, musicTrackId: "first-dance" }, 200);
    expect(branched.future).toEqual([]);
    let capped = emptyEditorHistory();
    let cur = base;
    for (let i = 0; i < EDITOR_HISTORY_CAP + 20; i++) {
      const next = { ...cur, hiddenSections: i % 2 ? [] : ["gifts" as const] };
      capped = recordEdit(capped, cur, next, i * 2000);
      cur = next;
    }
    expect(capped.past.length).toBeLessThanOrEqual(EDITOR_HISTORY_CAP);
    expect(undoEdit(emptyEditorHistory(), base)).toBeNull();
    expect(redoEdit(emptyEditorHistory(), base)).toBeNull();
  });

  it("undo is wired: buttons, keyboard, serialized autosave", () => {
    const editor = read("src/components/settings/InvitationEditor.tsx");
    expect(editor).toContain("data-editor-undo");
    expect(editor).toContain("data-editor-redo");
    // Merge: history lives in slice A's extracted shell, not the
    // old WeddingFilmSection monolith.
    const shell = read("src/components/settings/InvitationEditorShell.tsx");
    expect(shell).toContain("onKeyDown={onEditorKeyDown}");
    expect(shell).toContain("saveChain.current = saveChain.current.then");
    expect(shell).toContain("recordSnapshotEdit(historyRef.current"); // name+film history (check2-a)
    // No automatic sending: undo only saves the film, like an edit.
    expect(shell).not.toMatch(/undo[\s\S]{0,200}(send|notify|whatsapp)/i);
  });
});

describe("copy purity", () => {
  it("new keys exist in EN and AR, each in its own language", () => {
    for (const key of ["editorUndo", "editorRedo", "editorUndoHint", "photoFocalHint", "photoFocalLabel", "photoFocalReset", "photoCoverBadge"] as const) {
      expect(en[key], key).toBeTruthy();
      expect(ar[key], key).toBeTruthy();
      expect(en[key]).not.toMatch(/[\u0600-\u06FF]/);
      expect(ar[key]).toMatch(/[\u0600-\u06FF]/);
    }
  });
});
