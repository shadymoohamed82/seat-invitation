"use client";
/**
 * Bulk guest changes + undo + host-visible history (W2-06),
 * extracted from GuestManager (size bar). State and actions for
 * the bulk bar live here; selection and the guest list stay with
 * the manager, which passes the ids bulk may act on.
 *
 * History-load honesty: a failed audit load is not "no recent
 * bulk changes". A permission refusal (401/403 — team member; audit
 * is host-only) stays hidden, permission-true. Any other failure
 * sets historyFailed so the manager says so (existing dict keys)
 * with a retry; the known entries stay visible under that notice,
 * same as the main guest load. Nothing is sent automatically.
 */
import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import { parseBulkHistory } from "@/components/guests/guest-bulk-history";
import type { BulkChange } from "@/components/guests/GuestBulkBar";
import type { BulkHistoryEntry } from "@/components/guests/GuestBulkPreview";
import { BULK_UNDO_WINDOW_SECONDS } from "@/lib/shared/guest-bulk-preview";
import type { GuestView } from "@/lib/types";

export function useGuestBulk({
  eventId,
  guests,
  bulkIds,
  reload,
  clearSelection,
}: {
  eventId: string;
  guests: GuestView[];
  /** Selected ∩ shown — a pick filtered out of view is never bulk-edited sight-unseen. */
  bulkIds: string[];
  reload: () => Promise<void>;
  clearSelection: () => void;
}) {
  const { dict, lang } = useLang();
  const [bulkWorking, setBulkWorking] = useState(false);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  // W2-06: undo handle + countdown + host-visible bulk history.
  const [bulkUndo, setBulkUndo] = useState<{ auditId: string; secondsLeft: number } | null>(null);
  const [bulkHistory, setBulkHistory] = useState<BulkHistoryEntry[]>([]);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);

  useEffect(() => {
    if (!bulkUndo || bulkUndo.secondsLeft <= 0) return;
    const t = setTimeout(
      () => setBulkUndo((u) => (u ? { ...u, secondsLeft: u.secondsLeft - 1 } : u)),
      1000,
    );
    return () => clearTimeout(t);
  }, [bulkUndo]);

  const loadBulkHistory = useCallback(async () => {
    setHistoryBusy(true);
    try {
      const res = await hostFetch(`/api/events/${eventId}/audit`, eventId, { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        // team member: audit is host-only; history stays hidden, undo window still works
        setHistoryFailed(false);
        return;
      }
      if (!res.ok) { setHistoryFailed(true); return; }
      const data = await res.json();
      setBulkHistory(parseBulkHistory(data.audit ?? [], guests));
      setHistoryFailed(false);
    } catch {
      setHistoryFailed(true);
    } finally {
      setHistoryBusy(false);
    }
  }, [eventId, guests]);

  useEffect(() => { void loadBulkHistory(); }, [loadBulkHistory]);

  async function runBulk(change: BulkChange) {
    if (bulkIds.length === 0 || bulkWorking) return;
    setBulkWorking(true);
    setBulkNotice(null);
    setBulkUndo(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/guests/bulk`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestIds: bulkIds, ...change }),
      });
      if (!res.ok) throw new Error("bulk failed");
      const data = await res.json();
      const n = typeof data.updated === "number" ? data.updated : bulkIds.length;
      const names = ((data.affected ?? []) as { name: string }[]).map((g) => g.name);
      setBulkNotice(
        (n === 1
          ? dict.guestBulkDoneOne
          : dict.guestBulkDone.replace("{n}", n.toLocaleString(lang === "ar" ? "ar-EG" : "en-US"))) +
          (names.length ? ` ${names.slice(0, 6).join(lang === "ar" ? "، " : ", ")}${names.length > 6 ? "…" : ""}` : ""),
      );
      if (data.auditId) {
        setBulkUndo({ auditId: data.auditId, secondsLeft: BULK_UNDO_WINDOW_SECONDS });
      }
      clearSelection();
      await reload();
      await loadBulkHistory();
    } catch {
      setBulkNotice(dict.guestBulkFailed);
    } finally {
      setBulkWorking(false);
    }
  }

  async function undoBulk(auditId: string) {
    if (bulkWorking) return;
    setBulkWorking(true);
    try {
      const res = await hostFetch(`/api/events/${eventId}/guests/bulk/undo`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auditId }),
      });
      if (!res.ok) throw new Error("undo failed");
      const data = await res.json();
      const n = typeof data.updated === "number" ? data.updated : 0;
      setBulkNotice(
        n === 1
          ? dict.guestBulkUndoneOne
          : dict.guestBulkUndone.replace("{n}", n.toLocaleString(lang === "ar" ? "ar-EG" : "en-US")),
      );
      setBulkUndo(null);
      await reload();
      await loadBulkHistory();
    } catch {
      setBulkNotice(dict.guestBulkUndoFailed);
    } finally {
      setBulkWorking(false);
    }
  }

  return {
    bulkWorking,
    bulkNotice,
    bulkUndoAuditId: bulkUndo?.auditId ?? null,
    bulkUndoSecondsLeft: bulkUndo?.secondsLeft ?? 0,
    bulkHistory,
    historyFailed,
    historyBusy,
    retryHistory: loadBulkHistory,
    runBulk,
    undoBulk,
  };
}
