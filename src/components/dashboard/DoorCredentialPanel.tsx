"use client";
/**
 * Door team credential + PIN (P3) — lives in the Night room and
 * nowhere else. Issue/revoke use the same door-credential route;
 * the PIN saves through the same settings PATCH (host-only guard
 * server-side). Settings now points here instead of duplicating.
 * Manual only: the link is copied by the host, never sent.
 * Design41 S4: sits in reach under the readiness verdict; its
 * create action is secondary — Open the door is Night's one gold.
 */
import { useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton, ErrorNotice } from "@/components/ui";
import { noticeForCode, type ErrorNoticePayload } from "@/lib/error-ui";
import { hostFetch } from "@/lib/host-client";
import { normaliseAllDigits } from "@/lib/shared/input-normalize";

const COPY = {
  title: { en: "Door team access", ar: "دخول فريق الباب" },
  why: {
    en: "Give this link to your door team for the night. Revoking ends it at once.",
    ar: "أعطوا هذا الرابط لفريق الباب لليلة المناسبة. الإلغاء ينهيه فورًا.",
  },
  create: { en: "Create door link", ar: "إنشاء رابط الباب" },
  revoke: { en: "Revoke", ar: "إلغاء" },
  savePin: { en: "Save PIN", ar: "حفظ الرقم السري" },
  clearPin: { en: "Remove PIN", ar: "إزالة الرقم السري" },
  saved: { en: "Saved.", ar: "تم الحفظ." },
  rotate: {
    en: "Create a new link — the one above stops working",
    ar: "إنشاء رابط جديد — الرابط اللي فوق هيوقف",
  },
  rotateConfirm: {
    en: "Tap again to replace the door link",
    ar: "اضغطوا تاني لاستبدال رابط الباب",
  },
} as const;

