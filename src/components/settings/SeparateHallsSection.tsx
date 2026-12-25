"use client";

/**
 * E11 — separated halls in Settings: one hall (default) or two
 * halls for men and women, each with its own name, reception time,
 * entrance and note. Fields edit the CURRENT language only; the
 * other language's text is preserved untouched (language purity —
 * an Arabic hall name is never overwritten from the English UI).
 * Turning it on starts from the persona-true defaults (women's
 * privacy note prefilled); guests/tables are then assigned from
 * the dashboard. Nothing is sent to guests automatically.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import { LoadFailedNotice, Skeleton } from "@/components/ui";
import { defaultHallSections, sectionCounts, type HallSection, type HallSectionId } from "@/lib/shared/hall-sections";
import { phasePollBaseMs, startPoller } from "@/lib/shared/poll-schedule";

/**
 * The hallSections value renders from props — SettingsForm owns
 * that load and its failure notice, so this section can never
 * silently disappear (Inventory32 pattern). Only the assignment
 * list (guests/tables) self-fetches: it must be fresh after a
 * save turns halls on, including guests added since the Night
 * room mounted, which the parent's mount-time snapshot cannot
 * promise (and a parent reload would clobber unsaved Night
 * edits). Its states stay honest: pending is a skeleton, never
 * zero counts; a failed reload keeps the known list under the
 * notice; editing never refetches — a completed save does, and
 * so does the freshness pair below (hidden rooms stay mounted,
 * so without it arrivals/guests changed elsewhere never landed
 * while Night stayed open). Every landed reload also prunes the
 * selected set to guests still listed: a deleted guest must not
 * linger as an invisible selected count or a ghost bulk id.
 */
