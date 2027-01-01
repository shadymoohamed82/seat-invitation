"use client";

/**
 * Door rush surfaces (Wave 4 Slice 4): the walk-in lane, the rush
 * header (inside-now big, arrivals last 10 min, queued count) and
 * the sync reconciliation card. Big targets, minimal taps, honest
 * states — the QR queue never waits behind a walk-in.
 */
import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { formatPartyPeople } from "@/lib/i18n-client";
import type { WalkinPolicy } from "@/lib/shared/door-rush";

export interface SyncReport {
  accepted: number;
  duplicates: number;
  rejected: number;
  conflicts: { guestName: string; enteredAt: string }[];
}

export function RushHeader({
  insideNow, expected, queued, online, rush, onToggleRush,
}: {
  insideNow: number;
  expected: number;
  queued: number;
  online: boolean;
  rush: boolean;
  onToggleRush: () => void;
}) {
  const { dict, lang } = useLang();
  const toCome = Math.max(0, expected - insideNow);
  return (
    <section className="card-live mt-4 p-4" aria-label={dict.rushMode} data-door-counts>
      <p className="text-[20px] font-semibold leading-snug">
        {lang === "ar"
          ? `${formatPartyPeople(insideNow, lang)} دخلوا · ${formatPartyPeople(toCome, lang)} لسه جايين`
          : `${formatPartyPeople(insideNow, lang)} in · ${formatPartyPeople(toCome, lang)} to come`}
      </p>
      {(!online || queued > 0) && (
        <p data-door-offline role="status" className="mt-2 inline-block rounded-full border px-3 py-1 text-sm font-bold" style={{ borderColor: "var(--chrome-warning)", color: "var(--chrome-warning)", backgroundColor: "var(--chrome-warning-bg)" }}>
          {[
            !online && (lang === "ar" ? "لا يوجد إنترنت" : "No internet"),
            queued > 0 && (lang === "ar"
              ? `${queued} عملية هتتزامن بعدين`
              : `${queued} ${queued === 1 ? "scan" : "scans"} will sync later`),
            !online && queued === 0 && (lang === "ar"
              ? "المسح هيتحفظ على الموبايل ده"
              : "scans will be kept on this phone"),
          ].filter(Boolean).join(" · ")}
        </p>
      )}
      <button type="button" onClick={onToggleRush} aria-pressed={rush}
        className="mt-2 flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
        {dict.rushMode}{rush ? " ✓" : ""}
      </button>
    </section>
  );
}

