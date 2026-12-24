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
 *   choices and must survive.
 */
import { studioGenesisDoc } from "@/lib/shared/design-studio";
import { studioFilm, type StudioDraft } from "@/lib/shared/studio-draft";

export interface StudioSaveResult {
  filmSaved: boolean;
  designSaved: boolean;
}

export async function saveStudioFilmAndDesign(
  eventId: string,
  draft: StudioDraft,
  headers: Record<string, string>,
  done: StudioSaveResult = { filmSaved: false, designSaved: false },
): Promise<StudioSaveResult> {
  let { filmSaved, designSaved } = done;
  if (!filmSaved) {
    const filmRes = await fetch(`/api/events/${eventId}/wedding-film`, {
      method: "PUT",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(studioFilm(draft)),
    }).catch(() => null);
    filmSaved = Boolean(filmRes?.ok);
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
    designSaved = Boolean(designRes?.ok);
  }
  return { filmSaved, designSaved };
}
