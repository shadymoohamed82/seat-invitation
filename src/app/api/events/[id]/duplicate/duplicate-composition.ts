/**
 * Duplicate composition (check8 slice B, feature boundaries):
 * copying an event plus its ceremony/film settings reads two
 * features — events and wedding-film — so the wiring lives at
 * the app level, the one layer allowed to import both indexes.
 * It used to sit inside the events feature behind the
 * wedding-film-store shim (R3); that shim is deleted.
 *
 * All-or-nothing is preserved: a refused/failed film copy
 * deletes the half-made event, exactly as the in-feature copy
 * did. The film now lands after the guest copy instead of
 * before it; the final state is identical either way because
 * any failure deletes the whole copy.
 */
import {
  deleteEvent,
  duplicateEvent,
  type DuplicateEventInput,
} from "@/features/events";
import { getWeddingFilm, saveWeddingFilm } from "@/features/wedding-film";
import {
  copyDesignHistory,
  isDesignStoreUnavailable,
} from "@/features/invitation-design";
import { getEventOwnerAccountId } from "@/lib/host-accounts";
import { filmForDuplicate } from "@/lib/shared/wedding-film";
import type { Event } from "@/lib/types";

export function duplicateEventWithFilm(
  sourceId: string, input: DuplicateEventInput, opts: { issueHostSecret: false },
): Promise<{ event: Event; hostSecret: null; recoveryCode: null }>;
export function duplicateEventWithFilm(
  sourceId: string, input: DuplicateEventInput, opts?: { issueHostSecret?: true },
): Promise<{ event: Event; hostSecret: string; recoveryCode: string }>;
export async function duplicateEventWithFilm(
  sourceId: string,
  input: DuplicateEventInput,
  opts?: { issueHostSecret?: boolean },
): Promise<{ event: Event; hostSecret: string | null; recoveryCode: string | null }> {
  const result = opts?.issueHostSecret === false
    ? await duplicateEvent(sourceId, input, { issueHostSecret: false })
    : await duplicateEvent(sourceId, input);
  // Slice D1: the ceremony/film setup carries as a deep copy on
  // the NEW event (re-validated + EXIF-stripped by the store, like
  // a host save). All-or-nothing, same rule as the settings patch
  // inside duplicateEvent: a refused film copy deletes the
  // half-made event rather than going live silently missing the
  // host's photos/programme.
  const sourceFilm = await getWeddingFilm(sourceId);
  if (sourceFilm) {
    try {
      const saved = await saveWeddingFilm(result.event.id, filmForDuplicate(sourceFilm));
      if (!saved.ok) throw new Error(`Ceremony copy refused: ${saved.reason}`);
    } catch (err) {
      await deleteEvent(result.event.id);
      throw err;
    }
  }
  // S3 step 3: the design history copies with the film, same
  // all-or-nothing rule. One exception, named: before migration
  // 048 lands the table does not exist and the duplicate must not
  // break for a surface guests do not read yet — that copy is
  // skipped, every other failure deletes the half-made event.
  try {
    await copyDesignHistory(
      sourceId, result.event.id,
      await getEventOwnerAccountId(result.event.id),
    );
  } catch (err) {
    if (!isDesignStoreUnavailable(err)) {
      await deleteEvent(result.event.id);
      throw err;
    }
  }
  return result;
}
