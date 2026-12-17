"use client";

/**
 * Guest import + management.
 * Paste messy text or upload Excel → deterministic parse → review screen
 * (edit names/seat counts, drop rows) → save. Every saved guest gets a
 * private token link and an entry code. General-link guests appear here
 * for approve/remove.
 *
 * Row 4D: the import / review / guest-list sections render from
 * src/components/guests/; all state and actions stay here.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import HostHeader from "@/components/HostHeader";
import DemoBanner from "@/components/DemoBanner";
import HostGate from "@/components/dashboard/HostGate";
import { getHostSecret, withHost, hostFetch } from "@/lib/host-client"
import { translateKnownMessage } from "@/lib/i18n-client";
import GuestImportSection, { type GuestImportNotice } from "@/components/guests/GuestImportSection";
import GuestReviewSection from "@/components/guests/GuestReviewSection";
import GuestListSection from "@/components/guests/GuestListSection";
import { parseGuestListExcel } from "@/lib/shared/parse-guest-list";
import {
  buildModelPayload,
  mergeAiSuggestions,
  organizePaste,
  type OrganizedRow,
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
import type { BulkChange } from "@/components/guests/GuestBulkBar";
import type { BulkHistoryEntry } from "@/components/guests/GuestBulkPreview";
import { BULK_UNDO_WINDOW_SECONDS } from "@/lib/shared/guest-bulk-preview";
import type { Event, GuestView } from "@/lib/types";

export default function GuestManager({ eventId, isDemo = false }: { eventId: string; isDemo?: boolean }) {
  const { dict, lang } = useLang();
  const [event, setEvent] = useState<Event | null>(null);
  const [guests, setGuests] = useState<GuestView[]>([]);
  // Host access (v1.2 — P0-3): the guests page is host-only. Without a
  // valid secret the API returns no guests, and the gate is shown.
  const [host, setHost] = useState<boolean | null>(null);
  const [hasHostSecret, setHasHostSecret] = useState(false);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<OrganizedRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Inline error notice (what / why / what to do next) — never an alert().
  const [notice, setNotice] = useState<GuestImportNotice | null>(null);
  // Rows the server refused, with the reason for each — nothing is
  // silently dropped.
  const [skipped, setSkipped] = useState<{ name: string; reason: string }[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await hostFetch(`/api/events/${eventId}`, eventId, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = await res.json();
    setEvent(data.event);
    setGuests(data.guests);
    setSelected((prev) =>
      pruneSelection(prev, (data.guests as GuestView[]).map((g) => g.id)),
    );
    setHost(data.host === true);
    setHasHostSecret(data.hasHostSecret === true);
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
      const parsed = (await parseGuestListExcel(buffer)).map((r) => ({
        ...r,
        meal: null,
        flags: r.warning ? (["uncertain"] as const).slice() : [],
      }));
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

  function updateRow(i: number, patch: Partial<OrganizedRow>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }

  // W2-08: optional AI tidy of uncertain rows only. The payload is
  // built locally with phones redacted (buildModelPayload); failure
  // leaves the deterministic review card untouched — honest fallback.
  const [tidyWorking, setTidyWorking] = useState(false);
  const [tidyNotice, setTidyNotice] = useState<string | null>(null);
  async function tidyUncertain() {
    if (tidyWorking) return;
    setTidyWorking(true);
    setTidyNotice(null);
    try {
      const payload = buildModelPayload(rows, event?.mealOptions ?? []);
      const res = await hostFetch("/api/ai/organize-guests", eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, lines: payload.lines }),
      });
      if (!res.ok) throw new Error("tidy unavailable");
      const data = await res.json();
      setRows((prev) =>
        mergeAiSuggestions(prev, data.suggestions ?? [], event?.mealOptions ?? []),
      );
      setTidyNotice(dict.pasteTidyDone);
    } catch {
      setTidyNotice(dict.pasteTidyFailed);
    } finally {
      setTidyWorking(false);
    }
  }

  async function save() {
    // Rows the parser could not read have an empty name — they are
    // reviewed, not saved; the host fixes them on the review screen.
    const valid = rows.filter((r) => r.name.trim().length > 0);
    setSaving(true);
    setError(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/guests`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // v2.5 (A13): the phone column is no longer dropped — it feeds
        // the WhatsApp invite (A14).
        body: JSON.stringify({ rows: valid.map((r) => ({ name: r.name, partySize: r.partySize, group: r.group, phone: r.phone ?? null, meal: r.meal ?? null })) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? dict.error);
      setSkipped(data.skipped ?? []);
      setRows([]);
      setText("");
      await load();
    } catch {
      setNotice({
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
      });
    } finally {
      setSaving(false);
    }
  }

  async function guestAction(guestId: string, action: string, extra?: Record<string, unknown>) {
    await hostFetch(`/api/events/${eventId}/guests/${guestId}`, eventId, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...(extra ?? {}) }),
    });
    await load();
  }

  // v2.5 (A13): CSV export of the guest list / attendance, host-gated
  // (the page itself is host-only, and the route checks the secret).
  async function downloadCsv() {
    const res = await hostFetch(`/api/events/${eventId}/export`, eventId, {
      cache: "no-store",
    });
    if (!res.ok) return;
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
    await guestAction(guestId, "remove");
    setRemovedNotice({ id: guestId, name: guestName });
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
    await guestAction(removedNotice.id, "restore");
    setRemovedNotice(null);
  }

  // Screen F (Details Wave 2 slice 2): filter bar + bulk selection.
  // The filter opens on All; URL params (q/status/meal/table/group)
  // restore a shared/bookmarked view. q may hold a phone fragment —
  // it lives in the URL only, never in logs or analytics.
  const [filter, setFilter] = useState<GuestFilter>(DEFAULT_GUEST_FILTER);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkWorking, setBulkWorking] = useState(false);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  // W2-06: undo handle + countdown + host-visible bulk history.
  const [bulkUndo, setBulkUndo] = useState<{ auditId: string; secondsLeft: number } | null>(null);
  const [bulkHistory, setBulkHistory] = useState<BulkHistoryEntry[]>([]);

  useEffect(() => {
    if (!bulkUndo || bulkUndo.secondsLeft <= 0) return;
    const t = setTimeout(
      () => setBulkUndo((u) => (u ? { ...u, secondsLeft: u.secondsLeft - 1 } : u)),
      1000,
    );
    return () => clearTimeout(t);
  }, [bulkUndo]);

  const loadBulkHistory = useCallback(async () => {
    try {
      const res = await hostFetch(`/api/events/${eventId}/audit`, eventId, { cache: "no-store" });
      if (!res.ok) return; // deputy: audit is host-only; history stays hidden, undo window still works
      const data = await res.json();
      const rows = (data.audit ?? []) as { id: string; action: string; detail: string | null; createdAt: string }[];
      const undoneIds = new Set<string>();
      const entries: BulkHistoryEntry[] = [];
      for (const row of rows) {
        if (row.action !== "guests_bulk_updated" && row.action !== "guests_bulk_undone") continue;
        try {
          const d = JSON.parse(row.detail ?? "{}");
          if (row.action === "guests_bulk_undone" && d.undoes) undoneIds.add(d.undoes);
          entries.push({
            auditId: row.id,
            action: row.action,
            change: d.action,
            value: d.value ?? null,
            count: d.count ?? (d.guests?.length ?? 0),
            // Privacy slice A: audit detail carries guest IDS only.
            // Names join from the current guest list at read time —
            // a removed/erased guest resolves to nothing, and the
            // history line falls back to the count alone.
            names: (d.guests ?? [])
              .map((g: { id: string }) => guests.find((x) => x.id === g.id)?.name)
              .filter((n: string | undefined): n is string => Boolean(n)),
            createdAt: row.createdAt,
            undone: false,
          });
        } catch { /* non-JSON detail: not a bulk record we render */ }
      }
      setBulkHistory(entries.map((e) => ({ ...e, undone: undoneIds.has(e.auditId) })).slice(0, 10));
    } catch { /* history is a record view; failing to load never blocks bulk */ }
  }, [eventId, guests]);

  useEffect(() => { void loadBulkHistory(); }, [loadBulkHistory]);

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
    const url = params === "" ? window.location.pathname : `${window.location.pathname}?${params}`;
    window.history.replaceState(null, "", url);
  }

  const filteredGuests = useMemo(
    () => filterGuests(guests, filter),
    [guests, filter],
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
      setSelected(new Set());
      await load();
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
      await load();
      await loadBulkHistory();
    } catch {
      setBulkNotice(dict.guestBulkUndoFailed);
    } finally {
      setBulkWorking(false);
    }
  }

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

  return (
    <main className="rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8">
      <HostHeader eyebrow={event?.name ?? dict.nightBeingSet} title={dict.guests} parent={event ? { href: `/events/${eventId}`, label: event.name } : undefined} />
      {isDemo && <DemoBanner eventId={eventId} />}

      {/* UX-C: where this page sits in the journey — guests added
          here get their invitation from Share & print, and their
          replies land back here. One next link, state-aware. */}
      <div data-guests-journey className="card-admin mt-4 p-4">
        <p className="text-sm leading-relaxed">
          {lang === "ar"
            ? guests.length === 0
              ? "أضف ضيوفك هنا أولًا، ثم شارك دعوة كل ضيف من قسم المشاركة والطباعة في صفحة المناسبة — وستصل ردودهم إلى هنا."
              : "ردود ضيوفك تصل إلى هذه الصفحة كما يجيبون. شارك الدعوات أو ذكّر من لم يرد من قسم المشاركة والطباعة في صفحة المناسبة."
            : guests.length === 0
              ? "Add your guests here first, then share each guest's invitation from Share & print on the event page — their replies will land back here."
              : "Your guests' replies land on this page as they answer. Share invitations or remind who has not replied from Share & print on the event page."}
        </p>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link href={`/events/${eventId}#dashboard-share`} className="font-semibold underline">
            {lang === "ar" ? "إلى المشاركة والطباعة" : "Go to Share & print"}
          </Link>
          <Link href={`/events/${eventId}`} className="underline">
            <span aria-hidden="true" className="inline-block rtl:-scale-x-100">←</span> {dict.backToDashboard}
          </Link>
        </p>
      </div>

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
      />

      <GuestListSection
        guests={filteredGuests}
        totalGuests={guests.length}
        filter={filter}
        onFilterChange={changeFilter}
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
        bulkUndoAuditId={bulkUndo?.auditId ?? null}
        bulkUndoSecondsLeft={bulkUndo?.secondsLeft ?? 0}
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
      />
    </main>
  );
}
