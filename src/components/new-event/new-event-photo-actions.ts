/**
 * New-event photo actions (row 5, slice 5G): vision read of a hall
 * photo, custom-hall photo, venue photo upload/remove. Extracted
 * verbatim from useNewEventForm as a per-render factory; the hook
 * owns all state and hook order.
 */
import type { Dispatch, SetStateAction } from "react";
import { fileToDataUrl, resizePhotoFile, validatePhotoFile } from "@/lib/photo";
import { translateKnownMessage, type Dict } from "@/lib/i18n-client";
import type { HallSpec, ParsedVenueDescription } from "@/lib/shared/venue-parsing";
import { VISION_TIMEOUT_MS } from "@/lib/shared/vision-provider";
import { csrfHeaders } from "@/lib/host-client";
import type { TableSpec, Venue } from "@/lib/types";
import type { NewEventError } from "@/lib/shared/new-event-presets";
import type { GeneratedLayout } from "@/lib/shared/layout-generation";
import type { VisionState } from "@/lib/shared/new-event-derived";

export interface NewEventPhotoActionsDeps {
  dict: Dict;
  customPhoto: string | null;
  visionBusy: boolean;
  description: string;
  setVisionBusy: Dispatch<SetStateAction<boolean>>;
  setVisionError: Dispatch<SetStateAction<string | null>>;
  setError: Dispatch<SetStateAction<NewEventError | null>>;
  setVision: Dispatch<SetStateAction<VisionState | null>>;
  setSpec: Dispatch<SetStateAction<HallSpec>>;
  setParsed: Dispatch<SetStateAction<ParsedVenueDescription | null>>;
  setCustomLayout: Dispatch<SetStateAction<TableSpec[] | null>>;
  setDanceFloorFix: Dispatch<SetStateAction<GeneratedLayout["danceFloorFix"]>>;
  setSpecError: Dispatch<SetStateAction<boolean>>;
  setUploading: Dispatch<SetStateAction<boolean>>;
  setCustomPhoto: Dispatch<SetStateAction<string | null>>;
  selected: Venue | undefined;
  setPhoto: Dispatch<SetStateAction<string | null>>;
}

