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
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import HostHeader from "@/components/HostHeader";
import HostGate from "@/components/dashboard/HostGate";
import { getHostSecret, withHost, hostFetch } from "@/lib/host-client"
import { translateKnownMessage } from "@/lib/i18n-client";
import GuestImportSection, { type GuestImportNotice } from "@/components/guests/GuestImportSection";
import GuestReviewSection from "@/components/guests/GuestReviewSection";
import GuestListSection from "@/components/guests/GuestListSection";
import { parseGuestListExcel, parseGuestListText, type ParsedGuestRow } from "@/lib/shared/parse-guest-list";
import type { Event, GuestView } from "@/lib/types";

export default function GuestManager({ eventId }: { eventId: string }) {
  const { dict } = useLang();
  const [event, setEvent] = useState<Event | null>(null);
  const [guests, setGuests] = useState<GuestView[]>([]);
  // Host access (v1.2 — P0-3): the guests page is host-only. Without a
  // valid secret the API returns no guests, and the gate is shown.
  const [host, setHost] = useState<boolean | null>(null);
  const [hasHostSecret, setHasHostSecret] = useState(false);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<ParsedGuestRow[]>([]);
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
    const parsed = parseGuestListText(text);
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
    // Validate before reading: only Excel/CSV, at most 5 MB.
    const okType =
      /\.(xlsx|xls|csv)$/i.test(file.name) ||
      file.type.includes("spreadsheet") ||
      file.type.includes("csv");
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
      const parsed = await parseGuestListExcel(buffer);
      setRows(parsed);
      setWarnings(
        parsed
          .filter((r) => r.warning)
          .map((r) => `${r.source}: ${translateKnownMessage(r.warning as string, dict)}`),
      );
      setError(null);
    } catch {
      setNotice({
        title: dict.badFileTitle,
        reason: dict.badFileWhy,
        action: dict.badFileNext,
      });
    }
  }

  function updateRow(i: number, patch: Partial<ParsedGuestRow>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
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
        body: JSON.stringify({ rows: valid.map((r) => ({ name: r.name, partySize: r.partySize, group: r.group, phone: r.phone ?? null })) }),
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

  async function undoRemove() {
    if (!removedNotice) return;
    await guestAction(removedNotice.id, "restore");
    setRemovedNotice(null);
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
      <HostHeader eyebrow={event?.name ?? dict.loading} title={dict.guests} />

      <p className="mt-4">
        <Link href={`/events/${eventId}`} className="text-sm underline">
          ← {dict.backToDashboard}
        </Link>
      </p>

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
      />

      <GuestListSection
        guests={guests}
        origin={origin}
        onDownloadCsv={downloadCsv}
        removedNotice={removedNotice}
        onUndoRemove={undoRemove}
        onGuestAction={guestAction}
        removeArmed={removeArmed}
        onSetRemoveArmed={setRemoveArmed}
        onRemoveGuest={removeGuest}
      />
    </main>
  );
}
