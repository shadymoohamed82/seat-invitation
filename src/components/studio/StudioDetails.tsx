"use client";

/**
 * Studio details fields (Rebuild38 extraction from StudioClient,
 * file-size cleanliness): date first — the one required field —
 * then place, words, cover photo and programme, each marked
 * optional in words so the fast path reads as one field, not
 * five obligations. Every field carries the id a preview tap
 * or publish jump lands on, ringed while highlighted.
 * Gallery/music section toggles are not offered here: Studio
 * cannot add that content, so a toggle would be a ghost; they
 * live in the Settings editor where the content is added.
 */
import type { RefObject } from "react";
import { useLang } from "@/components/LanguageProvider";
import { PHOTO_ACCEPT } from "@/lib/photo";
import { occasionEditorSections } from "@/lib/shared/invitation-editor";
import type { EditorSectionId } from "@/lib/shared/wedding-film";
import type { StudioDraft } from "@/lib/shared/studio-draft";
import { roomFieldClass } from "@/components/shared/room-state";
import ProgrammeOrder from "./ProgrammeOrder";
import type { StudioCopy } from "./studio-copy";
import type { StudioMissing } from "./studio-flow";

const SECTION_LABEL = {
  countdown: "editorSectionCountdown",
  programme: "editorSectionProgramme",
  location: "editorSectionLocation",
} as const;

