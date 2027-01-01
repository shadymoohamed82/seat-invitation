"use client";

/**
 * Invitation editor core (2026-12-15) — the couple edits their
 * invitation section by section, like the best invitation editors
 * (research: numbered sections, Filled / To fill / Automatic,
 * hide keeps content, live preview beside): tap a section, edit
 * only it, remove a whole section, move it up or down. The cover
 * (their names) always stays. Waheed: emotion first (names +
 * photo lead), calm chrome with one gold accent (60-30-10), one
 * open section = one focus, choice diet over the old field dump.
 *
 * Every section is an independent opt-in: removed = no guest
 * ghost, empty = nothing renders, content is never deleted by
 * hiding. Writes go through the manage-gated film PUT (host-only);
 * names PATCH the event the same manage-gated way.
 */
import { useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import { PHOTO_ACCEPT, fileToDataUrl, resizePhotoToBudget, validatePhotoFile } from "@/lib/photo";
import {
  MAX_WEDDING_PHOTOS,
  MAX_WEDDING_PHOTO_BYTES,
  WEDDING_TRACKS,
  galleryPhotoCap,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";
import {
  EDITOR_OPEN_EVENT,
  moveSectionWithin,
  occasionEditorSections,
  planPhotoSelection,
  previewPartSection,
  resolveSectionOrder,
  sectionStatus,
  toggleSection,
  type EditorSectionId,
  type PreviewPart,
} from "@/lib/shared/invitation-editor";
import { ceremonyDirectionsUrl } from "@/components/invite/ceremony-logic";
import type { VenueTheme } from "@/lib/types";
import HallChoicePicker from "./HallChoicePicker";
import PhotoFocalPicker from "./PhotoFocalPicker";
import WeddingDesignPicker from "@/components/design/WeddingDesignPicker";
import { occasionDefaults } from "@/lib/shared/occasion-defaults";
import AiEditorStrip from "@/components/ai-journey/AiEditorStrip";

const SECTION_LABEL = {
  countdown: "editorSectionCountdown",
  programme: "editorSectionProgramme",
  location: "editorSectionLocation",
  hall: "editorSectionHall",
  story: "editorSectionStory",
  gallery: "editorSectionGallery",
  music: "editorSectionMusic",
  details: "editorSectionDetails",
  gifts: "editorSectionGifts",
} as const;

/** Sections whose guest position the couple can move. Countdown
 *  lives in the cover, music floats, details/gifts close the film
 *  — offering a move that guests would not see would be a lie. */
const REORDERABLE: ReadonlySet<EditorSectionId> = new Set([
  "programme", "location", "hall", "story", "gallery",
]);

const inputCls = "mt-1 w-full rounded-xl border px-3 py-2 text-sm";
const inputStyle = {
  background: "var(--chrome-surface)",
  borderColor: "var(--chrome-line-strong)",
  color: "var(--chrome-ink)",
};

export default function InvitationEditor({
  eventId,
  film,
  setFilm,
  theme,
  hasVenue,
  venuePhoto,
  eventName,
  eventType,
  variant = "wedding",
  onNameSaved,
  onNameCommit,
  onPhotoFailed,
  undo,
}: {
  eventId: string;
  film: WeddingFilm;
  setFilm: (film: WeddingFilm) => void;
  theme: VenueTheme;
  hasVenue: boolean;
  venuePhoto: string | null;
  eventName: string;
  eventType: string | null;
  /** Occasion hosts edit the same sections guests see on their
   *  ceremony — no wedding-only story/hall/details/gifts, cover
   *  is the name alone (slice A parity, one editor, no fork). */
  variant?: "wedding" | "occasion";
  onNameSaved?: (name: string) => void;
  /** Name undo parity: shell commits the name into the same
   *  history as film edits (PATCH + record). False = not saved. */
  onNameCommit?: (name: string) => Promise<boolean>;
  onPhotoFailed: () => void;
  /** Slice B undo: shell owns history + autosave; buttons here,
   *  keyboard on the shell section. Absent = no buttons. */
  undo?: { canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void };
}) {
  const { dict } = useLang();
  const [open, setOpen] = useState<EditorSectionId | "cover">("cover");
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  // Preview tap-to-edit: open the tapped part's section (even a
  // hidden draft) — the shell scrolls/focuses after this lands.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const part = (e as CustomEvent<PreviewPart>).detail;
      if (part) setOpen(previewPartSection(part));
    };
    window.addEventListener(EDITOR_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(EDITOR_OPEN_EVENT, onOpen);
  }, []);
  const set = (patch: Partial<WeddingFilm>) => setFilm({ ...film, ...patch });
  const occasion = variant === "occasion";
  const visible = occasion
    ? occasionEditorSections(eventType)
    : resolveSectionOrder(film.sectionOrder);
  const order = resolveSectionOrder(film.sectionOrder)
    .filter((id) => visible.includes(id));
  const suggestion = occasionDefaults(eventType);
  const directions = ceremonyDirectionsUrl({
    mapsUrl: film.mapsUrl,
    mapQuery: film.mapQuery,
  });

  async function saveName() {
    const name = (nameDraft ?? "").trim();
    setNameDraft(null);
    if (!name || name === eventName) return;
    if (onNameCommit) { await onNameCommit(name); return; }
    const res = await hostFetch(`/api/events/${eventId}`, eventId, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => null) as
      { event?: unknown } | null : null;
    if (res?.ok && data?.event && typeof data.event === "object") {
      onNameSaved?.(name);
    }
  }

  // Pick several at once (the best editors do); only what fits
  // the cap is taken and the rest is said out loud, never dropped
  // silently. One bad file does not lose the good ones.
  async function onPhotos(files: FileList | null) {
    if (!files?.length) return;
    const plan = planPhotoSelection(film.photos.length + (film.coverPhoto ? 1 : 0), files.length, MAX_WEDDING_PHOTOS);
    setPhotoNote(plan.skipped > 0
      ? dict.editorPhotosSkipped.replace("{take}", String(plan.take))
          .replace("{max}", String(MAX_WEDDING_PHOTOS)).replace("{skipped}", String(plan.skipped))
      : null);
    const added: WeddingFilm["photos"] = [];
    let failed = false;
    for (const file of [...files].slice(0, plan.take)) {
      if (validatePhotoFile(file)) { failed = true; continue; }
      try {
        const resized = await resizePhotoToBudget(file, MAX_WEDDING_PHOTO_BYTES);
        added.push({ dataUrl: await fileToDataUrl(resized), captionEn: "", captionAr: "" });
      } catch { failed = true; }
    }
    if (added.length) set({ photos: [...film.photos, ...added] });
    if (failed) onPhotoFailed();
  }

  // Distinct cover slot: one opening photo, apart from the
  // gallery moments; replacing it never touches the gallery.
  async function onCoverPhoto(file: File | undefined) {
    if (!file) return;
    if (validatePhotoFile(file)) { onPhotoFailed(); return; }
    try {
      const resized = await resizePhotoToBudget(file, MAX_WEDDING_PHOTO_BYTES);
      set({ coverPhoto: { dataUrl: await fileToDataUrl(resized),
        captionEn: film.coverPhoto?.captionEn ?? "", captionAr: film.coverPhoto?.captionAr ?? "" } });
    } catch { onPhotoFailed(); }
  }

  const textField = (
    field: keyof WeddingFilm,
    label: string,
    opts?: { area?: boolean; dir?: "ltr" | "auto" },
  ) => (
    <label key={field} className="block text-sm font-semibold">
      {label}
      {opts?.area ? (
        <textarea
          id={field === "storyEn" ? "film-story-en" : undefined}
          value={String(film[field] ?? "")}
          rows={3}
          dir="auto"
          className={inputCls}
          style={inputStyle}
          onChange={(e) => set({ [field]: e.target.value } as Partial<WeddingFilm>)}
        />
      ) : (
        <input
          id={field === "familiesEn" ? "film-families-en" : field === "familiesAr" ? "film-families-ar" : undefined}
          value={String(film[field] ?? "")}
          dir={opts?.dir ?? "auto"}
          className={inputCls}
          style={inputStyle}
          onChange={(e) => set({ [field]: e.target.value } as Partial<WeddingFilm>)}
        />
      )}
    </label>
  );

  const pair = (en: keyof WeddingFilm, ar: keyof WeddingFilm, enLabel: string, arLabel: string, area = false) => (
    <div className="grid gap-3 sm:grid-cols-2">
      {textField(en, enLabel, { area })}
      {textField(ar, arLabel, { area })}
    </div>
  );

  function sectionBody(id: EditorSectionId | "cover") {
    switch (id) {
      case "cover":
        return (
          <div className="grid gap-4">
            <label className="block text-sm font-semibold">
              {dict.editorNames}
              <input
                id="editor-name"
                value={nameDraft ?? eventName}
                dir="auto"
                className={inputCls}
                style={inputStyle}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={saveName}
                onKeyDown={(e) => {
                  // Enter commits the name (blur runs saveName) —
                  // blur-only saving read as "nothing happened" on
                  // a phone keyboard's return key.
                  if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); return; }
                  // Uncommitted typing keeps the browser's own text
                  // undo; once committed, the editor history owns it.
                  if ((e.ctrlKey || e.metaKey) && nameDraft !== null && nameDraft !== eventName)
                    e.stopPropagation();
                }}
              />
            </label>
            {/* Families render on occasion ceremonies too — editable here. */}
            {pair("familiesEn", "familiesAr", dict.filmFamiliesEn, dict.filmFamiliesAr)}
            {!occasion && (
            <div>
              <span className="text-sm font-semibold">{dict.designCatalogueTitle}</span>
              <span className="mb-3 block text-xs chrome-ink-3">{dict.designCatalogueWhat}</span>
              <WeddingDesignPicker
                value={film.designId}
                onChange={(designId) => set({ designId })}
                suggestedId={suggestion?.designId ?? null}
                sampleName={eventName || dict.designArchIvory}
              />
              {suggestion?.designId && (film.designId !== suggestion.designId || film.musicTrackId !== suggestion.musicTrackId) && (
                <button type="button"
                  onClick={() => set({ designId: suggestion.designId, musicTrackId: suggestion.musicTrackId })}
                  className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold"
                  style={{ borderColor: "var(--chrome-line-strong)" }}>
                  {dict.designUseSuggestion}
                </button>
              )}
            </div>
            )}
            {!occasion && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold">
                {dict.filmPhase}
                <select value={film.phaseMode} className={inputCls} style={inputStyle}
                  onChange={(e) => set({ phaseMode: e.target.value as WeddingFilm["phaseMode"] })}>
                  <option value="auto">{dict.filmPhaseAuto}</option>
                  <option value="save-the-date">{dict.filmPhaseSave}</option>
                  <option value="invitation">{dict.filmPhaseInvitation}</option>
                  <option value="thank-you">{dict.filmPhaseThanks}</option>
                </select>
              </label>
              <label className="block text-sm font-semibold">
                {dict.filmSaveUntil}
                <input type="datetime-local" className={inputCls} style={inputStyle}
                  value={film.saveTheDateUntil?.slice(0, 16) ?? ""}
                  onChange={(e) => set({ saveTheDateUntil: e.target.value ? new Date(e.target.value).toISOString() : null })} />
              </label>
            </div>
            )}
            {!occasion && pair("thankYouEn", "thankYouAr", dict.filmThankYouEn, dict.filmThankYouAr, true)}
          </div>
        );
      case "countdown":
        return <p className="text-sm chrome-ink-2">{dict.editorAutomatic} — {dict.filmPhaseAuto}</p>;
      case "programme":
        return (
          <div>
            {film.program.map((item, i) => (
              <div key={i} className="mt-2 flex flex-wrap gap-2">
                <input value={item.time} placeholder={dict.choiceProgramTime} aria-label={dict.choiceProgramTime} dir="ltr"
                  className="w-24 rounded-xl border px-3 py-2 text-sm" style={inputStyle}
                  onChange={(e) => set({ program: film.program.map((x, j) => j === i ? { ...x, time: e.target.value } : x) })} />
                <input value={item.labelEn} placeholder={dict.choiceProgramEn} aria-label={dict.choiceProgramEn} dir="auto"
                  className="min-w-40 flex-1 rounded-xl border px-3 py-2 text-sm" style={inputStyle}
                  onChange={(e) => set({ program: film.program.map((x, j) => j === i ? { ...x, labelEn: e.target.value } : x) })} />
                <input value={item.labelAr} placeholder={dict.choiceProgramAr} aria-label={dict.choiceProgramAr} dir="auto"
                  className="min-w-40 flex-1 rounded-xl border px-3 py-2 text-sm" style={inputStyle}
                  onChange={(e) => set({ program: film.program.map((x, j) => j === i ? { ...x, labelAr: e.target.value } : x) })} />
                <button type="button" aria-label={dict.filmProgrammeRemove}
                  onClick={() => set({ program: film.program.filter((_, j) => j !== i) })}
                  className="min-h-11 min-w-11 px-2 text-sm font-bold chrome-ink-2">×</button>
              </div>
            ))}
            {film.program.length < 6 && (
              <button id="film-programme-add" type="button"
                onClick={() => set({ program: [...film.program, { time: "", labelEn: "", labelAr: "" }] })}
                className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold"
                style={{ borderColor: "var(--chrome-line-strong)" }}>
                {dict.choiceProgramAdd} ({film.program.length}/6)
              </button>
            )}
          </div>
        );
      case "location":
        return (
          <div className="grid gap-4">
            <label className="block text-sm font-semibold">
              {dict.editorMapPlace}
              <input id="film-map-place" value={film.mapQuery} dir="auto" className={inputCls} style={inputStyle}
                onChange={(e) => set({ mapQuery: e.target.value })} />
              <span className="mt-1 block text-xs font-normal chrome-ink-3">{dict.editorMapPlaceWhat}</span>
            </label>
            {textField("mapsUrl", dict.filmMapsUrl, { dir: "ltr" })}
            {directions ? (
              <a href={directions} target="_blank" rel="noreferrer noopener"
                className="btn-secondary w-fit rounded-full border px-4 py-2 text-sm font-bold"
                style={{ borderColor: theme.gold, color: "var(--chrome-ink)" }}>
                {dict.editorMapCheck}
              </a>
            ) : (
              <p className="text-sm chrome-ink-2" role="status">{dict.editorMapNoPlace}</p>
            )}
            {pair("locationNoteEn", "locationNoteAr", dict.filmLocationNoteEn, dict.filmLocationNoteAr)}
          </div>
        );
      case "hall":
        return <HallChoicePicker film={film} set={set} theme={theme} hasVenue={hasVenue} venuePhoto={venuePhoto} />;
      case "story":
        return pair("storyEn", "storyAr", dict.filmStoryEn, dict.filmStoryAr, true);
      case "gallery":
        return (
          <div>
            <span className="block text-sm font-bold">{dict.editorCoverPhoto}</span>
            <span className="mt-1 block text-xs chrome-ink-3">{dict.editorCoverPhotoWhat}</span>
            <input ref={coverRef} type="file" accept={PHOTO_ACCEPT} className="hidden"
              onChange={(e) => { void onCoverPhoto(e.target.files?.[0]); e.target.value = ""; }} />
            {film.coverPhoto ? (
              <div className="mt-3 w-36">
                <PhotoFocalPicker
                  photo={film.coverPhoto}
                  badge={dict.photoCoverBadge}
                  onChange={(focal) => set({ coverPhoto: { ...film.coverPhoto!, ...focal } })}
                />
                <input value={film.coverPhoto.captionEn} placeholder={dict.filmCaptionEn} aria-label={dict.filmCaptionEn} dir="auto"
                  className={inputCls} style={inputStyle}
                  onChange={(e) => set({ coverPhoto: { ...film.coverPhoto!, captionEn: e.target.value } })} />
                <input value={film.coverPhoto.captionAr} placeholder={dict.filmCaptionAr} aria-label={dict.filmCaptionAr} dir="auto"
                  className={inputCls} style={inputStyle}
                  onChange={(e) => set({ coverPhoto: { ...film.coverPhoto!, captionAr: e.target.value } })} />
                <div className="mt-1 flex flex-wrap gap-3 text-xs font-semibold">
                  <button type="button" className="min-h-11 underline chrome-ink-2"
                    onClick={() => coverRef.current?.click()}>{dict.editorCoverPhotoAdd}</button>
                  <button type="button" className="min-h-11 underline chrome-ink-2"
                    onClick={() => set({ coverPhoto: null })}>{dict.editorCoverPhotoRemove}</button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => coverRef.current?.click()}
                className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold"
                style={{ borderColor: theme.gold }}>
                {dict.editorCoverPhotoAdd}
              </button>
            )}
            <span className="mt-5 block text-sm font-bold">{dict.editorGalleryPhotos}</span>
            <span className="mt-1 block text-xs chrome-ink-3">{dict.filmPhotosWhat}</span>
            <div className="mt-3 flex flex-wrap gap-3">
              {film.photos.map((photo, i) => (
                <div key={i} className="w-36">
                  <PhotoFocalPicker
                    photo={photo}
                    badge={i === 0 && !film.coverPhoto ? dict.photoCoverBadge : undefined}
                    onChange={(focal) => set({ photos: film.photos.map((p, j) => j === i ? { ...p, ...focal } : p) })}
                  />
                  <input value={photo.captionEn} placeholder={dict.filmCaptionEn} aria-label={dict.filmCaptionEn} dir="auto"
                    className={inputCls} style={inputStyle}
                    onChange={(e) => set({ photos: film.photos.map((p, j) => j === i ? { ...p, captionEn: e.target.value } : p) })} />
                  <input value={photo.captionAr} placeholder={dict.filmCaptionAr} aria-label={dict.filmCaptionAr} dir="auto"
                    className={inputCls} style={inputStyle}
                    onChange={(e) => set({ photos: film.photos.map((p, j) => j === i ? { ...p, captionAr: e.target.value } : p) })} />
                  <div className="mt-1 flex gap-3 text-xs font-semibold">
                    {i > 0 && (
                      <button type="button" className="min-h-11 min-w-11 underline chrome-ink-2" aria-label={dict.editorMoveUp}
                        onClick={() => { const photos = [...film.photos]; [photos[i - 1], photos[i]] = [photos[i], photos[i - 1]]; set({ photos }); }}>↑</button>
                    )}
                    {i < film.photos.length - 1 && (
                      <button type="button" className="min-h-11 min-w-11 underline chrome-ink-2" aria-label={dict.editorMoveDown}
                        onClick={() => { const photos = [...film.photos]; [photos[i + 1], photos[i]] = [photos[i], photos[i + 1]]; set({ photos }); }}>↓</button>
                    )}
                    <button type="button" className="min-h-11 underline chrome-ink-2"
                      onClick={() => set({ photos: film.photos.filter((_, j) => j !== i) })}>
                      {dict.filmRemovePhoto}
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {film.photos.length < galleryPhotoCap(film) && (
              <>
                <input ref={fileRef} type="file" multiple accept={PHOTO_ACCEPT} className="hidden"
                  onChange={(e) => { void onPhotos(e.target.files); e.target.value = ""; }} />
                {photoNote && <p className="mt-2 text-xs font-semibold chrome-ink-2" role="status">{photoNote}</p>}
                <button id="film-add-photo" type="button" onClick={() => fileRef.current?.click()}
                  className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold"
                  style={{ borderColor: "var(--chrome-line-strong)" }}>
                  {dict.filmAddPhoto} ({film.photos.length + (film.coverPhoto ? 1 : 0)}/{MAX_WEDDING_PHOTOS})
                </button>
              </>
            )}
          </div>
        );
      case "music":
        return (
          <label className="block text-sm font-semibold">
            {dict.filmMusicChoice}
            <select id="film-music" value={film.musicTrackId ?? ""} className={inputCls} style={inputStyle}
              onChange={(e) => set({ musicTrackId: e.target.value || null })}>
              <option value="">{dict.filmMusicNone}</option>
              {WEDDING_TRACKS.map((track) => (
                <option key={track.id} value={track.id}>{dict[track.nameKey]}</option>
              ))}
            </select>
          </label>
        );
      case "details":
        return (
          <div className="grid gap-4">
            {textField("doorsTime", dict.filmDoorsTime)}
            {pair("dressEn", "dressAr", dict.filmDressEn, dict.filmDressAr)}
            {pair("parkingEn", "parkingAr", dict.filmParkingEn, dict.filmParkingAr)}
            {pair("childrenEn", "childrenAr", dict.filmChildrenEn, dict.filmChildrenAr)}
          </div>
        );
      case "gifts":
        return (
          <div className="grid gap-4">
            {pair("giftsEn", "giftsAr", dict.filmGiftsEn, dict.filmGiftsAr)}
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex gap-2">
                  <input value={film.giftLinks[i]?.label ?? ""} placeholder={dict.filmGiftLinkLabel} aria-label={dict.filmGiftLinkLabel} dir="auto"
                    className={inputCls} style={inputStyle}
                    onChange={(e) => {
                      const links = [...film.giftLinks];
                      links[i] = { label: e.target.value, url: links[i]?.url ?? "" };
                      set({ giftLinks: links.filter((l) => l.label || l.url) });
                    }} />
                  <input value={film.giftLinks[i]?.url ?? ""} placeholder={dict.filmGiftLinkUrl} aria-label={dict.filmGiftLinkUrl} dir="ltr"
                    className={inputCls} style={inputStyle}
                    onChange={(e) => {
                      const links = [...film.giftLinks];
                      links[i] = { label: links[i]?.label ?? "", url: e.target.value };
                      set({ giftLinks: links.filter((l) => l.label || l.url) });
                    }} />
                </div>
              ))}
            </div>
          </div>
        );
    }
  }

  const badge = (id: EditorSectionId) => {
    const status = sectionStatus(film, id, { hasVenue });
    const label = {
      filled: dict.editorFilled,
      "to-fill": dict.editorToFill,
      automatic: dict.editorAutomatic,
      hidden: dict.editorHidden,
    }[status];
    return (
      <span className="rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
        style={{
          borderColor: status === "filled" ? theme.gold : "var(--chrome-line-strong)",
          opacity: status === "hidden" ? 0.55 : 1,
        }}>
        {label}
      </span>
    );
  };

  const row = (id: EditorSectionId | "cover", index: number) => {
    const isOpen = open === id;
    const hidden = id !== "cover" && film.hiddenSections.includes(id);
    return (
      <div key={id} id={`editor-section-${id}`} className="scroll-mt-24 rounded-2xl border"
        style={{ borderColor: isOpen ? theme.gold : "var(--chrome-line)", opacity: hidden ? 0.75 : 1 }}>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <button type="button" aria-expanded={isOpen}
            onClick={() => setOpen(isOpen ? "cover" : id)}
            className="flex min-h-11 min-w-[8rem] flex-1 items-center gap-3 text-start">
            <span className="text-xs font-bold chrome-ink-3" dir="ltr">{index + 1}</span>
            <span className="min-w-0 flex-1 break-words text-sm font-bold">
              {id === "cover" ? (occasion ? dict.editorCoverOccasion : dict.editorCover) : dict[SECTION_LABEL[id]]}
            </span>
            {id !== "cover" && badge(id)}
          </button>
          {id !== "cover" && REORDERABLE.has(id) && !hidden && (
            <>
              <button type="button" aria-label={dict.editorMoveUp} className="min-h-11 min-w-11 px-1.5 text-base font-bold chrome-ink-2"
                onClick={() => setFilm(moveSectionWithin(film, id, -1, visible))}>↑</button>
              <button type="button" aria-label={dict.editorMoveDown} className="min-h-11 min-w-11 px-1.5 text-base font-bold chrome-ink-2"
                onClick={() => setFilm(moveSectionWithin(film, id, 1, visible))}>↓</button>
            </>
          )}
          {id !== "cover" && (
            <button type="button"
              className="btn-secondary min-h-11 rounded-full border px-3 py-1 text-xs font-bold"
              style={{ borderColor: "var(--chrome-line-strong)" }}
              onClick={() => setFilm(toggleSection(film, id))}>
              {hidden ? dict.editorAddSection : dict.editorRemoveSection}
            </button>
          )}
        </div>
        {isOpen && (
          <div className="border-t px-4 py-4" style={{ borderColor: "var(--chrome-line)" }}>
            {hidden && <p className="mb-3 text-xs font-semibold chrome-ink-2" role="status">{dict.editorHiddenDraft}</p>}
            {id === "cover" && <p className="mb-3 text-xs chrome-ink-3">{dict.editorCoverWhat}</p>}
            {sectionBody(id)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="text-base font-bold">{dict.editorTitle}</span>
          <span className="mt-1 block text-xs chrome-ink-3">{dict.editorWhat}</span>
        </div>
        {undo && (
          <div className="flex shrink-0 gap-2">
            <button type="button" data-editor-undo disabled={!undo.canUndo} onClick={undo.onUndo}
              aria-keyshortcuts="Control+Z Meta+Z"
              className="btn-secondary min-h-11 rounded-full border px-4 py-2 text-sm font-bold disabled:opacity-40"
              style={{ borderColor: "var(--chrome-line-strong)" }}>
              ↩ {dict.editorUndo}
            </button>
            <button type="button" data-editor-redo disabled={!undo.canRedo} onClick={undo.onRedo}
              aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
              className="btn-secondary min-h-11 rounded-full border px-4 py-2 text-sm font-bold disabled:opacity-40"
              style={{ borderColor: "var(--chrome-line-strong)" }}>
              {dict.editorRedo} ↪
            </button>
          </div>
        )}
      </div>
      {undo && <span className="mt-1 block text-xs chrome-ink-3">{dict.editorUndoHint}</span>}      {/* Slice C: the assistant where the words are written —
          wedding: invitation/story/programme/ask; occasion has no
          story field, so none is promised. Drafts land in their
          fields only on the host's approve tap in the panel. */}
      <AiEditorStrip
        eventId={eventId}
        variant={occasion ? "occasion" : "editor"}
        storyFilled={Boolean(film.storyEn.trim() || film.storyAr.trim())}
        programmeFilled={film.program.length > 0}
      />
      <div className="mt-4 grid gap-2.5">
        {row("cover", 0)}
        {order.map((id, i) => row(id, i + 1))}
      </div>
    </div>
  );
}
