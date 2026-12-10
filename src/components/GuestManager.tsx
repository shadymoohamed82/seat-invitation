"use client";

/**
 * Guest import + management.
 * Paste messy text or upload Excel → deterministic parse → review screen
 * (edit names/seat counts, drop rows) → save. Every saved guest gets a
 * private token link and an entry code. General-link guests appear here
 * for approve/remove.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton, ErrorNotice, PendingSpinner, SansDigits } from "@/components/ui";
import SampleBadge from "@/components/SampleBadge";
import HostHeader from "@/components/HostHeader";
import HostGate from "@/components/dashboard/HostGate";
import { getHostSecret, withHost, hostFetch } from "@/lib/host-client"
import { countSeats, guestStatusLabel, seatDisplayLabel, translateKnownMessage } from "@/lib/i18n-client";
import { parseGuestListExcel, parseGuestListText, type ParsedGuestRow } from "@/lib/parse-guest-list";
import type { Event, GuestView } from "@/lib/types";

export default function GuestManager({ eventId }: { eventId: string }) {
  const { dict, lang } = useLang();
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
  const [notice, setNotice] = useState<{
    title: string;
    reason?: string;
    action?: string;
  } | null>(null);
  // Rows the server refused, with the reason for each — nothing is
  // silently dropped.
  const [skipped, setSkipped] = useState<{ name: string; reason: string }[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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
    <main className="rise mx-auto max-w-3xl px-4 pb-16 pt-8">
      <HostHeader eyebrow={event?.name ?? dict.loading} title={dict.guests} />

      <p className="mt-4">
        <Link href={`/events/${eventId}`} className="text-sm underline">
          ← {dict.backToDashboard}
        </Link>
      </p>

      {/* Import */}
      <section className="mt-6 rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
        <h2 className="font-serif text-2xl font-semibold">{dict.importGuests}</h2>
        {notice && (
          <ErrorNotice
            title={notice.title}
            reason={notice.reason}
            action={notice.action}
            onDismiss={() => setNotice(null)}
          />
        )}
        {fileName && (
          <p className="mt-2 text-xs opacity-70">
            {dict.file}: {fileName}
          </p>
        )}
        {skipped.length > 0 && (
          <div className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 p-4">
            <p className="text-sm font-semibold">
              {skipped.length} {skipped.length === 1 ? dict.skippedRowOne : dict.skippedRows}
            </p>
            <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
              {skipped.map((row, i) => (
                <li key={i}>
                  <span className="font-semibold">{row.name || "—"}</span> —{" "}
                  {translateKnownMessage(row.reason, dict)}
                </li>
              ))}
            </ul>
          </div>
        )}
        <label className="mt-4 block">
          <span className="text-sm font-semibold">{dict.pasteList}</span>
          {/* The help text wraps in full (v1.2 — P1-2): it used to be cut
              off mid-sentence, so the host never saw the format. */}
          <span className="mt-1 block text-xs leading-relaxed opacity-70">
            {dict.pasteHint}
          </span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            dir="auto"
            placeholder={dict.pastePlaceholder}
            className="mt-2 w-full rounded-xl border bg-white px-4 py-3"
            style={{ borderColor: "#C9A22766" }}
          />
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={review}
            className="btn-gold rounded-full px-5 py-2.5 text-sm font-bold"
          >
            {dict.parse}
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="rounded-full border px-5 py-2.5 text-sm font-semibold"
            style={{ borderColor: "#C9A22788" }}
          >
            {dict.uploadExcel}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => onExcel(e.target.files?.[0])}
          />
        </div>
        {warnings.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-amber-800">
            {warnings.map((w, i) => (
              <li key={i}>⚠ {w}</li>
            ))}
          </ul>
        )}
      </section>

      {/* Review */}
      {rows.length > 0 && (
        <section className="mt-6 rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
          {/* v2.4 (item 7): counts ride in a sans span — in the serif
              heading, "(0)" read as "(o)". */}
          <h2 className="font-serif text-2xl font-semibold">
            {dict.reviewTitle}{" "}
            <span className="font-sans tabular-nums">({rows.length})</span>
          </h2>
          {/* v2.6 (P2-2): the summary line forces the eye to the
              skipped rows before saving — no host saves a list
              believing 120 imported when 8 were skipped. */}
          <p className="mt-2 text-sm font-semibold">
            {dict.importSummary
              .replace("{total}", String(rows.length))
              .replace("{saved}", String(validCount))
              .replace("{skipped}", String(skippedCount))
              .replace("{duplicates}", String(rows.filter((r) => (r.warning ?? "").includes("more than once")).length))}
          </p>
          {skippedCount > 0 && (
            <p className="mt-1 text-sm">
              <a href="#skipped-rows" className="font-semibold underline">
                {dict.importSummaryAnchor}
              </a>
            </p>
          )}
          <ul className="mt-3 space-y-2">
            {rows.map((row, i) => (
              <li
                key={i}
                id={!row.name.trim() && i === rows.findIndex((r) => !r.name.trim()) ? "skipped-rows" : undefined}
                className="rounded-xl bg-black/5 p-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={row.name}
                    onChange={(e) => updateRow(i, { name: e.target.value })}
                    dir="auto"
                    className="min-w-0 flex-1 rounded-lg border bg-white px-2 py-1.5"
                    style={{ borderColor: "#C9A22766" }}
                  />
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={row.partySize}
                    onChange={(e) => updateRow(i, { partySize: Number(e.target.value) || 1 })}
                    className="w-16 rounded-lg border bg-white px-2 py-1.5 text-center"
                    style={{ borderColor: "#C9A22766" }}
                    aria-label={dict.partySize}
                  />
                  {/* v2.5 (A13/B): phone + group are editable on the
                      review screen, not silently dropped. */}
                  <input
                    value={row.phone ?? ""}
                    onChange={(e) => updateRow(i, { phone: e.target.value || null })}
                    placeholder={dict.phoneLabel}
                    dir="ltr"
                    className="w-32 rounded-lg border bg-white px-2 py-1.5"
                    style={{ borderColor: "#C9A22766" }}
                    aria-label={dict.phoneLabel}
                  />
                  <input
                    value={row.group ?? ""}
                    onChange={(e) => updateRow(i, { group: e.target.value || null })}
                    placeholder={dict.groupLabel}
                    dir="auto"
                    className="w-24 rounded-lg border bg-white px-2 py-1.5"
                    style={{ borderColor: "#C9A22766" }}
                    aria-label={dict.groupLabel}
                  />
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.filter((_, idx) => idx !== i))}
                    className="rounded-full px-2 py-1 text-sm font-bold text-red-800"
                    aria-label={dict.remove}
                  >
                    ✕
                  </button>
                </div>
                {row.warning && (
                  <p className="mt-1 text-xs text-amber-800">
                    ⚠ {translateKnownMessage(row.warning, dict)} <span className="opacity-70">({row.source})</span>
                  </p>
                )}
              </li>
            ))}
          </ul>
          {error && (
            <ErrorNotice
              title={dict.errorTitle}
              reason={error}
              action={dict.errorNext}
              onDismiss={() => setError(null)}
            />
          )}
          <button
            type="button"
            onClick={save}
            disabled={saving || validCount === 0}
            aria-busy={saving}
            className={`btn-gold mt-4 w-full rounded-full px-5 py-3 text-sm font-bold ${saving ? "btn-shimmer" : "disabled:opacity-50"}`}
          >
            {saving ? (
              <span className="inline-flex items-center justify-center gap-2">
                <PendingSpinner />
                {dict.pendingSavingGuests} ({validCount})
              </span>
            ) : (
              `${dict.saveGuests} (${validCount})`
            )}
          </button>
          {skippedCount > 0 && (
            <p className="mt-2 text-center text-xs text-amber-800">
              {skippedCount} {skippedCount === 1 ? dict.lineSkippedOne : dict.linesSkipped}
            </p>
          )}
        </section>
      )}

      {/* Guest list */}
      <section className="mt-6 rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-2xl font-semibold">
            {dict.guests}{" "}
            <span className="font-sans tabular-nums">({guests.length})</span>
          </h2>
          {/* v2.5 (A13): CSV export of the guest list / attendance. */}
          <button
            type="button"
            onClick={downloadCsv}
            disabled={guests.length === 0}
            className="rounded-full border px-4 py-2 text-xs font-semibold disabled:opacity-40"
            style={{ borderColor: "#C9A22788" }}
          >
            {dict.csvExport}
          </button>
        </div>
        {/* Door mode (design §5): how the night actually ran — one
            line, only the methods that happened (a night with 40
            host-confirmed entries tells the host the door team was
            guessing; a night with none shows nothing extra). Guests
            who entered before the method column existed show no tag
            and are not counted — unknown is unknown, never guessed. */}
        {(() => {
          const counts = { qr: 0, code: 0, name: 0, host: 0 };
          for (const g of guests) {
            if (g.status !== "ARRIVED") continue;
            if (g.checkinMethod === "qr") counts.qr++;
            else if (g.checkinMethod === "typed-code") counts.code++;
            else if (g.checkinMethod === "manual-name") counts.name++;
            else if (g.checkinMethod === "manual-host-confirmed") counts.host++;
          }
          const parts: string[] = [];
          if (counts.qr > 0) parts.push(dict.doorBreakdownQr.replace("{n}", String(counts.qr)));
          if (counts.code > 0) parts.push(dict.doorBreakdownCode.replace("{n}", String(counts.code)));
          if (counts.name > 0) parts.push(dict.doorBreakdownName.replace("{n}", String(counts.name)));
          if (counts.host > 0) parts.push(dict.doorBreakdownHost.replace("{n}", String(counts.host)));
          if (parts.length === 0) return null;
          return <p className="mt-2 text-sm opacity-80">{parts.join(" · ")}</p>;
        })()}
        {removedNotice && (
          <p className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
            <span>{dict.guestRemovedNotice.replace("{name}", removedNotice.name)}</span>
            <button
              type="button"
              onClick={undoRemove}
              className="rounded-full border px-3 py-1 text-xs font-bold"
            >
              {dict.guestRemovedUndo}
            </button>
          </p>
        )}
        {guests.length === 0 ? (
          <p className="mt-2 text-sm opacity-70">{dict.noGuestsYet}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {guests.map((g) => (
              <li key={g.id} className="rounded-xl bg-black/5 p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    <strong>{g.name}</strong>
                    {/* Living Demo (D-LD2): every sample row is
                        labelled, on this list as on every other. */}
                    {g.isSample && <SampleBadge />}
                    <span className="opacity-70"> · {countSeats(g.partySize, lang)}</span>
                    {g.group && (
                      <span className="ms-2 rounded-full border px-2 py-0.5 text-xs" style={{ borderColor: "#C9A22766" }}>
                        {g.group}
                      </span>
                    )}
                    {g.accessRequest && (
                      <span className="ms-2 rounded-full border px-2 py-0.5 text-xs font-semibold" style={{ borderColor: "#C9A227" }}>
                        {g.accessRequest === "step-free" ? dict.accessStepFree : dict.accessEntrance}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold">
                      {guestStatusLabel(g.status, dict)}
                    </span>
                    {/* Door mode (design §5): how THIS guest entered —
                        one word next to their status, only for guests
                        who arrived with a recorded method. */}
                    {g.status === "ARRIVED" && g.checkinMethod && (
                      <span
                        className="rounded-full border px-2 py-0.5 text-xs font-semibold"
                        style={{ borderColor: "#C9A22766" }}
                      >
                        {g.checkinMethod === "qr"
                          ? dict.doorMethodQr
                          : g.checkinMethod === "typed-code"
                            ? dict.doorMethodCode
                            : g.checkinMethod === "manual-name"
                              ? dict.doorMethodName
                              : dict.doorMethodHost}
                      </span>
                    )}
                  </span>
                </div>
                {/* v2.5 (B): seat labels are LTR codes — isolated in
                    their own line, so "2 المقاعدT-03 · 2, T-03 · 1"
                    can never stick together and flip again. */}
                {g.seats.length > 0 && (
                  <p dir="ltr" className="mt-1 text-start">
                    {g.seats
                      .map((s) => seatDisplayLabel(s.tableKind, s.tableLabel, s.seatLabel, dict))
                      .join(", ")}
                  </p>
                )}
                {/* v2.5 (A4): the guest's note and their answers to the
                    host's custom questions — the host sees them here. */}
                {g.note && (
                  <p className="mt-1 opacity-80">
                    <span className="font-semibold">{dict.guestNote}: </span>
                    {g.note}
                  </p>
                )}
                {g.answers && Object.keys(g.answers).length > 0 && (
                  <div className="mt-1 opacity-80">
                    <span className="font-semibold">{dict.guestAnswers}: </span>
                    {Object.entries(g.answers).map(([q, a]) => (
                      <span key={q} className="me-3">
                        {q} — {a}
                      </span>
                    ))}
                  </div>
                )}
                {/* v2.5 (A13/A14): the phone, editable in place — it
                    feeds the WhatsApp invite. */}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1 text-xs opacity-70">
                    {dict.phoneLabel}
                    <input
                      defaultValue={g.phone ?? ""}
                      onBlur={(e) => {
                        const value = e.target.value.trim();
                        if (value !== (g.phone ?? "")) {
                          void guestAction(g.id, "set-phone", { phone: value || null });
                        }
                      }}
                      placeholder={dict.phonePlaceholder}
                      dir="ltr"
                      className="w-40 rounded-lg border bg-white px-2 py-1 text-xs"
                      style={{ borderColor: "#C9A22766" }}
                    />
                  </label>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {/* Living Demo (D-LD6): a sample guest has no
                      invite link to copy — visitors join through the
                      general link as themselves. The entry code stays
                      visible (it is what lets a visitor play with
                      check-in as the sample). */}
                  {g.token && !g.isSample && (
                    <CopyButton
                      text={`${origin}/invite/${g.token}`}
                      label={dict.copyLink}
                    />
                  )}
                  {g.entryCode && (
                    <code className="rounded bg-white px-2 py-1 text-xs" dir="ltr">
                      {g.entryCode}
                    </code>
                  )}
                  {g.source === "general" && !g.approved && (
                    <button
                      type="button"
                      onClick={() => guestAction(g.id, "approve")}
                      className="rounded-full px-3 py-1.5 text-xs font-bold"
                      style={{ background: "#C9A227", color: "#2A1D13" }}
                    >
                      {dict.approve}
                    </button>
                  )}
                  {removeArmed === g.id ? (
                    <span className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-red-800">
                        {dict.removeGuestConfirm.replace("{name}", g.name)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeGuest(g.id, g.name)}
                        className="rounded-full border px-3 py-1.5 text-xs font-bold text-red-800"
                        style={{ borderColor: "#B3261E88" }}
                      >
                        {dict.remove}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRemoveArmed(null)}
                        className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                        style={{ borderColor: "#C9A22788" }}
                      >
                        {dict.cancel}
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => removeGuest(g.id, g.name)}
                      className="rounded-full border px-3 py-1.5 text-xs font-semibold text-red-800"
                      style={{ borderColor: "#C9A22788" }}
                    >
                      {dict.remove}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
