/**
 * Studio publish, second half: save the draft's film + design onto
 * the event that was just created. Split from StudioClient so the
 * retry contract is testable without rendering the Studio:
 *
 * - Each half reports its own truth (saved / not saved); a network
 *   throw is "not saved", never a crash and never a false success.
 * - A retry passes the previous result and re-saves ONLY the half
 *   that failed, to the SAME event — it never creates a second
 *   event, so the host can safely tap Try again on the share screen.
 * - The caller deletes the local draft only when both halves are
 *   saved; until then the draft is the only copy of the film/design
 *   choices and must survive. onProgress fires after each half so
 *   the caller can persist the resume state immediately — a tab
 *   closed between halves returns knowing exactly what landed.
 * - Design genesis 409: the deterministic key already holds a
 *   design from this draft (saved before a lost response, or the
 *   draft was edited after create). That is "already saved from
 *   this draft — edit in the editor", not a failure that blocks
 *   draft cleanup forever; designAlreadySaved names it so the
 *   share screen can say so honestly.
 * - A 401/403 half means this session may not write that event
 *   (e.g. another account's leftover draft on a shared device):
 *   refused names it, so the caller offers discard / sign in
 *   with the original account instead of an endless Try again.
 */
import { studioGenesisDoc } from "@/lib/shared/design-studio";
import { studioFilm, type StudioDraft } from "@/lib/shared/studio-draft";

export interface StudioSaveResult {
  filmSaved: boolean;
  designSaved: boolean;
  /** Design genesis already recorded from this draft (409). */
  designAlreadySaved?: boolean;
  /** A half was refused 401/403 — this session cannot write it. */
  refused?: boolean;
}

export async function saveStudioFilmAndDesign(
  eventId: string,
  draft: StudioDraft,
  headers: Record<string, string>,
  done: StudioSaveResult = { filmSaved: false, designSaved: false },
  onProgress?: (result: StudioSaveResult) => void,
): Promise<StudioSaveResult> {
  let { filmSaved, designSaved } = done;
  let designAlreadySaved = done.designAlreadySaved === true;
  let refused = false;
  const snapshot = (): StudioSaveResult => ({
    filmSaved,
    designSaved,
    ...(designAlreadySaved ? { designAlreadySaved: true } : {}),
    ...(refused ? { refused: true } : {}),
  });
  if (!filmSaved) {
    const filmRes = await fetch(`/api/events/${eventId}/wedding-film`, {
      method: "PUT",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(studioFilm(draft)),
    }).catch(() => null);
    filmSaved = Boolean(filmRes?.ok);
    if (filmRes && (filmRes.status === 401 || filmRes.status === 403)) {
      refused = true;
    }
    onProgress?.(snapshot());
  }
  if (!designSaved) {
    // The Studio draft becomes design version 1 on the new event,
    // so the editor's directions panel starts from a real head.
    // Deterministic key: a retry replays instead of stacking.
    const designRes = await fetch(`/api/events/${eventId}/design`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "human",
        idempotencyKey: `studio-genesis-${eventId}`,
        // A teddy direction confirmed into the draft becomes
        // version 1's pattern identity; otherwise honest nulls.
        doc: studioGenesisDoc(draft),
      }),
    }).catch(() => null);
    if (designRes?.ok) {
      designSaved = true;
    } else if (designRes?.status === 409) {
      // Same genesis key, different doc: a design from this
      // draft is already the event's version 1. Count it saved
      // (cleanup may proceed) and name it — never silently
      // overwrite, never block on it.
      designSaved = true;
      designAlreadySaved = true;
    } else if (designRes && (designRes.status === 401 || designRes.status === 403)) {
      refused = true;
    }
    onProgress?.(snapshot());
  }
  return snapshot();
}