export default function DoorCredentialPanel({ eventId, pinSet = false }: {
  eventId: string;
  /** Server truth: a PIN exists. Clear is offered only then —
   * clearing nothing and claiming "Saved" was a dead control. */
  pinSet?: boolean;
}) {
  const { dict, lang } = useLang();
  const t = (k: keyof typeof COPY) => COPY[k][lang];
  const [doorLink, setDoorLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState("");
  const [saved, setSaved] = useState(false);
  const [rotateArmed, setRotateArmed] = useState(false);
  const [pinCleared, setPinCleared] = useState(false);
  const [error, setError] = useState<ErrorNoticePayload | null>(null);

  // Save honesty: a failed create/revoke/PIN must never look done.
  // Revoke especially — clearing the link locally on a failed DELETE
  // would tell the organizer door access ended while it still lives.
  // R1: res.ok alone proves nothing either. Each action claims
  // success only on its real success shape — create
  // {doorLink:string}, revoke {revoked:boolean}, PIN PATCH
  // {event:{doorPinSet}} matching the requested set/clear (the PIN
  // itself never rides back). A malformed 200 is a named failure
  // in place: link/PIN input retained, same button retries.
  // `busy` state cannot stop a same-tick double dispatch (stale
  // closure — two creates would rotate twice and orphan a link),
  // so an in-flight ref blocks duplicates and a seq lets only
  // the latest action apply its answer.
  const inFlightRef = useRef(false);
  const seqRef = useRef(0);
  function begin(): number | null {
    if (inFlightRef.current) return null;
    inFlightRef.current = true;
    setBusy(true); setError(null); setSaved(false);
    return ++seqRef.current;
  }
  function end(seq: number) {
    if (seq !== seqRef.current) return;
    inFlightRef.current = false;
    setBusy(false);
  }
  async function create() {
    const seq = begin(); if (seq === null) return;
    try {
      const res = await hostFetch(`/api/events/${eventId}/door-credential`, eventId, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (seq !== seqRef.current) return;
      if (!res.ok || typeof data?.doorLink !== "string" || data.doorLink.length === 0) {
        setError(noticeForCode(dict, data?.code, res.ok ? 0 : res.status));
        return;
      }
      setDoorLink(data.doorLink);
      setRotateArmed(false);
    } catch { if (seq === seqRef.current) setError(noticeForCode(dict, undefined, 0)); }
    finally { end(seq); }
  }
  async function revoke() {
    const seq = begin(); if (seq === null) return;
    try {
      const res = await hostFetch(`/api/events/${eventId}/door-credential`, eventId, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (seq !== seqRef.current) return;
      if (!res.ok) {
        setError(noticeForCode(dict, data?.code, res.status));
        return;
      }
      // {revoked:false} still confirms no credential is active
      // (already revoked/rotated — the shown link is dead), so
      // clearing is truthful; a missing/non-boolean flag proves
      // nothing and the link stays, with the failure named.
      if (typeof data?.revoked !== "boolean") {
        setError(noticeForCode(dict, undefined, 0));
        return;
      }
      setDoorLink(null);
    } catch { if (seq === seqRef.current) setError(noticeForCode(dict, undefined, 0)); }
    finally { end(seq); }
  }
  async function savePin(value: string | null) {
    const seq = begin(); if (seq === null) return;
    try {
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doorPin: value }),
      });
      const data = await res.json().catch(() => null);
      if (seq !== seqRef.current) return;
      if (!res.ok) {
        setError(noticeForCode(dict, data?.code, res.status));
        return;
      }
      // The PATCH answers {event: publicEvent} whose doorPinSet
      // must match what was asked (set → true, remove → false).
      // Anything else — {}, unparseable, a contradiction — keeps
      // the typed PIN and names the failure; never "Saved.".
      if (data?.event?.doorPinSet !== (value !== null)) {
        setError(noticeForCode(dict, undefined, 0));
        return;
      }
      setSaved(true); setPin("");
      if (value === null) setPinCleared(true);
    } catch { if (seq === seqRef.current) setError(noticeForCode(dict, undefined, 0)); }
    finally { end(seq); }
  }

  return (
    <section className="chrome-card mt-6 space-y-5 p-5" data-door-credential-panel>
      <div>
        <h3 className="text-base font-bold">{t("title")}</h3>
        <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">{t("why")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy}
          onClick={() => {
            // Recreating rotates: the shown link dies. Arm first
            // so one stray tap never strands the door team.
            if (doorLink && !rotateArmed) { setRotateArmed(true); return; }
            void create();
          }}
          className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-60">
          {doorLink ? (rotateArmed ? t("rotateConfirm") : t("rotate")) : t("create")}
        </button>
        {doorLink && (
          <>
            <span dir="ltr" className="max-w-full break-all text-sm">{doorLink}</span>
            <CopyButton text={doorLink} label={dict.copyLink} />
            <button type="button" disabled={busy} onClick={() => void revoke()}
              className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-semibold">
              {t("revoke")}
            </button>
          </>
        )}
      </div>
      {error && (
        <ErrorNotice title={error.title} reason={error.reason}
          action={error.action} onDismiss={() => setError(null)} />
      )}
      <div id="night-pin">
        <span className="eyebrow chrome-ink-2">{dict.doorPinLabel}</span>
        <span className="chrome-ink-2 mt-1 block text-sm">{dict.doorPinHint}</span>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input value={pin} inputMode="numeric" dir="ltr" autoComplete="off" aria-label={dict.doorPinLabel}
            onChange={(e) => { setSaved(false); setPin(normaliseAllDigits(e.target.value).replace(/\D/g, "").slice(0, 8)); }}
            placeholder={dict.doorPinPlaceholder}
            className="min-h-11 w-44 rounded-xl border px-3 py-2 text-base"
            style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }} />
          <button type="button" disabled={busy || pin.length < 4}
            onClick={() => void savePin(pin)}
            className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-semibold disabled:opacity-60">
            {t("savePin")}
          </button>
          {pinSet && !pinCleared && (
            <button type="button" disabled={busy} onClick={() => void savePin(null)}
              className="inline-flex min-h-11 items-center rounded-full px-4 py-2.5 text-sm font-semibold underline underline-offset-4">
              {t("clearPin")}
            </button>
          )}
          {saved && <span className="text-sm font-semibold">{t("saved")}</span>}
        </div>
      </div>
    </section>
  );
}