export function createNewEventPhotoActions(deps: NewEventPhotoActionsDeps) {
  const {
    dict, customPhoto, visionBusy, description, setVisionBusy,
    setVisionError, setError, setVision, setSpec, setParsed,
    setCustomLayout, setDanceFloorFix, setSpecError, setUploading,
    setCustomPhoto, selected, setPhoto,
  } = deps;

  // v2.6 (P0-6): read the hall from the uploaded photo. The call runs
  // server-side (the key never reaches the browser). Without a key
  // the route answers 503 NO_KEY — the screen says so honestly and
  // the description flow stays right beside it, never a dead end.
  // L-07: the client's own 30 s bound (same VISION_TIMEOUT_MS the
  // server enforces) — an aborted fetch shows the timeout copy and
  // the manual shape pick stays right there; the step never hangs.
  async function onReadPhoto() {
    if (!customPhoto || visionBusy) return;
    setVisionBusy(true);
    setVisionError(null);
    setError(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), VISION_TIMEOUT_MS);
    try {
      const res = await fetch("/api/venues/vision", {
        method: "POST",
        // W2-05: vision is host-gated; the account cookie rides
        // ambiently, the CSRF header proves this page sent it.
        headers: { "Content-Type": "application/json", ...csrfHeaders() },
        body: JSON.stringify({ photo: customPhoto, description: description.trim() || undefined }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.code === "VISION_HOST_REQUIRED") {
          setVisionError(dict.errVisionHostNext);
        } else if (res.status === 503 && data.code === "NO_KEY") {
          setVisionError(dict.visionNoKey);
        } else if (data.code === "TIMEOUT") {
          setVisionError(dict.visionTimeout);
        } else {
          setVisionError(
            typeof data.error === "string"
              ? translateKnownMessage(data.error, dict)
              : dict.visionUnavailable,
          );
        }
        return;
      }
      const suggestion = data.suggestion as {
        tables: TableSpec[];
        spec: HallSpec;
        sources: { label: string; confidence: "clear" | "partial" | "guessed"; note?: string }[];
        couldNotShow: string[];
        warnings: string[];
        peopleVisible: boolean;
      };
      setVision({
        sources: suggestion.sources,
        couldNotShow: suggestion.couldNotShow,
        warnings: suggestion.warnings,
        peopleVisible: suggestion.peopleVisible,
      });
      setSpec(suggestion.spec);
      // The description's understood list stays as parsed (or stays
      // absent when the host read a photo with no description — the
      // vision panel below carries the per-table sources instead).
      setParsed((prev) => (prev ? { ...prev, spec: suggestion.spec } : prev));
      setCustomLayout(suggestion.tables);
      // NIT-3: a vision layout is not spec-generated — the previous
      // draw's fix offer no longer describes the map on screen.
      setDanceFloorFix(null);
      setSpecError(false);
      // L-07: NO auto-advance to review. The describe step now shows
      // the result phase ("8 long tables · 64 seats — review below")
      // and the host taps "Check the map" when ready — the panel
      // never advances a phase the server has not confirmed, and the
      // host is never yanked away from the description mid-edit.
    } catch (err) {
      // L-07: our own abort is a timeout, not a generic failure —
      // the host gets the timeout copy and the manual pick.
      if (err instanceof Error && err.name === "AbortError") {
        setVisionError(dict.visionTimeout);
      } else {
        setVisionError(dict.visionUnavailable);
      }
    } finally {
      window.clearTimeout(timeoutId);
      setVisionBusy(false);
    }
  }

  async function onCustomPhoto(file: File | undefined) {
    if (!file) return;
    const problem = validatePhotoFile(file);
    if (problem) {
      setError({ title: dict.badFileTitle, reason: translateKnownMessage(problem, dict), action: dict.badFileNext });
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const resized = await resizePhotoFile(file);
      setCustomPhoto(await fileToDataUrl(resized));
    } catch (err) {
      setError({
        title: dict.badFileTitle,
        reason: err instanceof Error ? translateKnownMessage(err.message, dict) : dict.errorWhy,
        action: dict.badFileNext,
      });
    } finally {
      setUploading(false);
    }
  }

  async function onPhoto(file: File | undefined) {
    if (!file || !selected) return;
    const problem = validatePhotoFile(file);
    if (problem) {
      setError({ title: dict.badFileTitle, reason: translateKnownMessage(problem, dict), action: dict.badFileNext });
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const resized = await resizePhotoFile(file);
      const form = new FormData();
      form.append("photo", resized);
      const res = await fetch(`/api/venues/${selected.id}/photo`, {
        method: "POST",
        headers: { ...csrfHeaders() },
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // W2-05: a shared ready hall takes the photo after creation,
        // from the event's settings — say so in the host's language.
        if (data.code === "VENUE_PHOTO_SHARED") throw new Error(dict.errVenuePhotoSharedNext);
        if (data.code === "VENUE_PHOTO_HOST_REQUIRED") throw new Error(dict.errVenuePhotoHostNext);
        // L5: storage quota — calm, in the host's language, with
        // the next step (remove an older photo), never a price.
        if (data.code === "STORAGE_QUOTA_EXCEEDED") throw new Error(dict.errStorageQuotaNext);
        throw new Error(typeof data.error === "string" ? data.error : dict.error);
      }
      // A malformed 200 is not an upload: only a real photo string
      // confirms — anything else keeps the prior state and says so
      // (same guard as settings-actions onPhoto).
      if (typeof data.photo !== "string" || !data.photo) {
        throw new Error(dict.error);
      }
      setPhoto(data.photo);
    } catch (err) {
      setError({
        title: dict.badFileTitle,
        reason: err instanceof Error ? translateKnownMessage(err.message, dict) : dict.errorWhy,
        action: dict.badFileNext,
      });
    } finally {
      setUploading(false);
    }
  }

  async function removePhoto() {
    if (!selected) return;
    setError(null);
    try {
      const res = await fetch(`/api/venues/${selected.id}/photo`, {
        method: "DELETE",
        headers: { ...csrfHeaders() },
      });
      const data = await res.json().catch(() => ({}));
      // A refused removal is not a removal: guests keep seeing the
      // photo until the server confirms, so the screen must too.
      if (!res.ok) {
        if (data.code === "VENUE_PHOTO_SHARED") throw new Error(dict.errVenuePhotoSharedNext);
        if (data.code === "VENUE_PHOTO_HOST_REQUIRED") throw new Error(dict.errVenuePhotoHostNext);
        throw new Error(typeof data.error === "string" ? data.error : dict.error);
      }
      // Same truth for a malformed 200: removal is confirmed only
      // by {photo: null} — never clear the screen on a guess.
      if (data.photo !== null) throw new Error(dict.error);
      setPhoto(null);
    } catch (err) {
      setError({
        title: dict.errorTitle,
        reason: err instanceof Error ? translateKnownMessage(err.message, dict) : dict.errorWhy,
        action: dict.errorNext,
      });
    }
  }

  return { onReadPhoto, onCustomPhoto, onPhoto, removePhoto };
}
