"use client";

/**
 * Studio publish/resume state machine (Finishing lane 1),
 * extracted from StudioClient (file-size ratchet): one draft =
 * one occasion, however the publish is interrupted.
 *
 * - The attempt is persisted BEFORE the create POST, so a tab
 *   closed mid-flight or a lost response returns knowing the
 *   occasion may already exist; publishing again replays it by
 *   draftId server-side (migration 054) instead of duplicating.
 * - The publish resume state {eventId, filmSaved, designSaved}
 *   is persisted the moment the POST returns and after each
 *   film/design half-save; the local record is deleted only
 *   when both halves are confirmed on the event.
 * - A restored draft with publish state resumes the share/
 *   retry screen for THAT event — never a fresh Publish form.
 * - Edited-after-create divergence and a refused resume
 *   (another account's leftover draft) are named on the share
 *   screen, with discard as the explicit start-over.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { csrfHeaders } from "@/lib/host-client";
import { noticeForCode } from "@/lib/error-ui";
import { validateInputs } from "@/lib/shared/new-event-derived";
import {
  STUDIO_DRAFT_KEY, defaultStudioDraft, serializeStudioDraft,
  studioCreateBody, studioPublishMismatch,
  type StudioDraft, type StudioPublishState,
} from "@/lib/shared/studio-draft";
import { saveStudioFilmAndDesign } from "./studio-publish-save";

export interface StudioCreated {
  eventId: string;
  filmSaved: boolean;
  designSaved: boolean;
  /** Replay returned the original occasion but the draft had
   *  been edited after that create — named on the share screen,
   *  never pretended applied. */
  mismatch?: boolean;
  designAlreadySaved?: boolean;
  /** A save half was refused: this session cannot write that
   *  event (another account's leftover draft). Discard/sign-in
   *  replaces the endless Try again. */
  refused?: boolean;
}

/** Mismatch against the created snapshot the publish state
 *  captured, so a tab-close resume names it too. */
export function studioResumeMismatch(d: StudioDraft): boolean {
  const pub = d.publish;
  if (!pub?.createdName || !pub.createdDate || !pub.createdLinkMode) {
    return false;
  }
  return studioPublishMismatch(d, {
    name: pub.createdName,
    date: pub.createdDate,
    linkMode: pub.createdLinkMode,
  }).length > 0;
}

/** Persist the draft record, or delete it once both publish
 *  halves are confirmed on the event (cleanup rule). */
export function persistStudioDraft(d: StudioDraft): void {
  if (d.publish?.filmSaved && d.publish?.designSaved) {
    window.localStorage.removeItem(STUDIO_DRAFT_KEY);
  } else {
    window.localStorage.setItem(
      STUDIO_DRAFT_KEY,
      serializeStudioDraft({ ...d, savedAt: Date.now() }),
    );
  }
}

