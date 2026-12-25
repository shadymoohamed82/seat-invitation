"use client";
/**
 * Guest import save (Design45 honesty + Design46 residuals),
 * extracted from GuestManager (size bar) like use-guest-bulk.
 * The review rows and paste stay with the manager; this hook owns
 * the save attempt and its notices.
 *
 * Honesty rules, all pinned by tests:
 *  - A malformed 201 is failure, not "saved": success requires the
 *    real { guests, saved, skipped } shape accounting for every
 *    submitted row. Counts come from the server's guests. The
 *    error body is never shown, so raw server text cannot leak
 *    into Arabic; failure is named in place, draft untouched, and
 *    Try again re-runs this same save.
 *  - One operation id per submitted payload (SaveOperationTracker):
 *    that retry reuses it, so when the first request committed and
 *    only the response was malformed, the server replays instead
 *    of duplicating guests. An edit mints a new id; a confirmed
 *    outcome clears it.
 *  - Skipped rows return to the review list with their reason on
 *    the row; unsubmitted rows stay too. Only saved rows leave —
 *    nothing the host typed is silently lost. Nothing is sent
 *    automatically, ever.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import {
  guestSavePayload,
  parseGuestSaveResponse,
  rowsAfterSave,
  SaveOperationTracker,
  type ReviewRow,
  type SkippedRow,
} from "@/components/guests/guest-import-response";

export function useGuestSave({
  eventId,
  rows,
  setRows,
  setText,
  clearError,
  reload,
}: {
  eventId: string;
  rows: ReviewRow[];
  setRows: (rows: ReviewRow[]) => void;
  setText: (text: string) => void;
  clearError: () => void;
  reload: () => Promise<void>;
}) {
  const { dict } = useLang();
  const [saving, setSaving] = useState(false);
  // Save success is said, not implied by a reload (spec §6a).
  const [savedNotice, setSavedNotice] = useState<{ invitations: number; people: number } | null>(null);
  // Rows the server refused, with the reason for each — nothing is
  // silently dropped. They also return to the review list itself.
  const [skipped, setSkipped] = useState<SkippedRow[]>([]);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveOperation] = useState(() => new SaveOperationTracker());

  async function save() {
    // Rows the parser could not read have an empty name — they are
    // reviewed, not saved; the host fixes them on the review screen.
    const valid = rows.filter((r) => r.name.trim().length > 0);
    const payloadRows = guestSavePayload(valid);
    setSaving(true);
    clearError();
    setSaveNotice(null);
    setSavedNotice(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/guests`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: payloadRows, operationId: saveOperation.operationIdFor(payloadRows) }),
      });
      const outcome = res.ok
        ? parseGuestSaveResponse(await res.json().catch(() => null), valid.length)
        : null;
      if (!outcome) throw new Error("save failed");
      saveOperation.confirm();
      setSkipped(outcome.skipped);
      setRows(rowsAfterSave(rows, valid, outcome.skipped));
      if (outcome.saved === 0) {
        // Every row was refused server-side: nothing saved, so the
        // paste and review rows stay for fixing — no fake "Saved".
        setSaveNotice(dict.guestsSaveNone);
        return;
      }
      setSavedNotice({ invitations: outcome.saved, people: outcome.people });
      // Paste consumed once some saved (re-review would re-import
      // them); what needs fixing lives in the review list.
      setText("");
      await reload();
    } catch {
      setSaveNotice(dict.guestsSaveFailed);
    } finally {
      setSaving(false);
    }
  }

  return { saving, savedNotice, skipped, saveNotice, save };
}
