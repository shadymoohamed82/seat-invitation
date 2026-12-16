"use client";

/**
 * Invitation editor shell (slice A): wedding + the six occasion
 * hosts edit section by section with debounced autosave and a
 * live guest preview from the same state. Slice B undo (session
 * history, buttons + keyboard, serialized autosave) and slice C
 * AI-draft landing live here too — one shell for both variants,
 * fields promised only where they really exist. Autosave never sends
 * anything to guests — it saves the invitation on the same link.
 * Occasion saves force the wedding-film switch off; the occasion
 * ceremony is their guest surface. Waheed: emotion first (cover
 * leads), one open section, calm chrome, one gold accent.
 */
import { useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import {
  emptyWeddingFilm,
  resolveWeddingPhase,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";
import type { Event, Venue, VenueTheme } from "@/lib/types";
import InvitationEditor from "./InvitationEditor";
import GuestWeddingFilmSection from "@/components/wedding-film/WeddingFilmSection";
import OccasionCeremony from "@/components/invite/OccasionCeremony";
import { EDITOR_OPEN_EVENT, previewPartSection } from "@/lib/shared/invitation-editor";
import {
  OCCASION_SETTINGS_KEYS,
  filmForOccasionSave,
} from "./ceremony-settings-logic";
import {
  emptyEditorHistory,
  recordEdit,
  redoEdit,
  undoEdit,
  type EditorHistory,
} from "@/lib/shared/editor-history";
import { useAiEditorLanding } from "./ai-editor-landing";
import {
  ceremonyFeedFromFilm,
  localizeCeremonyFeed,
  occasionRichFromFeed,
} from "@/lib/shared/ceremony-feed";

export interface EditorShellProps {
  eventId: string;
  theme: VenueTheme;
  hasVenue?: boolean;
  venuePhoto?: string | null;
  eventName?: string;
  eventDate?: string;
  venueLine?: string;
  eventType?: string | null;
  onNameSaved?: (name: string) => void;
  previewEvent?: Event | null;
  previewVenue?: Venue | null;
}

export default function InvitationEditorShell({
  eventId,
  theme,
  hasVenue = false,
  venuePhoto = null,
  eventName = "",
  eventDate = "",
  venueLine = "",
  eventType = null,
  onNameSaved,
  previewEvent = null,
  previewVenue = null,
}: EditorShellProps) {
  const { dict, lang } = useLang();
  const occasion = eventType != null &&
    (OCCASION_SETTINGS_KEYS as readonly string[]).includes(eventType);
  const [film, setFilm] = useState<WeddingFilm>(emptyWeddingFilm());
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(film);
  // Slice B undo: session history (editor-history.ts). Refs hold
  // the truth for handlers; state mirrors it for button states.
  const historyRef = useRef<EditorHistory>(emptyEditorHistory());
  const [history, setHistory] = useState<EditorHistory>(historyRef.current);
  // Autosave writes are serialized on this chain: an undo issued
  // while an earlier PUT is still in flight can never be
  // overwritten by that slower write landing after it.
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const applyHistory = (next: EditorHistory) => {
    historyRef.current = next;
    setHistory(next);
  };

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
  // Undo/redo flow through this exact path (record=false), so an
  // undone state is saved like any edit — autosave-safe by
  // construction, and serialized so writes land in issue order.
  // Occasion saves still force the wedding-film switch off.
  const scheduleSave = () => {
    if (!loaded) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const snapshot = latest.current;
      saveChain.current = saveChain.current.then(async () => {
        setSaveState("saving");
        try {
          const res = await hostFetch(`/api/events/${eventId}/wedding-film`, eventId, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(occasion ? filmForOccasionSave(snapshot) : snapshot),
          });
          // A newer edit queued behind this write owns the status.
          if (latest.current === snapshot) setSaveState(res.ok ? "saved" : "failed");
        } catch {
          if (latest.current === snapshot) setSaveState("failed");
        }
      });
    }, 900);
  };
  const update = (next: WeddingFilm) => {
    if (loaded) {
      applyHistory(recordEdit(historyRef.current, latest.current, next, Date.now()));
    }
    latest.current = next;
    setFilm(next);
    scheduleSave();
  };
  const applyUndo = () => {
    const step = undoEdit(historyRef.current, latest.current);
    if (!step) return;
    applyHistory(step.history);
    latest.current = step.film;
    setFilm(step.film);
    scheduleSave();
  };
  const applyRedo = () => {
    const step = redoEdit(historyRef.current, latest.current);
    if (!step) return;
    applyHistory(step.history);
    latest.current = step.film;
    setFilm(step.film);
    scheduleSave();
  };
  // Keyboard undo inside the editor only — never hijacks the
  // rest of Settings. Controlled fields have no native undo to
  // lose; this is the editor's own history (buttons mirror it).
  const onEditorKeyDown = (e: React.KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === "z" && !e.shiftKey) { e.preventDefault(); applyUndo(); }
    else if ((key === "z" && e.shiftKey) || key === "y") { e.preventDefault(); applyRedo(); }
  };

  // Slice C landing: an approved story/programme/thank-you draft
  // writes into its editor field; autosave carries it from there.
  // An occasion has no story/thank-you field, so it refuses those
  // and the settings fallback owns thank-you as before.
  useAiEditorLanding({
    lang,
    film,
    apply: (patch) => update({ ...latest.current, ...patch }),
    fields: { story: !occasion, programme: true, thankYou: !occasion },
  });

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
      onKeyDown={onEditorKeyDown}
    >
      <span className="eyebrow chrome-ink-2">{occasion ? dict.ceremonySettingsTitle : dict.filmSettingsTitle}</span>
      <span className="mt-1 block text-xs chrome-ink-3">{occasion ? dict.ceremonySettingsWhat : dict.filmSettingsWhat}</span>
      {!occasion && (
      <label className="mt-4 flex items-center gap-3 text-sm font-semibold">
        <input type="checkbox" checked={film.enabled} className="h-5 w-5"
          onChange={(e) => update({ ...film, enabled: e.target.checked })} />
        {dict.filmEnabled}
      </label>
      )}
      <label className="mt-3 flex items-center gap-3 text-sm font-semibold">
        <input type="checkbox" checked={film.showInCeremony} className="h-5 w-5"
          onChange={(e) => update({ ...film, showInCeremony: e.target.checked })} />
        {occasion ? dict.ceremonyShowInCeremony : dict.filmShowInCeremony}
      </label>
      <span className="mt-1 block text-xs chrome-ink-3">{occasion ? dict.ceremonyShowInCeremonyWhat : dict.filmShowInCeremonyWhat}</span>

      <InvitationEditor
        eventId={eventId}
        film={film}
        setFilm={update}
        theme={theme}
        hasVenue={hasVenue}
        venuePhoto={venuePhoto}
        eventName={eventName}
        eventType={eventType}
        variant={occasion ? "occasion" : "wedding"}
        onNameSaved={onNameSaved}
        onPhotoFailed={() => setSaveState("failed")}
        undo={{
          canUndo: history.past.length > 0,
          canRedo: history.future.length > 0,
          onUndo: applyUndo,
          onRedo: applyRedo,
        }}
      />

      <p className="mt-4 text-sm font-semibold" role="status" aria-live="polite">
        {saveState === "saving" && dict.editorSaving}
        {saveState === "saved" && dict.editorAutosaved}
        {saveState === "failed" && dict.filmSaveFailed}
      </p>

      {occasion && previewEvent && eventDate && (
        <div className="mt-6 border-t pt-2" style={{ borderColor: "var(--chrome-line)" }}>
          <p className="mt-2 text-center text-xs font-semibold">{dict.editorPreview}</p>
          {!film.showInCeremony && (
            <p className="mt-1 text-center text-xs chrome-ink-3" role="status">{dict.editorPreviewPrivate}</p>
          )}
          <div className="mt-4">
            <OccasionCeremony
              event={{ ...previewEvent, name: eventName || previewEvent.name, date: eventDate }}
              venue={previewVenue}
              rich={(() => {
                const feed = ceremonyFeedFromFilm(film, eventType);
                return feed
                  ? occasionRichFromFeed(localizeCeremonyFeed(feed, lang))
                  : undefined;
              })()}
              startOpen
            />
          </div>
        </div>
      )}
      {!occasion && film.enabled && eventName && eventDate && (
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
 * Wedding + the six occasion hosts get the section editor
 * (numbered sections, remove/add, reorder, autosave, live
 * preview — slice A parity); legacy rich content stays editable
 * in its own form, never stranded; hidden stays hidden.
 */
