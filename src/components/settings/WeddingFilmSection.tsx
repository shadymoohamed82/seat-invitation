"use client";

/**
 * Host settings for the wedding film (Wave 4, W4-04). Everything
 * optional, nothing forced: enable toggle, up to 7 couple photos
 * (resized on device to ~180 KB, EXIF stripped by re-encode),
 * bundled royalty-free music only (no upload — that waits for
 * object storage + rights), "the night" rows, display-only gifts,
 * and the same-link phase. Saves through the host-gated PUT.
 */
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import { fileToDataUrl, resizePhotoToBudget, validatePhotoFile } from "@/lib/photo";
import {
  MAX_WEDDING_PHOTOS,
  MAX_WEDDING_PHOTO_BYTES,
  WEDDING_TRACKS,
  emptyWeddingFilm,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";
import type { VenueTheme } from "@/lib/types";
import HallChoicePicker from "./HallChoicePicker";
import InvitationEditor from "./InvitationEditor";
import GuestWeddingFilmSection from "@/components/wedding-film/WeddingFilmSection";
import WeddingDesignPicker from "@/components/design/WeddingDesignPicker";
import { occasionDefaults } from "@/lib/shared/occasion-defaults";
import { EDITOR_OPEN_EVENT, previewPartSection } from "@/lib/shared/invitation-editor";
import { resolveWeddingPhase } from "@/lib/shared/wedding-film";
import {
  addProgrammeRow,
  ceremonySettingsMode,
  filmForOccasionSave,
  removeProgrammeRow,
  updateProgrammeRow,
} from "./ceremony-settings-logic";

const TEXT_FIELDS = [
  ["familiesEn", "filmFamiliesEn"], ["familiesAr", "filmFamiliesAr"],
  ["storyEn", "filmStoryEn"], ["storyAr", "filmStoryAr"],
  ["doorsTime", "filmDoorsTime"],
  ["locationNoteEn", "filmLocationNoteEn"], ["locationNoteAr", "filmLocationNoteAr"],
  ["mapsUrl", "filmMapsUrl"],
  ["dressEn", "filmDressEn"], ["dressAr", "filmDressAr"],
  ["parkingEn", "filmParkingEn"], ["parkingAr", "filmParkingAr"],
  ["childrenEn", "filmChildrenEn"], ["childrenAr", "filmChildrenAr"],
  ["giftsEn", "filmGiftsEn"], ["giftsAr", "filmGiftsAr"],
  ["thankYouEn", "filmThankYouEn"], ["thankYouAr", "filmThankYouAr"],
] as const;

function HostCeremonySection({
  eventId,
  theme,
  hasVenue = false,
  venuePhoto = null,
  eventName = "",
  eventDate = "",
  venueLine = "",
  eventType = null,
}: {
  eventId: string;
  theme: VenueTheme;
  hasVenue?: boolean;
  venuePhoto?: string | null;
  /** Premium merge wiring: live form state for the edit-in-place
   *  guest-film preview (filmOverride, no fetch). */
  eventName?: string;
  eventDate?: string;
  venueLine?: string;
  /** Occasion label — only for the design/music suggestion. */
  eventType?: string | null;
}) {
  const { dict } = useLang();
  const [film, setFilm] = useState<WeddingFilm>(emptyWeddingFilm());
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    hostFetch(`/api/events/${eventId}/wedding-film`, eventId, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.film) setFilm({ ...emptyWeddingFilm(), ...d.film });
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [eventId]);

  const set = (patch: Partial<WeddingFilm>) => setFilm((f) => ({ ...f, ...patch }));
  const suggestion = occasionDefaults(eventType);
  // Edit-in-place: tapping the preview jumps to that field.
  const previewTap = (part: "names" | "photo" | "story" | "music") => {
    const id = { names: "settings-name", photo: "film-add-photo", story: "film-story-en", music: "film-music" }[part];
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    const focusable = el?.querySelector<HTMLElement>("input, select, button") ?? el;
    window.setTimeout(() => focusable?.focus(), 350);
  };

  async function onPhoto(file: File | undefined) {
    if (!file || film.photos.length >= MAX_WEDDING_PHOTOS) return;
    if (validatePhotoFile(file)) {
      setNotice(dict.filmSaveFailed);
      return;
    }
    try {
      const resized = await resizePhotoToBudget(file, MAX_WEDDING_PHOTO_BYTES);
      const dataUrl = await fileToDataUrl(resized);
      set({ photos: [...film.photos, { dataUrl, captionEn: "", captionAr: "" }] });
    } catch {
      setNotice(dict.filmSaveFailed);
    }
  }

  async function save() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/wedding-film`, eventId, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "occasion" ? filmForOccasionSave(film) : film),
      });
      setNotice(res.ok ? (mode === "occasion" ? dict.ceremonySaved : dict.filmSaved) : dict.filmSaveFailed);
    } catch {
      setNotice(dict.filmSaveFailed);
    } finally {
      setBusy(false);
    }
  }

  // Slice L4: wedding hosts edit the film; occasion hosts edit
  // their own ceremony (same shape/feed, their words, only what
  // guests see); other events are offered neither — unless rich
  // content already exists, which stays editable, never stranded.
  // Until the fetch lands, a non-wedding/non-occasion event shows
  // nothing rather than flashing a wedding film at a conference.
  const mode = ceremonySettingsMode(eventType, loaded ? film : null);
  if (mode === "hidden") return null;
  const occasion = mode === "occasion";
  const inputCls = "mt-1 w-full rounded-xl border px-3 py-2 text-sm";
  const inputStyle = { background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" };

  return (
    <section
      id="settings-wedding-film"
      className="mt-6 rounded-2xl border p-5"
      style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line)", color: "var(--chrome-ink)" }}
    >
      <span className="eyebrow chrome-ink-2">{occasion ? dict.ceremonySettingsTitle : dict.filmSettingsTitle}</span>
      <span className="mt-1 block text-xs chrome-ink-3">{occasion ? dict.ceremonySettingsWhat : dict.filmSettingsWhat}</span>
      {!occasion && (
      <label className="mt-4 flex items-center gap-3 text-sm font-semibold">
        <input
          type="checkbox"
          checked={film.enabled}
          onChange={(e) => set({ enabled: e.target.checked })}
          className="h-5 w-5"
        />
        {dict.filmEnabled}
      </label>
      )}
      {/* Slice A privacy (L1): adding photos/programme/music is the
          opt-in for the invitation ceremony; this switch is the
          explicit way back to a private draft. It is independent
          of the film toggle above — turning the film off does not
          hide ceremony content, and this does. */}
      <label className="mt-3 flex items-center gap-3 text-sm font-semibold">
        <input
          type="checkbox"
          checked={film.showInCeremony}
          onChange={(e) => set({ showInCeremony: e.target.checked })}
          className="h-5 w-5"
        />
        {occasion ? dict.ceremonyShowInCeremony : dict.filmShowInCeremony}
      </label>
      <span className="mt-1 block text-xs chrome-ink-3">{dict.filmShowInCeremonyWhat}</span>

      {!occasion && (
      <div className="mt-5">
        <span className="text-sm font-semibold">{dict.designCatalogueTitle}</span>
        <span className="mb-3 block text-xs chrome-ink-3">{dict.designCatalogueWhat}</span>
        <WeddingDesignPicker
          value={film.designId}
          onChange={(designId) => set({ designId })}
          suggestedId={suggestion?.designId ?? null}
          sampleName={eventName || dict.designArchIvory}
        />
        {suggestion && (film.designId !== suggestion.designId || film.musicTrackId !== suggestion.musicTrackId) && (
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
        <HallChoicePicker film={film} set={set} theme={theme} hasVenue={hasVenue} venuePhoto={venuePhoto} />
      )}

      <div className="mt-5">
        <span className="text-sm font-semibold">{occasion ? dict.ceremonyPhotos : dict.filmPhotos}</span>
        <span className="block text-xs chrome-ink-3">{dict.filmPhotosWhat}</span>
        <div className="mt-3 flex flex-wrap gap-3">
          {film.photos.map((photo, i) => (
            <div key={i} className="w-36">
              <Image src={photo.dataUrl} alt="" width={288} height={360} unoptimized className="aspect-[4/5] w-full rounded-xl object-cover" />
              <input
                value={photo.captionEn}
                placeholder={dict.filmCaptionEn}
                onChange={(e) => set({ photos: film.photos.map((p, j) => (j === i ? { ...p, captionEn: e.target.value } : p)) })}
                className={inputCls}
                style={inputStyle}
              />
              <input
                value={photo.captionAr}
                placeholder={dict.filmCaptionAr}
                onChange={(e) => set({ photos: film.photos.map((p, j) => (j === i ? { ...p, captionAr: e.target.value } : p)) })}
                className={inputCls}
                style={inputStyle}
              />
              <button
                type="button"
                onClick={() => set({ photos: film.photos.filter((_, j) => j !== i) })}
                className="mt-1 text-xs font-semibold underline chrome-ink-2"
              >
                {dict.filmRemovePhoto}
              </button>
            </div>
          ))}
        </div>
        {film.photos.length < MAX_WEDDING_PHOTOS && (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => onPhoto(e.target.files?.[0])}
            />
            <button
              id="film-add-photo"
              type="button"
              onClick={() => fileRef.current?.click()}
              className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold"
              style={{ borderColor: "var(--chrome-line-strong)" }}
            >
              {dict.filmAddPhoto} ({film.photos.length}/{MAX_WEDDING_PHOTOS})
            </button>
          </>
        )}
      </div>

      <label className="mt-5 block text-sm font-semibold">
        {dict.filmMusicChoice}
        <select
          id="film-music"
          value={film.musicTrackId ?? ""}
          onChange={(e) => set({ musicTrackId: e.target.value || null })}
          className={inputCls}
          style={inputStyle}
        >
          <option value="">{dict.filmMusicNone}</option>
          {WEDDING_TRACKS.map((track) => (
            <option key={track.id} value={track.id}>{dict[track.nameKey]}</option>
          ))}
        </select>
      </label>

      {/* Programme editor (slice L4): the rows guests read in the
          ceremony — until now no host surface could enter them.
          Six moments, time + words per language; empty rows drop
          on save (validation), absent programme = no section. */}
      <div className="mt-5">
        <span className="text-sm font-semibold">{dict.filmProgramme}</span>
        <span className="block text-xs chrome-ink-3">{dict.filmProgrammeWhat}</span>
        <div className="mt-3 space-y-2">
          {film.program.map((row, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2">
              <label className="block text-xs font-semibold">
                {dict.filmProgrammeTime}
                <input
                  value={row.time}
                  placeholder="19:00"
                  dir="ltr"
                  onChange={(e) => set({ program: updateProgrammeRow(film.program, i, { time: e.target.value }) })}
                  className={inputCls}
                  style={{ ...inputStyle, width: "6.5rem" }}
                />
              </label>
              <label className="block min-w-36 flex-1 text-xs font-semibold">
                {dict.filmProgrammeLabelEn}
                <input
                  value={row.labelEn}
                  dir="auto"
                  onChange={(e) => set({ program: updateProgrammeRow(film.program, i, { labelEn: e.target.value }) })}
                  className={inputCls}
                  style={inputStyle}
                />
              </label>
              <label className="block min-w-36 flex-1 text-xs font-semibold">
                {dict.filmProgrammeLabelAr}
                <input
                  value={row.labelAr}
                  dir="auto"
                  onChange={(e) => set({ program: updateProgrammeRow(film.program, i, { labelAr: e.target.value }) })}
                  className={inputCls}
                  style={inputStyle}
                />
              </label>
              <button
                type="button"
                onClick={() => set({ program: removeProgrammeRow(film.program, i) })}
                className="pb-2 text-xs font-semibold underline chrome-ink-2"
              >
                {dict.filmProgrammeRemove}
              </button>
            </div>
          ))}
        </div>
        {film.program.length < 6 && (
          <button
            type="button"
            onClick={() => set({ program: addProgrammeRow(film.program) })}
            className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: "var(--chrome-line-strong)" }}
          >
            {dict.filmProgrammeAdd} ({film.program.length}/6)
          </button>
        )}
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {(occasion ? TEXT_FIELDS.filter(([field]) => field === "mapsUrl") : TEXT_FIELDS).map(([field, labelKey]) => (
          <label key={field} className="block text-sm font-semibold">
            {dict[labelKey]}
            <input
              id={field === "storyEn" ? "film-story-en" : undefined}
              value={film[field]}
              onChange={(e) => set({ [field]: e.target.value } as Partial<WeddingFilm>)}
              className={inputCls}
              style={inputStyle}
              dir="auto"
            />
          </label>
        ))}
      </div>

      {!occasion && (
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-2">
            <input
              value={film.giftLinks[i]?.label ?? ""}
              placeholder={dict.filmGiftLinkLabel}
              onChange={(e) => {
                const links = [...film.giftLinks];
                links[i] = { label: e.target.value, url: links[i]?.url ?? "" };
                set({ giftLinks: links.filter((l) => l.label || l.url) });
              }}
              className={inputCls}
              style={inputStyle}
            />
            <input
              value={film.giftLinks[i]?.url ?? ""}
              placeholder={dict.filmGiftLinkUrl}
              onChange={(e) => {
                const links = [...film.giftLinks];
                links[i] = { label: links[i]?.label ?? "", url: e.target.value };
                set({ giftLinks: links.filter((l) => l.label || l.url) });
              }}
              className={inputCls}
              style={inputStyle}
              dir="ltr"
            />
          </div>
        ))}
      </div>
      )}

      {!occasion && (
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          {dict.filmPhase}
          <select
            value={film.phaseMode}
            onChange={(e) => set({ phaseMode: e.target.value as WeddingFilm["phaseMode"] })}
            className={inputCls}
            style={inputStyle}
          >
            <option value="auto">{dict.filmPhaseAuto}</option>
            <option value="save-the-date">{dict.filmPhaseSave}</option>
            <option value="invitation">{dict.filmPhaseInvitation}</option>
            <option value="thank-you">{dict.filmPhaseThanks}</option>
          </select>
        </label>
        <label className="block text-sm font-semibold">
          {dict.filmSaveUntil}
          <input
            type="datetime-local"
            value={film.saveTheDateUntil?.slice(0, 16) ?? ""}
            onChange={(e) =>
              set({ saveTheDateUntil: e.target.value ? new Date(e.target.value).toISOString() : null })
            }
            className={inputCls}
            style={inputStyle}
          />
        </label>
      </div>
      )}

      {/* Edit-in-place: the exact guest film from live form state —
          typing above changes it here, envelope included. Only when
          enabled, so a disabled film never previews as live. */}
      {!occasion && film.enabled && eventName && eventDate && (
        <div className="mt-6 border-t pt-2" style={{ borderColor: "var(--chrome-line)" }}>
          <p className="mt-2 text-center text-xs chrome-ink-3">{dict.designPreviewTapHint}</p>
          <GuestWeddingFilmSection
            eventId={eventId}
            eventName={eventName}
            eventDate={eventDate}
            venueLine={venueLine}
            theme={theme}
            hasVenue={hasVenue}
            venuePhoto={venuePhoto}
            filmOverride={film}
            onPreviewTap={previewTap}
            phaseOverride={resolveWeddingPhase(film, eventDate, new Date())}
          />
        </div>
      )}
      {notice && <p className="mt-4 text-sm font-semibold">{notice}</p>}
      <button
        type="button"
        onClick={save}
        disabled={busy}
        className="btn-gold mt-4 rounded-full px-6 py-3 text-sm font-bold disabled:opacity-50"
      >
        {occasion ? dict.ceremonySave : dict.filmSave}
      </button>
    </section>
  );
}

function EditorShellSection({
  eventId,
  theme,
  hasVenue = false,
  venuePhoto = null,
  eventName = "",
  eventDate = "",
  venueLine = "",
  eventType = null,
  onNameSaved,
}: {
  eventId: string;
  theme: VenueTheme;
  hasVenue?: boolean;
  venuePhoto?: string | null;
  eventName?: string;
  eventDate?: string;
  venueLine?: string;
  eventType?: string | null;
  onNameSaved?: (name: string) => void;
}) {
  const { dict } = useLang();
  const [film, setFilm] = useState<WeddingFilm>(emptyWeddingFilm());
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(film);

  useEffect(() => {
    hostFetch(`/api/events/${eventId}/wedding-film`, eventId, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.film) {
          const merged = { ...emptyWeddingFilm(), ...d.film };
          latest.current = merged;
          setFilm(merged);
        }
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, [eventId]);

  // Autosave, debounced: the preview is already live from state;
  // the PUT follows once typing settles. Never sends anything to
  // guests — it saves the invitation they open on the same link.
  const update = (next: WeddingFilm) => {
    latest.current = next;
    setFilm(next);
    if (!loaded) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setSaveState("saving");
      try {
        const res = await hostFetch(`/api/events/${eventId}/wedding-film`, eventId, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(latest.current),
        });
        setSaveState(res.ok ? "saved" : "failed");
      } catch {
        setSaveState("failed");
      }
    }, 900);
  };

  // Tap-to-edit must work when the section is closed/hidden too:
  // open it first (editor listens), then scroll to the field that
  // now exists and focus it. Before, story/music/photo taps were
  // silent no-ops unless that section was already open.
  const previewTap = (part: "names" | "photo" | "story" | "music") => {
    window.dispatchEvent(new CustomEvent(EDITOR_OPEN_EVENT, { detail: part }));
    const fieldId = { names: "settings-name", photo: "film-add-photo", story: "film-story-en", music: "film-music" }[part];
    window.setTimeout(() => {
      const el = document.getElementById(fieldId)
        ?? document.getElementById(`editor-section-${previewPartSection(part)}`);
      el?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
      if (el && el.id === fieldId) el.focus({ preventScroll: true });
    }, 90);
  };

  return (
    <section
      id="settings-wedding-film"
      className="mt-6 rounded-2xl border p-5"
      style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line)", color: "var(--chrome-ink)" }}
    >
      <span className="eyebrow chrome-ink-2">{dict.filmSettingsTitle}</span>
      <span className="mt-1 block text-xs chrome-ink-3">{dict.filmSettingsWhat}</span>
      <label className="mt-4 flex items-center gap-3 text-sm font-semibold">
        <input type="checkbox" checked={film.enabled} className="h-5 w-5"
          onChange={(e) => update({ ...film, enabled: e.target.checked })} />
        {dict.filmEnabled}
      </label>
      <label className="mt-3 flex items-center gap-3 text-sm font-semibold">
        <input type="checkbox" checked={film.showInCeremony} className="h-5 w-5"
          onChange={(e) => update({ ...film, showInCeremony: e.target.checked })} />
        {dict.filmShowInCeremony}
      </label>
      <span className="mt-1 block text-xs chrome-ink-3">{dict.filmShowInCeremonyWhat}</span>

      <InvitationEditor
        eventId={eventId}
        film={film}
        setFilm={update}
        theme={theme}
        hasVenue={hasVenue}
        venuePhoto={venuePhoto}
        eventName={eventName}
        eventType={eventType}
        onNameSaved={onNameSaved}
        onPhotoFailed={() => setSaveState("failed")}
      />

      <p className="mt-4 text-sm font-semibold" role="status" aria-live="polite">
        {saveState === "saving" && dict.editorSaving}
        {saveState === "saved" && dict.editorAutosaved}
        {saveState === "failed" && dict.filmSaveFailed}
      </p>

      {film.enabled && eventName && eventDate && (
        <div className="mt-6 border-t pt-2" style={{ borderColor: "var(--chrome-line)" }}>
          <p className="mt-2 text-center text-xs font-semibold">{dict.editorPreview}</p>
          <p className="mt-1 text-center text-xs chrome-ink-3">{dict.designPreviewTapHint}</p>
          <GuestWeddingFilmSection
            eventId={eventId}
            eventName={eventName}
            eventDate={eventDate}
            venueLine={venueLine}
            theme={theme}
            hasVenue={hasVenue}
            venuePhoto={venuePhoto}
            filmOverride={film}
            onPreviewTap={previewTap}
            phaseOverride={resolveWeddingPhase(film, eventDate, new Date())}
          />
        </div>
      )}
    </section>
  );
}

/**
 * Merge (lifecycle round): wedding hosts get the section editor
 * (add/remove/reorder, autosave); occasion/legacy hosts keep the
 * occasion-worded ceremony fields; hidden stays hidden.
 */
export default function WeddingFilmSettingsSection(props: {
  eventId: string; theme: VenueTheme; hasVenue?: boolean;
  venuePhoto?: string | null; eventName?: string; eventDate?: string;
  venueLine?: string; eventType?: string | null;
  onNameSaved?: (name: string) => void;
}) {
  if (props.eventType === "wedding") return <EditorShellSection {...props} />;
  return <HostCeremonySection {...props} />;
}