export default function StudioDetails({
  draft, set, copy, highlight, missing, showMissing,
  photoBusy, photoError, fileRef, onPickPhoto, onToggleSection,
}: {
  draft: StudioDraft;
  set: (patch: Partial<StudioDraft>) => void;
  copy: StudioCopy;
  highlight: string | null;
  missing: StudioMissing[];
  showMissing: boolean;
  photoBusy: boolean;
  photoError: string | null;
  fileRef: RefObject<HTMLInputElement | null>;
  onPickPhoto: (file: File | undefined) => void;
  onToggleSection: (id: EditorSectionId) => void;
}) {
  const { dict, lang } = useLang();
  const field = `mt-2 ${roomFieldClass}`;
  const ring = (id: string) =>
    `scroll-mt-24 rounded-2xl ${highlight === id ? "ring-2 ring-[var(--chrome-accent-solid)] ring-offset-2" : ""}`;
  return (
    <>
      {/* Only the date is required; everything after it is
          marked optional in words (form research: mark
          optional, not required) so the fast path reads
          as one field, not five obligations. */}
      <div id="studio-field-date" className={ring("studio-field-date")}>
      <label className="block">
        <span className="eyebrow">{dict.eventDate} <span className="chrome-ink-2 normal-case tracking-normal">· {copy.required}</span></span>
        <input
          type="datetime-local"
          value={draft.date}
          min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
          onChange={(e) => set({ date: e.target.value })}
          aria-invalid={(showMissing && missing.includes("date")) || undefined}
          aria-describedby={missing.includes("date") && draft.date ? "studio-date-error" : undefined}
          className={field}
        />
      </label>
      {draft.date && missing.includes("date") && (
        <p id="studio-date-error" role="alert" className="core-enter mt-2 text-sm font-semibold" style={{ color: "var(--chrome-danger)" }}>
          {copy.datePast}
        </p>
      )}
      </div>
      <div id="studio-field-place" className={ring("studio-field-place")}>
      <label className="block">
        <span className="eyebrow">{dict.editorMapPlace} <span className="chrome-ink-2 normal-case tracking-normal">· {copy.optional}</span></span>
        <input
          value={draft.place}
          onChange={(e) => set({ place: e.target.value })}
          maxLength={200}
          className={field}
        />
        <span className="chrome-ink-2 mt-1 block text-xs">{dict.editorMapPlaceWhat}</span>
      </label>
      </div>
      <div id="studio-field-invite-text" className={ring("studio-field-invite-text")}>
      <label className="block">
        <span className="eyebrow">{dict.inviteText} <span className="chrome-ink-2 normal-case tracking-normal">· {copy.optional}</span></span>
        <textarea
          value={draft.inviteText}
          onChange={(e) => set({ inviteText: e.target.value })}
          placeholder={dict.inviteTextPlaceholder}
          rows={3}
          maxLength={4000}
          className={field}
        />
        <span className="chrome-ink-2 mt-1 block text-xs">{dict.inviteTextHint}</span>
      </label>
      </div>
      <div id="studio-field-photo" className={ring("studio-field-photo")}>
        <span className="eyebrow">{dict.editorCoverPhoto} <span className="chrome-ink-2 normal-case tracking-normal">· {copy.optional}</span></span>
        {draft.coverPhoto && (
          // The chosen photo, visible where it was chosen —
          // before, the only proof sat inside the sealed
          // preview. Same data URL publish saves.
          // eslint-disable-next-line @next/next/no-img-element -- local draft data URL
          <img src={draft.coverPhoto} alt="" className="mt-2 h-28 w-44 rounded-2xl object-cover shadow-sm" />
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={photoBusy}
            aria-busy={photoBusy}
            onClick={() => fileRef.current?.click()}
            className="min-h-11 rounded-full border px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
          >
            {photoBusy ? copy.photoWorking
              : draft.coverPhoto ? copy.changePhoto
              : dict.editorCoverPhotoAdd}
          </button>
          {draft.coverPhoto && !photoBusy && (
            <button
              type="button"
              onClick={() => set({ coverPhoto: null })}
              className="min-h-11 rounded-full border px-4 py-2.5 text-sm font-semibold"
            >
              {dict.editorCoverPhotoRemove}
            </button>
          )}
        </div>
        {photoError && (
          <p role="alert" className="core-enter mt-2 text-sm font-semibold" style={{ color: "var(--chrome-danger)" }}>{photoError}</p>
        )}
        <input
          ref={fileRef}
          type="file"
          accept={PHOTO_ACCEPT}
          className="hidden"
          aria-label={dict.editorCoverPhotoAdd}
          onChange={(e) => {
            onPickPhoto(e.target.files?.[0]);
            // Reset so re-picking the same file after a
            // remove still fires onChange (was a dead tap).
            e.target.value = "";
          }}
        />
      </div>
      {/* Declutter r2: programme/sections summary-then-detail. */}
      <details id="studio-field-programme" data-studio-programme-details className={`${ring("studio-field-programme")} pt-2`}>
        <summary className="eyebrow flex min-h-11 cursor-pointer items-center">{dict.filmProgramme} <span className="chrome-ink-2 ms-2 normal-case tracking-normal">· {copy.optional}</span></summary>
        <div className="space-y-4 pt-2">
      <p className="chrome-ink-2 text-xs">{dict.filmProgrammeWhat}</p>
      <ProgrammeOrder
        program={draft.program}
        onChange={(program) => set({ program })}
        copy={{
          time: dict.filmProgrammeTime,
          programme: dict.filmProgramme,
          remove: dict.remove,
          drag: lang === "ar" ? "اسحب لترتيب الفقرة" : "Drag to reorder",
          pickedUp: lang === "ar" ? "اتمسكت الفقرة" : "Programme row picked up",
          dropped: lang === "ar" ? "اتحطت الفقرة" : "Programme row dropped",
          row: copy.row,
          undo: copy.undo,
          removedRow: copy.removedRow,
        }}
      />
      {draft.program.length < 6 && (
        <button
          type="button"
          onClick={() =>
            set({ program: [...draft.program, { time: "", label: "" }] })
          }
          className="min-h-11 rounded-full border px-4 py-2.5 text-sm font-semibold"
        >
          {dict.filmProgrammeAdd}
        </button>
      )}
      <ul className="space-y-2 pt-2">
        {occasionEditorSections(draft.occasion).map((id) => {
          const hidden = draft.hiddenSections.includes(id);
          const labelKey = SECTION_LABEL[id as keyof typeof SECTION_LABEL];
          if (!labelKey) return null;
          return (
            <li
              key={id}
              className="chrome-card flex items-center justify-between gap-3 px-4 py-3"
            >
              <span className={hidden ? "chrome-ink-2" : "font-semibold"}>
                {dict[labelKey]}
              </span>
              <button
                type="button"
                aria-pressed={!hidden}
                aria-label={`${hidden ? dict.editorAddSection : dict.editorRemoveSection}: ${dict[labelKey]}`}
                onClick={() => onToggleSection(id)}
                className="min-h-11 rounded-full border px-4 py-2 text-sm font-semibold"
              >
                {hidden ? dict.editorAddSection : dict.editorRemoveSection}
              </button>
            </li>
          );
        })}
      </ul></div></details>
    </>
  );
}