export function useStudioPublish({
  draft,
  setDraft,
  onDiscard,
}: {
  draft: StudioDraft;
  setDraft: (d: StudioDraft) => void;
  onDiscard: () => void;
}) {
  const { dict, lang } = useLang();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<StudioCreated | null>(null);

  /** Persist each confirmed half the moment it lands. */
  const trackPublish = (base: StudioDraft, pub: StudioPublishState) => {
    const next = { ...base, publish: pub };
    setDraft(next);
    persistStudioDraft(next);
    return next;
  };

  /** Restore: a draft that already created its occasion resumes
   *  its share/retry screen, never the editable publish form. */
  function restoreCreated(saved: StudioDraft) {
    if (!saved.publish) return;
    setCreated({
      eventId: saved.publish.eventId,
      filmSaved: saved.publish.filmSaved,
      designSaved: saved.publish.designSaved,
      mismatch: studioResumeMismatch(saved),
    });
    if (saved.publish.filmSaved && saved.publish.designSaved) {
      window.localStorage.removeItem(STUDIO_DRAFT_KEY);
    }
  }

  async function publish() {
    const problem = validateInputs(
      {
        name: draft.name,
        date: draft.date,
        meals: [],
        customActive: false,
        customLayout: null,
        specError: false,
      },
      dict,
    );
    if (problem) {
      setError(`${problem.title} ${problem.action}`);
      return;
    }
    setBusy(true);
    setError(null);
    const attempted: StudioDraft = { ...draft, publishAttempted: true };
    setDraft(attempted);
    persistStudioDraft(attempted);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(studioCreateBody(attempted, dict, lang)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.event?.id) {
        const code = typeof data.code === "string" ? data.code : undefined;
        const notice = noticeForCode(dict, code, res.status);
        setError(`${notice.title} ${notice.action}`);
        return;
      }
      const eventId = data.event.id as string;
      // Edited after a lost-response create: replay returned the
      // ORIGINAL occasion. Name the divergence on the share
      // screen; those edits belong in the occasion rooms now.
      const mismatch = data.replayed === true
        && studioPublishMismatch(attempted, data.event).length > 0;
      const pub: StudioPublishState = {
        eventId,
        filmSaved: false,
        designSaved: false,
        createdName: typeof data.event.name === "string" ? data.event.name : undefined,
        createdDate: typeof data.event.date === "string" ? data.event.date : undefined,
        createdLinkMode: data.event.linkMode === "private" || data.event.linkMode === "general"
          ? data.event.linkMode
          : undefined,
      };
      const withPublish = trackPublish(attempted, pub);
      const saved = await saveStudioFilmAndDesign(
        eventId, withPublish, csrfHeaders(), undefined,
        (r) => trackPublish(withPublish, {
          ...pub, filmSaved: r.filmSaved, designSaved: r.designSaved,
        }),
      );
      trackPublish(withPublish, {
        ...pub, filmSaved: saved.filmSaved, designSaved: saved.designSaved,
      });
      setCreated({ eventId, ...saved, mismatch });
      window.scrollTo(0, 0);
    } catch {
      setError(`${dict.errorTitle} ${dict.errorNext}`);
    } finally {
      setBusy(false);
    }
  }

  // Partial-save retry from the share screen: re-save only the
  // failed half to the already-created event (never a duplicate),
  // and clear the local draft once both halves are confirmed.
  async function retrySave() {
    if (!created || busy) return;
    setBusy(true);
    try {
      const pub: StudioPublishState = draft.publish ?? {
        eventId: created.eventId,
        filmSaved: created.filmSaved,
        designSaved: created.designSaved,
      };
      const saved = await saveStudioFilmAndDesign(
        created.eventId, draft, csrfHeaders(), created,
        (r) => trackPublish(draft, {
          ...pub, filmSaved: r.filmSaved, designSaved: r.designSaved,
        }),
      );
      trackPublish(draft, {
        ...pub, filmSaved: saved.filmSaved, designSaved: saved.designSaved,
      });
      setCreated({
        eventId: created.eventId,
        ...saved,
        mismatch: created.mismatch || studioResumeMismatch(draft),
      });
    } finally {
      setBusy(false);
    }
  }

  // Explicit start-over: the only path that mints a fresh
  // draftId after a publish attempt (a second, intentionally
  // similar occasion stays possible). Also the exit for another
  // account's leftover draft on a shared device.
  function discardDraft() {
    window.localStorage.removeItem(STUDIO_DRAFT_KEY);
    setCreated(null);
    setError(null);
    setDraft(defaultStudioDraft(draft.occasion, Date.now()));
    onDiscard();
  }

  return {
    busy, error, setError, created,
    publish, retrySave, discardDraft, restoreCreated,
  };
}

/** Honesty notices above the share screen: edited-after-create
 *  mismatch, design already saved from this draft, and a
 *  refused resume — each with its real next step. */
export function StudioResumeNotices({
  created,
  onDiscard,
}: {
  created: StudioCreated;
  onDiscard: () => void;
}) {
  const { dict } = useLang();
  if (!created.mismatch && !created.designAlreadySaved && !created.refused) {
    return null;
  }
  const discardButton = (
    <button type="button" onClick={onDiscard}
      className="mt-3 min-h-11 rounded-full border px-5 py-2.5 font-semibold">
      {dict.studioDiscardDraft}
    </button>
  );
  return (
    <div className="mx-auto max-w-2xl space-y-3 px-4 pt-8">
      {created.mismatch && (
        <div role="alert" className="rounded-xl border p-3 text-sm font-bold">
          <p>{dict.studioResumeMismatch}</p>
          {discardButton}
        </div>
      )}
      {created.designAlreadySaved && (
        <p role="status" className="rounded-xl border p-3 text-sm font-bold">
          {dict.studioDesignAlreadySaved}
        </p>
      )}
      {created.refused && (
        <div role="alert" className="rounded-xl border p-3 text-sm font-bold">
          <p>{dict.studioResumeRefused}</p>
          {discardButton}
        </div>
      )}
    </div>
  );
}
