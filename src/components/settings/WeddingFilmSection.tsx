"use client";

/**
 * Host settings for the wedding film (Wave 4, W4-04). Everything
 * optional, nothing forced: enable toggle, up to 7 couple photos
 * (resized on device to ~180 KB, EXIF stripped by re-encode),
 * bundled royalty-free music only (no upload — that waits for
 * object storage + rights), "the night" rows, display-only gifts,
 * and the same-link phase. Saves through the host-gated PUT.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { scrollBehavior } from "@/components/shared/room-state";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import { LoadFailedNotice } from "@/components/ui";
import { PHOTO_ACCEPT, fileToDataUrl, resizePhotoToBudget, validatePhotoFile } from "@/lib/photo";
import {
  MAX_WEDDING_PHOTOS,
  MAX_WEDDING_PHOTO_BYTES,
  WEDDING_TRACKS,
  emptyWeddingFilm,
  galleryPhotoCap,
  resolveWeddingPhase,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";
import type { Event, Venue, VenueTheme } from "@/lib/types";
import HallChoicePicker from "./HallChoicePicker";
import { scrollToAnchorWhenReady } from "./anchorScroll";
import PhotoFocalPicker from "./PhotoFocalPicker";
import AiEditorStrip from "@/components/ai-journey/AiEditorStrip";
import { useAiEditorLanding } from "./ai-editor-landing";
import GuestWeddingFilmSection from "@/components/wedding-film/WeddingFilmSection";
import InvitationEditorShell from "./InvitationEditorShell";
import WeddingDesignPicker from "@/components/design/WeddingDesignPicker";
import { occasionDefaults } from "@/lib/shared/occasion-defaults";
import {
  OCCASION_SETTINGS_KEYS,
  addProgrammeRow,
  ceremonySettingsMode,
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
  designExtras = null,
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
  /** S-B: look + identity, rendered with the editor in every
   *  mode (legacy/hidden hosts keep them, never stranded). */
  designExtras?: ReactNode;
}) {
  const { dict, lang } = useLang();
  const [film, setFilm] = useState<WeddingFilm>(emptyWeddingFilm());
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadBusy, setLoadBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // A failed load is not "no film": legacy rich content would
  // vanish into hidden mode. Say so and offer retry in place;
  // film:null on a 200 is the honest empty state.
  const load = useCallback(async () => {
    setLoadBusy(true);
    try {
      const r = await hostFetch(`/api/events/${eventId}/wedding-film`, eventId, { cache: "no-store" });
      if (!r.ok) throw new Error("film load failed");
      const d: unknown = await r.json();
      if (!d || typeof d !== "object") throw new Error("film load shape");
      const stored = (d as { film?: unknown }).film;
      if (stored !== null && stored !== undefined &&
          (typeof stored !== "object" || Array.isArray(stored))) {
        throw new Error("film load shape");
      }
      if (stored) setFilm({ ...emptyWeddingFilm(), ...(stored as Partial<WeddingFilm>) });
      setLoadFailed(false);
      setLoaded(true);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoadBusy(false);
    }
  }, [eventId]);
  useEffect(() => { void load(); }, [load]);

  const set = (patch: Partial<WeddingFilm>) => setFilm((f) => ({ ...f, ...patch }));
  const suggestion = occasionDefaults(eventType);
  // Edit-in-place: tapping the preview jumps to that field.
  const previewTap = (part: "names" | "families" | "photo" | "story" | "music") => {
    const id = { names: "settings-name", families: "film-families-en", photo: "film-add-photo", story: "film-story-en", music: "film-music" }[part];
    // Transform4: names live in Home — the hash opens that room,
    // and focus is restored to the name field once the lazy Home
    // form renders it (bounded retry, like every other part).
    if (part === "names") {
      window.location.hash = id;
      scrollToAnchorWhenReady(id, { focus: true, expectedHash: `#${id}` });
      return;
    }
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
    const focusable = el?.querySelector<HTMLElement>("input, select, button") ?? el;
    window.setTimeout(() => focusable?.focus(), 350);
  };

  async function onPhoto(file: File | undefined) {
    if (!file || film.photos.length >= galleryPhotoCap(film)) return;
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
        body: JSON.stringify(film),
      });
      const data = await res.json().catch(() => null) as
        { film?: unknown } | null;
      const isRecord = (v: unknown): v is Record<string, unknown> =>
        !!v && typeof v === "object" && !Array.isArray(v);
      setNotice(res.ok && isRecord(data?.film)
        ? dict.filmSaved : dict.filmSaveFailed);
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
  // Slice C landing: legacy rich content keeps story/programme/
  // thank-you fields here, so approved drafts land here; wedding +
  // occasion landing lives in InvitationEditorShell (slice A
  // extraction). Hidden has no film fields — the settings strip
  // below still offers invitation/thank-you, landing in the
  // invite field. Hook stays unconditional, before any return.
  useAiEditorLanding({
    lang,
    film,
    apply: set,
    fields: {
      story: mode === "legacy",
      programme: mode === "legacy",
      thankYou: mode === "legacy",
    },
  });
  if (loadFailed) {
    return (
      <>
        {designExtras}
        <LoadFailedNotice onRetry={() => void load()} retryBusy={loadBusy} />
      </>
    );
  }
  if (mode === "hidden") {
    return (
      <>
        {designExtras}
        <AiEditorStrip eventId={eventId} variant="settings" />
      </>
    );
  }
  if (mode === "occasion" || mode === "wedding") return null;
  const occasion = false;
  const inputCls = "mt-1 w-full rounded-xl border px-3 py-2 text-sm";
  const inputStyle = { background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" };

  return (
    <section
      id="settings-wedding-film"
      className="mt-6 rounded-2xl border p-5"
      style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line)", color: "var(--chrome-ink)" }}
    >
      {designExtras}
      <span className="eyebrow chrome-ink-2">{dict.filmSettingsTitle}</span>
      <span className="mt-1 block text-xs chrome-ink-3">{dict.filmSettingsWhat}</span>
      {/* Slice C: assistant in this legacy editor's context. */}
      <AiEditorStrip
        eventId={eventId}
        variant="editor"
        storyFilled={Boolean(film.storyEn.trim() || film.storyAr.trim())}
        programmeFilled={film.program.length > 0}
      />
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
        {dict.filmShowInCeremony}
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
        <span className="text-sm font-semibold">{dict.filmPhotos}</span>
        <span className="block text-xs chrome-ink-3">{dict.filmPhotosWhat}</span>
        <div className="mt-3 flex flex-wrap gap-3">
          {film.photos.map((photo, i) => (
            <div key={i} className="w-36">
              <PhotoFocalPicker
                photo={photo}
                badge={i === 0 && !film.coverPhoto ? dict.photoCoverBadge : undefined}
                onChange={(focal) => set({ photos: film.photos.map((p, j) => (j === i ? { ...p, ...focal } : p)) })}
              />
              <input
                value={photo.captionEn}
                placeholder={dict.filmCaptionEn} aria-label={dict.filmCaptionEn}
                onChange={(e) => set({ photos: film.photos.map((p, j) => (j === i ? { ...p, captionEn: e.target.value } : p)) })}
                className={inputCls}
                style={inputStyle}
              />
              <input
                value={photo.captionAr}
                placeholder={dict.filmCaptionAr} aria-label={dict.filmCaptionAr}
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
        {film.photos.length < galleryPhotoCap(film) && (
          <>
            <input
              ref={fileRef}
              type="file"
              accept={PHOTO_ACCEPT}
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
              {dict.filmAddPhoto} ({film.photos.length + (film.coverPhoto ? 1 : 0)}/{MAX_WEDDING_PHOTOS})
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
        {TEXT_FIELDS.map(([field, labelKey]) => (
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
              placeholder={dict.filmGiftLinkLabel} aria-label={dict.filmGiftLinkLabel}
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
              placeholder={dict.filmGiftLinkUrl} aria-label={dict.filmGiftLinkUrl}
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
        {dict.filmSave}
      </button>
    </section>
  );
}


export default function WeddingFilmSettingsSection(props: {
  eventId: string; theme: VenueTheme; hasVenue?: boolean;
  venuePhoto?: string | null; eventName?: string; eventDate?: string;
  venueLine?: string; eventType?: string | null;
  onNameSaved?: (name: string) => void;
  previewEvent?: Event | null; previewVenue?: Venue | null;
  designExtras?: ReactNode;
}) {
  const editorHost = props.eventType === "wedding" ||
    (props.eventType != null &&
      (OCCASION_SETTINGS_KEYS as readonly string[]).includes(props.eventType));
  if (editorHost) return <InvitationEditorShell {...props} />;
  return <HostCeremonySection {...props} />;
}