export default function SeparateHallsSection({
  eventId,
  initialValue,
}: {
  eventId: string;
  initialValue: HallSection[] | null;
}) {
  const { dict, lang } = useLang();
  const [value, setValue] = useState<HallSection[] | null>(initialValue);
  const [savedValue, setSavedValue] = useState<string>(JSON.stringify(initialValue));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(false);
  // Reload trigger: a completed save, not the `saved` boolean —
  // keying on that refetched on the first keystroke after saving.
  const [saveCount, setSaveCount] = useState(0);
  const onChange = (next: HallSection[] | null) => { setValue(next); setSaved(false); setError(false); };
  const changed = JSON.stringify(value) !== savedValue;
  async function save() {
    if (!changed || saving) return;
    setSaving(true); setSaved(false); setError(false);
    try {
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hallSections: value }),
      });
      const data = await res.json().catch(() => null) as { event?: unknown } | null;
      if (!res.ok || !data?.event || typeof data.event !== "object") {
        throw new Error(`save failed: ${res.status}`);
      }
      setSavedValue(JSON.stringify(value)); setSaved(true);
      setSaveCount((c) => c + 1);
    } catch { setError(true); } finally { setSaving(false); }
  }
  const ar = lang === "ar";
  // Assignment lists (guests + tables) once halls are saved on.
  const [guests, setGuests] = useState<{ id: string; name: string; sectionId: HallSectionId | null; status: string; partySize: number }[]>([]);
  const [tables, setTables] = useState<{ id: string; label: string; sectionId: HallSectionId | null }[]>([]);
  const savedOn = savedValue !== "null";
  const [loadFailed, setLoadFailed] = useState(false);
  // Has an assignment load ever landed? Until one does, the empty
  // initial list must not render as zero counts / no guests.
  const [assignmentsLoaded, setAssignmentsLoaded] = useState(false);
  const [loadBusy, setLoadBusy] = useState(false);
  // Event start from the assignment payload (event.date rides the
  // same GET) — the poll's phase clock below. Null until a load
  // lands (or if the payload carries none): unknown fails fast.
  const [eventDate, setEventDate] = useState<string | null>(null);
  const loadSeq = useRef(0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // Bumped by every successful assign: a reload that started
  // before the assign may carry the pre-assign list, and landing
  // it would silently revert the organizer's tap.
  const mutationSeq = useRef(0);
  // A failed assignment load is not "no guests, zero counts":
  // say so with retry instead of presenting the empty lie.
  // Resolves whether fresh assignments landed (the poller backs
  // off and retries on false; a superseded load resolves true —
  // the newer load owns the state).
  const loadAssignments = useCallback(async (): Promise<boolean> => {
    const seq = ++loadSeq.current;
    const mutationsAtStart = mutationSeq.current;
    setLoadBusy(true);
    try {
      const res = await hostFetch(`/api/events/${eventId}`, eventId, { cache: "no-store" });
      if (!res.ok) throw new Error("assignments load failed");
      const data: unknown = await res.json();
      const rowOk = (r: unknown, nameKey: string) =>
        !!r && typeof r === "object" &&
        typeof (r as Record<string, unknown>).id === "string" &&
        typeof (r as Record<string, unknown>)[nameKey] === "string";
      if (!data || typeof data !== "object" ||
          !Array.isArray((data as { guests?: unknown }).guests) ||
          !Array.isArray((data as { tables?: unknown }).tables) ||
          !(data as { guests: unknown[] }).guests.every((g) => rowOk(g, "name")) ||
          !(data as { tables: unknown[] }).tables.every((t) => rowOk(t, "label"))) {
        throw new Error("assignments load shape");
      }
      if (loadSeq.current !== seq) return true;
      if (mutationSeq.current !== mutationsAtStart) {
        // An assign landed while this load was in flight: its
        // list may predate the assign. Discard and re-read once
        // so neither the assign nor anything else it carried
        // (an arrival in the same window) is lost.
        return loadAssignments();
      }
      const nextGuests = (data as { guests: typeof guests }).guests;
      const landedDate = (data as { event?: { date?: unknown } }).event?.date;
      if (typeof landedDate === "string") {
        setEventDate((prev) => (prev === landedDate ? prev : landedDate));
      }
      setGuests(nextGuests);
      setTables((data as { tables: typeof tables }).tables);
      const listed = new Set(nextGuests.map((g) => g.id));
      setSelected((prev) =>
        [...prev].every((id) => listed.has(id))
          ? prev
          : new Set([...prev].filter((id) => listed.has(id))),
      );
      setAssignmentsLoaded(true);
      setLoadFailed(false);
      return true;
    } catch {
      if (loadSeq.current === seq) setLoadFailed(true);
      return false;
    } finally {
      if (loadSeq.current === seq) setLoadBusy(false);
    }
  }, [eventId]);
  useEffect(() => {
    if (!savedOn) return;
    void loadAssignments();
    return () => { loadSeq.current += 1; };
  }, [savedOn, saveCount, loadAssignments]);
  // Freshness while Night stays open — the house pair, no new
  // layer: the dashboard's version-gated poll (useDashboard:
  // startPoller 3 s, hidden tabs skip, full payload only when
  // the fingerprint moves — arrivals, RSVPs, guest add/delete
  // all move it) plus the door's focus refetch (door-view),
  // because the fingerprint carries no sectionId/partySize/table
  // edits: those made elsewhere land when the organizer returns
  // to this window. Cadence stays 3 s (urgent): the 30 s far
  // phase exists for 300 guest invitation tabs, and section
  // reception times are not the event date — one organizer tab
  // polls like the dashboard it sits in. Only the stop is
  // phase-aware (Inventory40, door pattern Inventory39): 12 h
  // after the event start (event.date from the assignment
  // payload, never a section time) the version poll ends, so a
  // Night tab left open on a finished event stops paying
  // 1200 requests/hour. The focus refetch stays — returning to
  // the window loads once, and a reschedule landed elsewhere
  // updates eventDate and restarts the poller. Unknown date
  // fails fast at 3 s. A failed tick is honest stale: the
  // known list stays under the load-failed notice, the baseline
  // does not advance past a change whose reload failed, and
  // startPoller backs off. Halls off = no poller, no listener.
  const versionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!savedOn) return;
    const tick = async (): Promise<boolean> => {
      if (document.hidden) return true;
      try {
        const res = await hostFetch(`/api/events/${eventId}/version`, eventId, { cache: "no-store" });
        if (!res.ok) throw new Error("version load failed");
        const data: unknown = await res.json();
        const version = (data as { version?: unknown } | null)?.version;
        if (typeof version !== "string") throw new Error("version load shape");
        if (versionRef.current === null) {
          versionRef.current = version;
          return true;
        }
        if (version === versionRef.current) return true;
        const loaded = await loadAssignments();
        if (loaded) versionRef.current = version;
        return loaded;
      } catch {
        setLoadFailed(true);
        return false;
      }
    };
    const poller = startPoller(tick, {
      baseMs: () => phasePollBaseMs(eventDate, Date.now(), true),
    });
    const onFocus = () => { void loadAssignments(); };
    window.addEventListener("focus", onFocus);
    return () => {
      poller.stop();
      window.removeEventListener("focus", onFocus);
    };
  }, [savedOn, eventId, loadAssignments, eventDate]);
  const [bulkBusy, setBulkBusy] = useState(false);
  async function assignBulk(sectionId: HallSectionId | null) {
    if (selected.size === 0 || bulkBusy) return;
    setBulkBusy(true); setError(false);
    try {
      const res = await hostFetch(`/api/events/${eventId}/sections`, eventId, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestIds: [...selected], sectionId }),
      });
      const data = await res.json().catch(() => null) as
        { assigned?: unknown; count?: unknown } | null;
      if (!res.ok || data?.assigned !== true || typeof data.count !== "number") {
        // Selection preserved for the retry; nobody silently moved.
        throw new Error(`bulk failed: ${res.status}`);
      }
      mutationSeq.current += 1;
      setGuests((gs) => gs.map((g) => (selected.has(g.id) ? { ...g, sectionId } : g)));
      setSelected(new Set());
    } catch { setError(true); } finally { setBulkBusy(false); }
  }
  async function assign(kind: "guestId" | "tableId", id: string, sectionId: HallSectionId | null) {
    let res: Response;
    try {
      res = await hostFetch(`/api/events/${eventId}/sections`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [kind]: id, sectionId }),
      });
    } catch { setError(true); return; }
    const data = await res.json().catch(() => null) as
      { assigned?: unknown } | null;
    if (!res.ok || data?.assigned !== true) { setError(true); return; }
    mutationSeq.current += 1;
    if (kind === "guestId") setGuests((gs) => gs.map((g) => (g.id === id ? { ...g, sectionId } : g)));
    else setTables((ts) => ts.map((tb) => (tb.id === id ? { ...tb, sectionId } : tb)));
  }
  const counts = sectionCounts(guests);
  const assignRow = (kind: "guestId" | "tableId", id: string, name: string, current: HallSectionId | null) => (
    <span className="flex items-center justify-between gap-2 py-1 text-sm">
      <span className="min-w-0 truncate"><bdi>{name}</bdi></span>
      <select aria-label={name} value={current ?? ""} className="rounded-lg border p-1"
        style={{ borderColor: "var(--chrome-line)" }}
        onChange={(e) => void assign(kind, id, (e.target.value || null) as HallSectionId | null)}>
        <option value="">{dict.sepHallsUnassigned}</option>
        {value?.map((s) => <option key={s.id} value={s.id}>{ar ? s.labelAr : s.labelEn}</option>)}
      </select>
    </span>
  );
  const field = (
    section: HallSection,
    key: "label" | "gate" | "note",
    label: string,
  ) => {
    const prop = `${key}${ar ? "Ar" : "En"}` as keyof HallSection;
    return (
      <label className="block text-sm">
        <span className="chrome-ink-2">{label}</span>
        <input
          className="mt-1 w-full rounded-xl border p-2"
          style={{ borderColor: "var(--chrome-line)" }}
          value={String(section[prop] ?? "")}
          onChange={(e) =>
            onChange(value!.map((s) => (s.id === section.id ? { ...s, [prop]: e.target.value } : s)))
          }
        />
      </label>
    );
  };
  return (
    <section className="chrome-card mt-4 p-5" aria-label={dict.sepHallsTitle}>
      <span className="eyebrow chrome-ink-2">{dict.sepHallsTitle}</span>
      <span className="mt-1 block text-xs chrome-ink-3">{dict.sepHallsHelp}</span>
      <div className="mt-2 space-y-2">
        {([null, "on"] as const).map((choice) => (
          <label key={choice ?? "off"} className="flex items-start gap-2 rounded-xl border p-3" style={{ borderColor: "var(--chrome-line)" }}>
            <input
              type="radio"
              name="separate-halls"
              checked={choice === null ? value === null : value !== null}
              onChange={() => onChange(choice === null ? null : (value ?? defaultHallSections()))}
              className="mt-1"
            />
            <span className="font-semibold">{choice === null ? dict.sepHallsOff : dict.sepHallsOn}</span>
          </label>
        ))}
      </div>
      {value?.map((section) => (
        <fieldset key={section.id} className="mt-3 space-y-2 rounded-xl border p-3" style={{ borderColor: "var(--chrome-line)" }}>
          <legend className="px-1 font-semibold">{ar ? section.labelAr : section.labelEn}</legend>
          {field(section, "label", dict.sepHallsName)}
          <label className="block text-sm">
            <span className="chrome-ink-2">{dict.sepHallsTime}</span>
            <input
              type="datetime-local"
              className="mt-1 w-full rounded-xl border p-2"
              style={{ borderColor: "var(--chrome-line)" }}
              value={section.startsAt ? section.startsAt.slice(0, 16) : ""}
              onChange={(e) =>
                onChange(value.map((s) => (s.id === section.id ? { ...s, startsAt: e.target.value || null } : s)))
              }
            />
          </label>
          {field(section, "gate", dict.sepHallsGate)}
          {field(section, "note", dict.sepHallsNote)}
        </fieldset>
      ))}
      {savedOn && value && loadFailed && (
        <LoadFailedNotice onRetry={() => void loadAssignments()} retryBusy={loadBusy} />
      )}
      {savedOn && value && !assignmentsLoaded && !loadFailed && (
        <div className="mt-4" aria-busy="true">
          <Skeleton className="h-14 w-full rounded-2xl" />
        </div>
      )}
      {savedOn && value && assignmentsLoaded && (
        <div className="mt-4 space-y-3" aria-busy={loadBusy}>
          {/* Labelled counts, never a bare 2/10 the host must decode;
              guests with no hall yet are named, not folded away. */}
          <p className="text-sm chrome-ink-2">
            {value.map((s) => `${ar ? s.labelAr : s.labelEn}: ${dict.arrived} ${counts[s.id].arrivedSeats} · ${dict.confirmed} ${counts[s.id].confirmedSeats}`).join(" — ")}
            {counts.unassigned.guests > 0 &&
              ` — ${dict.sepHallsNoHall}: ${counts.unassigned.guests}`}
          </p>
          {guests.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{dict.sepHallsAssignSelected}</span>
              <span className="text-sm chrome-ink-2">{dict.guestSelectedCount.replace("{n}", String(selected.size))}</span>
              {value.map((s) => (
                <button key={s.id} type="button" disabled={selected.size === 0 || bulkBusy}
                  onClick={() => void assignBulk(s.id)}
                  className="min-h-11 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"
                  style={{ borderColor: "var(--chrome-line)" }}>
                  {ar ? s.labelAr : s.labelEn}
                </button>
              ))}
              <button type="button" disabled={selected.size === 0 || bulkBusy}
                onClick={() => void assignBulk(null)}
                className="min-h-11 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"
                style={{ borderColor: "var(--chrome-line)" }}>
                {dict.sepHallsNoHall}
              </button>
            </div>
          )}
          <ul>{guests.map((g) => (
            <li key={g.id} className="flex items-center gap-2">
              <input type="checkbox" aria-label={g.name} checked={selected.has(g.id)}
                onChange={(e) => setSelected((prev) => {
                  const next = new Set(prev);
                  if (e.target.checked) next.add(g.id); else next.delete(g.id);
                  return next;
                })} />
              <span className="min-w-0 flex-1">{assignRow("guestId", g.id, g.name, g.sectionId)}</span>
            </li>
          ))}</ul>
          <ul>{tables.map((tb) => <li key={tb.id}>{assignRow("tableId", tb.id, tb.label, tb.sectionId)}</li>)}</ul>
        </div>
      )}
      <button type="button" onClick={save} disabled={!changed || saving} aria-busy={saving}
        className="chrome-accent-solid mt-4 min-h-11 rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50">
        {dict.save}
      </button>
      {saved && <span className="ms-3 text-sm chrome-ink-2">{dict.rushSaved}</span>}
      {error && <span className="ms-3 text-sm">{dict.errorTitle}</span>}
    </section>
  );
}
