"use client";
/**
 * Guest import + management: paste/Excel → review → save.
 * Summary owns counts; list first, add-guests behind one quiet
 * disclosure when a list exists. Sections render from
 * src/components/guests/; state and actions stay here.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import HostHeader from "@/components/HostHeader";
import DemoBanner from "@/components/DemoBanner";
import HostGate from "@/components/dashboard/HostGate";
import { ErrorNotice, LoadFailedNotice, Skeleton } from "@/components/ui";
import { getHostSecret, withHost, hostFetch } from "@/lib/host-client"
import { formatPartyPeople, translateKnownMessage } from "@/lib/i18n-client";
import GuestImportSection, { type GuestImportNotice } from "@/components/guests/GuestImportSection";
import GuestReviewSection from "@/components/guests/GuestReviewSection";
import GuestListSection from "@/components/guests/GuestListSection";
import GuestsSummary from "@/components/guests/GuestsSummary";
import { runGuestAction } from "@/components/guests/guest-action";
import {
  parseTidySuggestions,
  type ReviewRow,
} from "@/components/guests/guest-import-response";
import { useGuestSave } from "@/components/guests/use-guest-save";
import { useGuestBulk } from "@/components/guests/use-guest-bulk";
import { parseGuestListExcel } from "@/lib/shared/parse-guest-list";
import {
  buildModelPayload,
  flagImportedRows,
  mergeAiSuggestions,
  organizePaste,
} from "@/lib/shared/paste-organize";
import {
  DEFAULT_GUEST_FILTER,
  decodeGuestFilterParams,
  encodeGuestFilterParams,
  filterGuests,
  guestFilterOptions,
  guestStatusCounts,
  type GuestFilter,
} from "@/lib/shared/guest-filter";
import {
  bulkSelectedIds,
  pruneSelection,
  selectShown,
  toggleSelected,
} from "@/lib/shared/guest-selection";
import { mealDisplayName } from "@/lib/i18n-client";
import type { Event, GuestView } from "@/lib/types";
export default function GuestManager({ eventId, isDemo = false, embedded = false, hasSeating = true, reminded, onRemind, onInviteSent }: {
  eventId: string; isDemo?: boolean; embedded?: boolean;
  /** Row send/remind wiring from the dashboard composer. */
  hasSeating?: boolean;
  reminded?: ReadonlySet<string>;
  onRemind?: (id: string) => void;
  onInviteSent?: (id: string) => void;
}) {
  const { dict, lang } = useLang();
  const [event, setEvent] = useState<Event | null>(null);
  const [guests, setGuests] = useState<GuestView[]>([]);
  // Host access (v1.2 — P0-3): the guests page is host-only. Without a
  // valid secret the API returns no guests, and the gate is shown.
  const [host, setHost] = useState<boolean | null>(null);
  const [hasHostSecret, setHasHostSecret] = useState(false);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Inline error notice (what / why / what to do next) — never an alert().
  const [notice, setNotice] = useState<GuestImportNotice | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  // Failed load ≠ empty list: notice + retry before first load
  // lands; after, known list stays with the notice above it.
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadBusy, setLoadBusy] = useState(false);
  const load = useCallback(async () => {
    setLoadBusy(true);
    try {
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        cache: "no-store",
      });
      if (!res.ok) { setLoadFailed(true); return; }
      const data = await res.json();
      setEvent(data.event);
      setGuests(data.guests);
      setSelected((prev) =>
        pruneSelection(prev, (data.guests as GuestView[]).map((g) => g.id)),
      );
      setHost(data.host === true);
      setHasHostSecret(data.hasHostSecret === true);
      setLoadFailed(false);
    } catch { setLoadFailed(true); } finally { setLoadBusy(false); }
  }, [eventId]);
  useEffect(() => {
    load();
  }, [load]);
  function review() {
    if (text.trim().length === 0) {
      setNotice({
        title: dict.pasteEmpty,
        reason: dict.pasteEmptyWhy,
        action: dict.pasteEmptyNext,
      });
      return;
    }
    setNotice(null);
    const parsed = organizePaste(text, {
      mealOptions: event?.mealOptions ?? [],
      mealOptionsAr: event?.mealOptionsAr ?? [],
      existing: guests.map((g) => ({ name: g.name, phone: g.phone })),
    });
    setRows(parsed);
    setWarnings(
      parsed
        .filter((r) => r.warning)
        .map((r) => `${r.source}: ${translateKnownMessage(r.warning as string, dict)}`),
    );
    setError(null);
  }
  async function onExcel(file: File | undefined) {
    if (!file) return;
    // Validate before reading: spreadsheet / CSV / TSV / text list,
    // at most 5 MB. .numbers is let through so the parser can refuse
    // it by name with the way out, instead of a generic dead end.
    const okType =
      /\.(xlsx|xls|xlsb|ods|csv|tsv|txt|numbers)$/i.test(file.name) ||
      file.type.includes("spreadsheet") ||
      file.type.includes("csv") ||
      file.type.includes("tab-separated") ||
      file.type === "text/plain";
    if (!okType) {
      setNotice({
        title: dict.badFileTitle,
        reason: dict.badFileWhy,
        action: dict.badFileNext,
      });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setNotice({
        title: dict.fileTooBig,
        reason: dict.badFileWhy,
        action: dict.badFileNext,
      });
      return;
    }
    setNotice(null);
    setFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      // Same duplicate flags as the paste door (one flagging):
      // re-importing a file must warn, never silently double.
      const parsed = flagImportedRows(
        await parseGuestListExcel(buffer),
        guests.map((g) => ({ name: g.name, phone: g.phone })),
      ).map((r) => ({ ...r, meal: null }));
      setRows(parsed);
      setWarnings(
        parsed
          .filter((r) => r.warning)
          .map((r) => `${r.source}: ${translateKnownMessage(r.warning as string, dict)}`),
      );
      setError(null);
    } catch (err) {
      // The parser names its refusal (damaged, password, Numbers,
      // no guests…); show that reason, translated, not a generic why.
      setNotice({
        title: dict.badFileTitle,
        reason:
          err instanceof Error
            ? translateKnownMessage(err.message, dict)
            : dict.badFileWhy,
        action: dict.badFileNext,
      });
    }
  }
  function updateRow(i: number, patch: Partial<ReviewRow>) {
    // Editing the name answers the refusal: its reason leaves.
    const next = patch.name !== undefined && patch.saveReason === undefined
      ? { ...patch, saveReason: undefined }
      : patch;
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...next } : r)));
  }
  // W2-08: optional AI tidy of uncertain rows only. The payload is
  // built locally with phones redacted (buildModelPayload); failure
  // leaves the deterministic review card untouched — honest fallback.
  const [tidyWorking, setTidyWorking] = useState(false);
  const [tidyNotice, setTidyNotice] = useState<string | null>(null);
  const [tidyFailed, setTidyFailed] = useState(false);
  async function tidyUncertain() {
    if (tidyWorking) return;
    setTidyWorking(true);
    setTidyNotice(null);
    setTidyFailed(false);
    try {
      const payload = buildModelPayload(rows, event?.mealOptions ?? []);
      const res = await hostFetch("/api/ai/organize-guests", eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, lines: payload.lines }),
      });
      if (!res.ok) throw new Error("tidy unavailable");
      // A malformed 200 is failure, not "tidied" (Design45): success
      // requires the real { suggestions } shape, and "done" requires
      // a suggestion that actually lands on a review row.
      const suggestions = parseTidySuggestions(await res.json().catch(() => null));
      if (!suggestions) throw new Error("tidy malformed");
      const applied = suggestions.some(
        (s) => s.name?.trim() && s.index < rows.length,
      );
      if (!applied) {
        setTidyNotice(dict.pasteTidyNone);
        setTidyFailed(true);
        return;
      }
      setRows((prev) =>
        mergeAiSuggestions(prev, suggestions, event?.mealOptions ?? []),
      );
      setTidyNotice(dict.pasteTidyDone);
    } catch {
      setTidyNotice(dict.pasteTidyFailed);
      setTidyFailed(true);
    } finally {
      setTidyWorking(false);
    }
  }

  const { saving, savedNotice, skipped, saveNotice, save } = useGuestSave({
    eventId, rows, setRows, setText,
    clearError: () => setError(null), reload: load,
  });

  /** Returns the failure notice, or null on success — callers that
   * announce a result (removed/undo) must only do so on null. */
  async function guestAction(guestId: string, action: string, extra?: Record<string, unknown>) {
    const failed = await runGuestAction(eventId, guestId, action, extra, dict);
    setNotice(failed);
    await load();
    return failed;
  }

  // v2.5 (A13): CSV export of the guest list / attendance, host-gated
  // (the page itself is host-only, and the route checks the secret).
  async function downloadCsv() {
    let res: Response;
    try {
      res = await hostFetch(`/api/events/${eventId}/export`, eventId, {
        cache: "no-store",
      });
    } catch { res = null as unknown as Response; }
    if (!res?.ok) {
      setNotice({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(event?.name ?? "guests").replace(/[^\w\-]+/g, "-")}-guests.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // v2.5 (B): removing a guest asks first, and offers an undo — the
  // removed guest's link answers 410, and the host can bring them back.
  const [removeArmed, setRemoveArmed] = useState<string | null>(null);
  const [removedNotice, setRemovedNotice] = useState<{ id: string; name: string } | null>(null);

  async function removeGuest(guestId: string, guestName: string) {
    if (removeArmed !== guestId) {
      setRemoveArmed(guestId);
      return;
    }
    setRemoveArmed(null);
    const failed = await guestAction(guestId, "remove");
    if (!failed) setRemovedNotice({ id: guestId, name: guestName });
  }

  // ATLAS W2-11: revoke a forwarded link from the row. The server
  // rotates token + entry code and audits it; the fresh link comes
  // back here for the host to copy and send themselves — nothing
  // is sent automatically, ever.
  const [revokeArmed, setRevokeArmed] = useState<string | null>(null);
  const [revokeWorking, setRevokeWorking] = useState(false);
  const [revokeNotice, setRevokeNotice] = useState<{
    id: string;
    name: string;
    token: string;
  } | null>(null);
  const [revokeFailed, setRevokeFailed] = useState(false);

  async function revokeGuest(guestId: string, guestName: string) {
    if (revokeWorking) return;
    setRevokeWorking(true);
    setRevokeFailed(false);
    try {
      const res = await hostFetch(`/api/events/${eventId}/guests/${guestId}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke-link" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.guest?.token) throw new Error("revoke failed");
      setRevokeArmed(null);
      setRevokeNotice({ id: guestId, name: guestName, token: data.guest.token });
      await load();
    } catch {
      setRevokeFailed(true);
    } finally {
      setRevokeWorking(false);
    }
  }

  async function undoRemove() {
    if (!removedNotice) return;
    const failed = await guestAction(removedNotice.id, "restore");
    if (!failed) setRemovedNotice(null);
  }

  // Screen F (Details Wave 2 slice 2): filter bar + bulk selection.
  // The filter opens on All; URL params (q/status/meal/table/group)
  // restore a shared/bookmarked view. q may hold a phone fragment —
  // it lives in the URL only, never in logs or analytics.
  const [filter, setFilter] = useState<GuestFilter>(DEFAULT_GUEST_FILTER);
  // Design40 S2: access requests are a chip on this one list (the
  // row already badges step-free/entrance), not a card below it.
  const [accessOnly, setAccessOnly] = useState(false);
  // Rebuild38: Add opens inline above the list from the persistent
  // button beside search; empty list starts open (teach by doing).
  const [addOpen, setAddOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    const fromUrl = () =>
      setFilter(decodeGuestFilterParams(window.location.search));
    fromUrl();
    window.addEventListener("popstate", fromUrl);
    return () => window.removeEventListener("popstate", fromUrl);
  }, []);

  function changeFilter(next: GuestFilter) {
    setFilter(next);
    const params = encodeGuestFilterParams(next);
    // Embedded in the Guests room the hash IS the room — keep it.
    const url = `${window.location.pathname}${params === "" ? "" : `?${params}`}${window.location.hash}`;
    window.history.replaceState(null, "", url);
  }

  const accessCount = useMemo(
    () => guests.filter((g) => g.accessRequest).length,
    [guests],
  );
  const filteredGuests = useMemo(
    () => {
      const shown = filterGuests(guests, filter);
      return accessOnly ? shown.filter((g) => g.accessRequest) : shown;
    },
    [guests, filter, accessOnly],
  );
  const statusCounts = useMemo(() => guestStatusCounts(guests), [guests]);
  const filterOptions = useMemo(
    () =>
      guestFilterOptions(guests, filter, {
        mealOptions: event?.mealOptions ?? [],
        hasHall: event ? event.venueId !== null : false,
      }),
    [guests, filter, event],
  );
  // Bulk acts ONLY on selected ∩ shown — a pick filtered out of
  // view is never bulk-edited sight-unseen.
  const bulkIds = bulkSelectedIds(selected, filteredGuests.map((g) => g.id));

  const {
    bulkWorking, bulkNotice, bulkUndoAuditId, bulkUndoSecondsLeft,
    bulkHistory, historyFailed, historyBusy, retryHistory,
    runBulk, undoBulk,
  } = useGuestBulk({
    eventId, guests, bulkIds, reload: load,
    clearSelection: () => setSelected(new Set()),
  });

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  // Rows with an empty name are reviewed, not saved — the count on the
  // button must count only the rows that WILL be saved (v1.2 — P1-1:
  // the old label counted the invalid row too, so the number lied).
  const validCount = rows.filter((r) => r.name.trim().length > 0).length;
  const skippedCount = rows.length - validCount;

  if (host === false) {
    return (
      <HostGate
        eventId={eventId}
        hasHostSecret={hasHostSecret}
        eventName={event?.name ?? ""}
        onUnlock={() => load()}
        invalidLink={getHostSecret(eventId) !== null}
      />
    );
  }

  const loadFailedNotice = loadFailed
    ? <LoadFailedNotice onRetry={() => void load()} retryBusy={loadBusy} /> : null;
  if (host === null) {
    // Nothing landed yet: skeleton, or failure + retry — never empty.
    const pending = loadFailedNotice ?? (
      <div className="mt-4" aria-busy="true" data-guest-manager-loading>
        <Skeleton className="h-40 rounded-2xl" /><Skeleton className="mt-4 h-14 w-full rounded-full" />
      </div>
    );
    if (embedded) return <div data-guest-manager-embedded>{pending}</div>;
    return <main className="rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8">{pending}</main>;
  }

  const importSection = (
      <GuestImportSection
        notice={notice}
        onDismissNotice={() => setNotice(null)}
        fileName={fileName}
        skipped={skipped}
        text={text}
        onTextChange={setText}
        onReview={review}
        onExcelFile={onExcel}
        warnings={warnings}
      />
  );
  const reviewSection = (
      <GuestReviewSection
        rows={rows}
        onUpdateRow={updateRow}
        onRemoveRow={(i) => setRows((prev) => prev.filter((_, idx) => idx !== i))}
        error={error}
        onDismissError={() => setError(null)}
        onSave={save}
        saving={saving}
        validCount={validCount}
        skippedCount={skippedCount}
        mealOptions={event?.mealOptions ?? []}
        mealLabel={(meal) =>
          mealDisplayName(event?.mealOptions ?? [], event?.mealOptionsAr ?? [], meal, lang)
        }
        onTidy={tidyUncertain}
        tidyWorking={tidyWorking}
        tidyNotice={tidyNotice}
        tidyFailed={tidyFailed}
        saveNotice={saveNotice}
      />
  );
  const listSection = (
      <GuestListSection
        hideHeading={embedded}
        guests={filteredGuests}
        doorBreakdownGuests={guests}
        totalGuests={guests.length}
        filter={filter}
        onFilterChange={changeFilter}
        accessCount={accessCount}
        accessOnly={accessOnly}
        onAccessToggle={setAccessOnly}
        statusCounts={statusCounts}
        filterOptions={filterOptions}
        mealOptions={event?.mealOptions ?? []}
        mealLabel={(meal) =>
          mealDisplayName(event?.mealOptions ?? [], event?.mealOptionsAr ?? [], meal, lang)
        }
        selected={selected}
        bulkCount={bulkIds.length}
        bulkPreviewGuests={filteredGuests
          .filter((g) => selected.has(g.id))
          .map((g) => ({ id: g.id, name: g.name, group: g.group, meal: g.meal }))}
        bulkHiddenSelected={[...selected].filter(
          (id) => guests.some((g) => g.id === id) && !filteredGuests.some((g) => g.id === id),
        ).length}
        bulkWorking={bulkWorking}
        bulkNotice={bulkNotice}
        bulkUndoAuditId={bulkUndoAuditId}
        bulkUndoSecondsLeft={bulkUndoSecondsLeft}
        bulkHistory={bulkHistory}
        onToggleSelected={(id) => setSelected((prev) => toggleSelected(prev, id))}
        onSelectShown={() =>
          setSelected((prev) => selectShown(prev, filteredGuests.map((g) => g.id)))
        }
        onClearSelection={() => setSelected(new Set())}
        onBulk={runBulk}
        onBulkUndo={undoBulk}
        origin={origin}
        onDownloadCsv={downloadCsv}
        removedNotice={removedNotice}
        onUndoRemove={undoRemove}
        onGuestAction={guestAction}
        removeArmed={removeArmed}
        onSetRemoveArmed={setRemoveArmed}
        onRemoveGuest={removeGuest}
        revokeArmed={revokeArmed}
        onSetRevokeArmed={(id) => {
          setRevokeArmed(id);
          if (id) setRemoveArmed(null);
        }}
        onRevokeGuest={revokeGuest}
        revokeWorking={revokeWorking}
        revokeNotice={revokeNotice}
        revokeFailed={revokeFailed}
        onAddGuests={() => setAddOpen((v) => !v)}
        addOpen={addOpen}
        event={event}
        hasSeating={hasSeating}
        reminded={reminded}
        onRemind={onRemind}
        onInviteSent={onInviteSent}
      />
  );

  const body = (
    <>
      {/* Transform3: the manager lives INSIDE the Guests room.
          Embedded, the room header is the header — no second
          title, no journey card pointing at another room. */}
      {!embedded && (
        <HostHeader slim eyebrow={event?.name ?? dict.nightBeingSet} title={dict.guests} parent={event ? { href: `/events/${eventId}`, label: event.name } : undefined} />
      )}
      {!embedded && isDemo && <DemoBanner eventId={eventId} />}
      {loadFailedNotice}
      {historyFailed && (
        <ErrorNotice title={dict.guestBulkHistory} reason={dict.loadFailedWhy}
          onRetry={() => void retryHistory()} retryBusy={historyBusy} />
      )}

      {savedNotice && (
        <p data-guests-saved role="status" className="mt-4 text-sm font-semibold leading-relaxed">
          {dict.guestsSavedLine
            .replace("{invitations}", savedNotice.invitations === 1 ? dict.guestsInvitationsOne : dict.guestsInvitationsMany.replace("{count}", String(savedNotice.invitations)))
            .replace("{people}", formatPartyPeople(savedNotice.people, lang))}
        </p>
      )}
      {/* P1-D summaryInRoom: embedded, the room verdict IS this
          summary (Dashboard passes it) — never said twice. */}
      {!embedded && <GuestsSummary guests={guests} />}
      {(guests.length === 0 || addOpen) && (
        <div data-add-guests-panel>
          {importSection}
        </div>
      )}
      {rows.length > 0 && reviewSection}
      {listSection}
    </>
  );
  if (embedded) return <div data-guest-manager-embedded>{body}</div>;
  return (
    <main className="rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8">{body}</main>
  );
}
