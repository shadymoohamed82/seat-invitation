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
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton, ErrorNotice } from "@/components/ui";
import { noticeForCode, type ErrorNoticePayload } from "@/lib/error-ui";
import { hostFetch } from "@/lib/host-client";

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
} as const;

export default function DoorCredentialPanel({ eventId }: { eventId: string }) {
  const { dict, lang } = useLang();
  const t = (k: keyof typeof COPY) => COPY[k][lang];
  const [doorLink, setDoorLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<ErrorNoticePayload | null>(null);

  // Save honesty: a failed create/revoke/PIN must never look done.
  // Revoke especially — clearing the link locally on a failed DELETE
  // would tell the organizer door access ended while it still lives.
  async function create() {
    setBusy(true); setError(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/door-credential`, eventId, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.doorLink) { setError(noticeForCode(dict, data.code, res.status)); return; }
      setDoorLink(data.doorLink);
    } catch { setError(noticeForCode(dict, undefined, 0)); }
    finally { setBusy(false); }
  }
  async function revoke() {
    setBusy(true); setError(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/door-credential`, eventId, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(noticeForCode(dict, data.code, res.status));
        return;
      }
      setDoorLink(null);
    } catch { setError(noticeForCode(dict, undefined, 0)); }
    finally { setBusy(false); }
  }
  async function savePin(value: string | null) {
    setBusy(true); setSaved(false); setError(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doorPin: value }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(noticeForCode(dict, data.code, res.status));
        return;
      }
      setSaved(true); setPin("");
    } catch { setError(noticeForCode(dict, undefined, 0)); }
    finally { setBusy(false); }
  }

  return (
    <section className="chrome-card mt-6 space-y-5 p-5" data-door-credential-panel>
      <div>
        <h3 className="text-base font-bold">{t("title")}</h3>
        <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">{t("why")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={() => void create()}
          className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-60">
          {t("create")}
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
        <span className="chrome-ink-3 mt-1 block text-xs">{dict.doorPinHint}</span>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input value={pin} inputMode="numeric" dir="ltr"
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
            placeholder={dict.doorPinPlaceholder}
            className="w-40 rounded-xl border px-3 py-2 text-sm"
            style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }} />
          <button type="button" disabled={busy || pin.length < 4}
            onClick={() => void savePin(pin)}
            className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-semibold disabled:opacity-60">
            {t("savePin")}
          </button>
          <button type="button" disabled={busy} onClick={() => void savePin(null)}
            className="inline-flex min-h-11 items-center rounded-full px-4 py-2.5 text-sm font-semibold underline underline-offset-4">
            {t("clearPin")}
          </button>
          {saved && <span className="text-sm font-semibold">{t("saved")}</span>}
        </div>
      </div>
    </section>
  );
}
