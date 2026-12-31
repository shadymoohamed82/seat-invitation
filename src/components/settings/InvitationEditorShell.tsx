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
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import { LoadFailedNotice } from "@/components/ui";
import {
  emptyWeddingFilm,
  resolveWeddingPhase,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";
import type { Event, Venue, VenueTheme } from "@/lib/types";
import InvitationEditor from "./InvitationEditor";
import DesignDirectionsPanel from "./DesignDirectionsPanel";
import { designOccasionFor } from "@/lib/shared/design-studio";
import type { GuestDesign } from "@/lib/shared/guest-design";
import EditorGuestEntry, { EditorPreviewTruth } from "./EditorGuestEntry";
import GuestWeddingFilmSection from "@/components/wedding-film/WeddingFilmSection";
import OccasionCeremony from "@/components/invite/OccasionCeremony";
import WeddingCeremony from "@/components/invite/WeddingCeremony";
import { EDITOR_OPEN_EVENT, previewPartSection, type PreviewPart } from "@/lib/shared/invitation-editor";
import {
  OCCASION_SETTINGS_KEYS,
  filmForOccasionSave,
} from "./ceremony-settings-logic";
import {
  emptySnapshotHistory,
  recordSnapshotEdit,
  redoSnapshot,
  undoSnapshot,
  type EditorSnapshot,
  type SnapshotHistory,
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
  /** S-B one editor: invitation look + organizer identity live
   *  inside the editor surface, not on the operational settings
   *  face. Anchors (settings-theme/settings-identity) preserved. */
  designExtras?: ReactNode;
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
  designExtras = null,
}: EditorShellProps) {
  const { dict, lang } = useLang();
  const occasion = eventType != null &&
    (OCCASION_SETTINGS_KEYS as readonly string[]).includes(eventType);
  const [film, setFilm] = useState<WeddingFilm>(emptyWeddingFilm());
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadBusy, setLoadBusy] = useState(false);
  // Step 4 preview truth: design identity guests open, reported
  // by the directions panel; undefined = panel has not loaded.
  const [guestDesign, setGuestDesign] = useState<GuestDesign | null | undefined>(undefined);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(film);
  // Slice B undo: session history (editor-history.ts). Refs hold
  // the truth for handlers; state mirrors it for button states.
  const historyRef = useRef<SnapshotHistory>(emptySnapshotHistory());
  const [history, setHistory] = useState<SnapshotHistory>(historyRef.current);
  // Name parity: the shell owns the displayed name so undo/redo
  // can restore it; the parent prop is the starting truth and a
  // save elsewhere (details section) re-syncs it.
  const [displayName, setDisplayName] = useState(eventName);
  const nameRef = useRef(eventName);
  useEffect(() => {
    if (eventName && eventName !== nameRef.current) {
      nameRef.current = eventName;
      setDisplayName(eventName);
    }
  }, [eventName]);
  // Autosave writes are serialized on this chain: an undo issued
  // while an earlier PUT is still in flight can never be
  // overwritten by that slower write landing after it.
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const applyHistory = (next: SnapshotHistory) => {
    historyRef.current = next;
    setHistory(next);
  };

  // A failed load must never mark the empty film loaded: the
  // first autosave would PUT it over the stored invitation.
  // Editing stays held behind the load-failed retry until the
  // real film lands (film:null on a 200 is honestly empty).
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
      if (stored) {
        const merged = { ...emptyWeddingFilm(), ...(stored as Partial<WeddingFilm>) };
        latest.current = merged;
        setFilm(merged);
      }
      setLoadFailed(false);
      setLoaded(true);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoadBusy(false);
    }
  }, [eventId]);
  useEffect(() => { void load(); }, [load]);

  // Autosave, debounced: the preview is already live from state;
  // the PUT follows once typing settles. Never sends anything to
  // guests — it saves the invitation they open on the same link.
  // Undo/redo flow through this exact path (record=false), so an
  // undone state is saved like any edit — autosave-safe by
  // construction, and serialized so writes land in issue order.
  // Occasion saves still force the wedding-film switch off.
  const scheduleSave = () => {
    if (!loaded) return;
    // Honest preview truth: from the first keystroke the link
    // relatives hold is one version behind, so "saving" starts
    // now — not only when the debounced PUT finally fires.
    setSaveState("saving");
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
          const data = await res.json().catch(() => null) as
            { film?: unknown } | null;
          const isRecord = (v: unknown): v is Record<string, unknown> =>
            !!v && typeof v === "object" && !Array.isArray(v);
          // A newer edit queued behind this write owns the status.
          if (latest.current === snapshot) {
            setSaveState(res.ok && isRecord(data?.film) ? "saved" : "failed");
          }
        } catch {
          if (latest.current === snapshot) setSaveState("failed");
        }
      });
    }, 900);
  };
  const snapshot = (): EditorSnapshot => ({ film: latest.current, name: nameRef.current });
  const update = (next: WeddingFilm) => {
    if (loadFailed) return; // never edit/autosave over an unloaded film
    if (loaded) {
      applyHistory(recordSnapshotEdit(historyRef.current, snapshot(),
        { film: next, name: nameRef.current }, Date.now()));
    }
    latest.current = next;
    setFilm(next);
    scheduleSave();
  };
  // Name commit: PATCH first, record only on success — history
  // never promises an undo for a name that never saved. Writes
  // ride the same serialized chain as film autosave, so an undo
  // PATCH can never be overtaken by an earlier name write.
  const patchName = (name: string): Promise<boolean> => {
    const run = saveChain.current.then(async () => {
      try {
        const res = await hostFetch(`/api/events/${eventId}`, eventId, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        });
        const data = await res.json().catch(() => null) as
          { event?: unknown } | null;
        return res.ok && !!data?.event && typeof data.event === "object";
      } catch { return false; }
    });
    saveChain.current = run.then(() => undefined);
    return run;
  };
  const commitName = async (name: string): Promise<boolean> => {
    const prev = snapshot();
    if (name === prev.name) return true;
    if (!(await patchName(name))) { setSaveState("failed"); return false; }
    applyHistory(recordSnapshotEdit(historyRef.current, prev,
      { film: prev.film, name }, Date.now()));
    nameRef.current = name;
    setDisplayName(name);
    onNameSaved?.(name);
    return true;
  };
  const applySnapshot = (step: { history: SnapshotHistory; snapshot: EditorSnapshot }) => {
    const before = snapshot();
    const beforeHistory = historyRef.current;
    applyHistory(step.history);
    latest.current = step.snapshot.film;
    setFilm(step.snapshot.film);
    scheduleSave();
    if (step.snapshot.name !== before.name) {
      const target = step.snapshot.name;
      nameRef.current = target;
      setDisplayName(target);
      void patchName(target).then((ok) => {
        if (ok) { onNameSaved?.(target); return; }
        // The name could not be restored: put history and the
        // displayed name back rather than claim an undo that
        // guests do not see. The film part stays as applied.
        applyHistory(beforeHistory);
        nameRef.current = before.name;
        setDisplayName(before.name);
        setSaveState("failed");
      });
    }
  };
  const applyUndo = () => {
    const step = undoSnapshot(historyRef.current, snapshot());
    if (step) applySnapshot(step);
  };
  const applyRedo = () => {
    const step = redoSnapshot(historyRef.current, snapshot());
    if (step) applySnapshot(step);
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
    fields: { story: true, programme: true, thankYou: !occasion },
  });

  // Tap-to-edit must work when the section is closed/hidden too:
  // open it first (editor listens), then scroll to the field that
  // now exists and focus it. Before, story/music/photo taps were
  // silent no-ops unless that section was already open.
  const previewTap = (part: PreviewPart) => {
    window.dispatchEvent(new CustomEvent(EDITOR_OPEN_EVENT, { detail: part }));
    const fieldId = { names: "editor-name", families: lang === "ar" ? "film-families-ar" : "film-families-en", inviteText: "settings-invite-text", photo: "film-add-photo", story: "film-story-en", music: "film-music", programme: "film-programme-add", location: "film-map-place", countdown: "", details: "", gifts: "" }[part];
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
      className="mt-6 scroll-mt-24 rounded-2xl border p-5"
      style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line)", color: "var(--chrome-ink)" }}
      onKeyDown={onEditorKeyDown}
    >
      <span className="eyebrow chrome-ink-2">{occasion ? dict.ceremonySettingsTitle : dict.filmSettingsTitle}</span>
      <span className="mt-1 block text-xs chrome-ink-3">{occasion ? dict.ceremonySettingsWhat : dict.filmSettingsWhat}</span>
      {loadFailed ? (
        <>
          <LoadFailedNotice onRetry={() => void load()} retryBusy={loadBusy} />
          {designExtras}
        </>
      ) : (<>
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
        eventName={displayName}
        eventType={eventType}
        variant={occasion ? "occasion" : "wedding"}
        onNameSaved={onNameSaved}
        onNameCommit={commitName}
        onPhotoFailed={() => setSaveState("failed")}
        undo={{
          canUndo: history.past.length > 0,
          canRedo: history.future.length > 0,
          onUndo: applyUndo,
          onRedo: applyRedo,
        }}
      />

      {/* S3 step 3: design versions + three directions, in the
          editor the host already uses. Launch-4 occasions only;
          legacy labels keep their editor untouched. A catalogue
          direction syncs through the film guests already read. */}
      {loaded && designOccasionFor(eventType) && (
        <DesignDirectionsPanel
          eventId={eventId}
          occasion={designOccasionFor(eventType)!}
          film={film}
          eventName={displayName}
          eventDate={eventDate}
          venueLine={venueLine}
          onCatalogueDesign={(designId) =>
            update({ ...latest.current, designId })}
          onGuestDesign={setGuestDesign}
        />
      )}

      <p className="mt-4 text-sm font-semibold" role="status" aria-live="polite">
        {saveState === "saving" && dict.editorSaving}
        {saveState === "saved" && dict.editorAutosaved}
        {saveState === "failed" && dict.filmSaveFailed}
      </p>

      {designExtras}

      <div id="editor-preview" className="scroll-mt-24">
      {occasion && previewEvent && eventDate && (
        <div className="mt-6 border-t pt-2" style={{ borderColor: "var(--chrome-line)" }}>
          <p className="mt-2 text-center text-xs font-semibold">{dict.editorPreview}</p>
          <EditorPreviewTruth saveState={saveState} variant="occasion" />
          <p className="mt-1 text-center text-xs chrome-ink-3">{dict.editorPreviewTapHintOccasion}</p>
          {!film.showInCeremony && (
            <p className="mt-1 text-center text-xs chrome-ink-3" role="status">{dict.editorPreviewPrivate}</p>
          )}
          <div className="editor-preview-well mt-4">
            <OccasionCeremony
              event={{ ...previewEvent, name: displayName || previewEvent.name, date: eventDate }}
              venue={previewVenue}
              rich={(() => {
                const feed = ceremonyFeedFromFilm(film, eventType, guestDesign);
                return feed
                  ? occasionRichFromFeed(localizeCeremonyFeed(feed, lang))
                  : undefined;
              })()}
              alwaysSealed
              onPreviewTap={previewTap}
            />
          </div>
        </div>
      )}
      {!occasion && film.enabled && displayName && eventDate && (
        <div className="mt-6 border-t pt-2" style={{ borderColor: "var(--chrome-line)" }}>
          <p className="mt-2 text-center text-xs font-semibold">{dict.editorPreview}</p>
          <EditorPreviewTruth saveState={saveState} variant="wedding" />
          <p className="mt-1 text-center text-xs chrome-ink-3">{dict.designPreviewTapHint}</p>
          <div className="editor-preview-well mt-4">
          <GuestWeddingFilmSection
            eventId={eventId}
            eventName={displayName}
            eventDate={eventDate}
            venueLine={venueLine}
            theme={theme}
            hasVenue={hasVenue}
            venuePhoto={venuePhoto}
            filmOverride={film}
            designOverride={guestDesign ?? null}
            onPreviewTap={previewTap}
            phaseOverride={resolveWeddingPhase(film, eventDate, new Date())}
          />
          </div>
        </div>
      )}

      {!occasion && !film.enabled && previewEvent && eventDate && (
        <div className="mt-6 border-t pt-2" style={{ borderColor: "var(--chrome-line)" }}>
          <p className="mt-2 text-center text-xs font-semibold">{dict.editorPreview}</p>
          <EditorPreviewTruth saveState={saveState} variant="wedding" />
          <p className="mt-1 text-center text-xs chrome-ink-3">{dict.designPreviewTapHint}</p>
          <div className="editor-preview-well mt-4">
            {/* T1 parity: film off still previews the exact
                published ceremony, sealed-first — and taps like
                Studio/film-on (Design44): the seal only opens,
                opened parts jump to their editor field. */}
            <WeddingCeremony
              event={{ ...previewEvent, name: displayName || previewEvent.name, date: eventDate }}
              venue={previewVenue}
              theme={theme}
              rich={(() => {
                const feed = ceremonyFeedFromFilm(film, eventType, guestDesign);
                return feed ? localizeCeremonyFeed(feed, lang) : undefined;
              })()}
              alwaysSealed
              onPreviewTap={previewTap}
            />
          </div>
        </div>
      )}

      </div>
      {/* One plain send step after the preview — present even
          when the film preview is off, so editing never ends in
          a dead end. Manual only; see EditorGuestEntry. */}
      {loaded && (
        <div id="editor-share" className="scroll-mt-24">
        <EditorGuestEntry
          eventId={eventId}
          eventName={displayName}
          eventDate={eventDate}
          linkMode={previewEvent?.linkMode ?? null}
          generalOpen={previewEvent?.generalOpen ?? null}
          saveState={saveState}
          variant={occasion ? "occasion" : "wedding"}
          filmOff={!occasion && !film.enabled}
        />
        </div>
      )}
      </>)}
    </section>
  );
}

/**
 * Wedding + the six occasion hosts get the section editor
 * (numbered sections, remove/add, reorder, autosave, live
 * preview — slice A parity); legacy rich content stays editable
 * in its own form, never stranded; hidden stays hidden.
 */