export function SyncReportCard({ report }: { report: SyncReport }) {
  const { dict, lang } = useLang();
  if (report.accepted + report.duplicates + report.rejected === 0) return null;
  return (
    <section className="mt-4 rounded-2xl border p-4 text-sm" role="status"
      aria-label={dict.rushSyncDone}>
      <p className="font-bold">{dict.rushSyncDone} · <span dir="ltr">{report.accepted}</span></p>
      {report.duplicates > 0 && (
        <p className="mt-1">
          <span dir="ltr">{report.duplicates}</span> {dict.rushSyncDuplicates}
          {report.conflicts.map((c) => (
            <span key={c.guestName + c.enteredAt} className="block opacity-80">
              {c.guestName} · {new Date(c.enteredAt).toLocaleTimeString(lang === "ar" ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" })}
            </span>
          ))}
        </p>
      )}
      {report.rejected > 0 && (
        <p className="mt-1"><span dir="ltr">{report.rejected}</span> {dict.rushSyncRejected}</p>
      )}
    </section>
  );
}

export function WalkInLane({
  policy, onRecord, hallSections = null, doorSection = null,
}: {
  policy: WalkinPolicy;
  onRecord: (name: string, partySize: number, sectionId?: "men" | "women") => Promise<string>;
  /** E11: separated halls (names only) + this gate's lane as the
   * default choice — the door can still pick the other hall for a
   * walk-in who arrived at the wrong gate, never guessed. */
  hallSections?: { id: "men" | "women"; labelEn: string; labelAr: string }[] | null;
  doorSection?: "men" | "women" | null;
}) {
  const { dict, lang } = useLang();
  const [sectionId, setSectionId] = useState<"men" | "women" | null>(doorSection);
  // The gate lane is chosen in the lane picker, often AFTER this
  // lane mounts — follow it, or the walk-in defaults to no hall /
  // the wrong hall and costs an extra correction tap in the rush.
  // A manual pick for one walk-in still stands until the gate
  // lane itself changes.
  useEffect(() => {
    setSectionId(doorSection);
  }, [doorSection]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [party, setParty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  if (policy === "closed" && !open) {
    // Cohesion22: walk-in is a quiet door, not a card competing
    // with the scanner (choice diet — scan is the distinct step).
    return (
      <section className="mt-2 text-center">
        <button type="button" onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center px-3 text-sm font-semibold underline underline-offset-4">
          {dict.rushWalkIn}
        </button>
        <p className="text-sm chrome-ink-2">{dict.rushWalkInClosed}</p>
      </section>
    );
  }
  async function submit() {
    if (!name.trim() || busy) return;
    if (hallSections && !sectionId) { setMessage(dict.sepHallsChoose); return; }
    setBusy(true);
    try {
      setMessage(await onRecord(name.trim(), party, sectionId ?? undefined));
      setName(""); setParty(1);
    } finally { setBusy(false); }
  }
  return (
    <section className={open ? "mt-4 rounded-2xl border p-4" : "mt-2 text-center"} aria-label={dict.rushWalkIn}>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center px-3 text-sm font-semibold underline underline-offset-4">
          {dict.rushWalkIn}
        </button>
      ) : (
        <>
          <h2 className="text-xl font-extrabold tracking-tight">{dict.rushWalkInTitle}</h2>
          <label className="mt-3 block text-sm font-semibold">
            {dict.rushWalkInName}
            <input value={name} onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void submit(); }}
              autoComplete="off"
              className="mt-1 min-h-12 w-full rounded-xl border px-4 py-3 text-base" />
          </label>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-sm font-semibold">{dict.rushWalkInParty}</span>
            <span className="flex items-center gap-3">
              <button type="button" aria-label={dict.stepperFewer} onClick={() => setParty(Math.max(1, party - 1))}
                className="h-12 w-12 rounded-full border-2 text-xl font-bold">−</button>
              <strong dir="ltr" className="text-xl">{party}</strong>
              <button type="button" aria-label={dict.stepperMore} onClick={() => setParty(Math.min(20, party + 1))}
                className="h-12 w-12 rounded-full border-2 text-xl font-bold">+</button>
            </span>
          </div>
          <p className="mt-1 text-sm font-semibold" aria-live="polite">{formatPartyPeople(party, lang)}</p>
          {hallSections && (
            <fieldset className="mt-3">
              <legend className="text-sm font-semibold">{dict.sepHallsChoose}</legend>
              <div className="mt-2 flex gap-2">
                {hallSections.map((s) => (
                  <button key={s.id} type="button" aria-pressed={sectionId === s.id}
                    onClick={() => setSectionId(s.id)}
                    className={sectionId === s.id ? "min-h-12 flex-1 rounded-full bg-[var(--chrome-ink)] px-4 py-2.5 text-sm font-bold text-[var(--chrome-bg)]" : "min-h-12 flex-1 rounded-full border-2 px-4 py-2.5 text-sm font-semibold"}>
                    {lang === "ar" ? s.labelAr : s.labelEn}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <button type="button" onClick={submit} disabled={busy || !name.trim() || (!!hallSections && !sectionId)}
            className="mt-4 min-h-14 w-full rounded-full border-2 px-6 py-3 text-base font-bold disabled:opacity-50">
            {dict.rushWalkInRecord}
          </button>
        </>
      )}
      {message && <p className="mt-3 text-sm font-semibold" role="status">{message}</p>}
    </section>
  );
}
