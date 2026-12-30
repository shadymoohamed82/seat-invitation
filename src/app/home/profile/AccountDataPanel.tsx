"use client";

/**
 * Account data panel (market gap 9.10) — on the profile page,
 * below the organizer profile: download my data + erase my
 * account. Both ask for the password again (fresh confirmation);
 * erasure first shows the dry-run preview (counts, blockers, what
 * is kept without a name) and only records a cancellable request.
 * Nothing here sends anything anywhere; the export file downloads
 * to this device only.
 */
import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice, LoadFailedNotice } from "@/components/ui";
import { noticeForCode } from "@/lib/error-ui";
import { csrfHeaders } from "@/lib/host-client";

interface Preview {
  counts: { events: number; guests: number; halls: number; templates: number };
  blockers: { code: string; count: number }[];
  pendingRequest: { id: string } | null;
}

type Notice = { title: string; reason?: string; action?: string };

export default function AccountDataPanel() {
  const { dict, lang } = useLang();
  const [exportPassword, setExportPassword] = useState("");
  const [erasurePassword, setErasurePassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  // A failed preview load is not an unopened panel: it says so in
  // place with a retry, and the last known preview (if any) stays
  // under the notice instead of blanking or reading as zero data.
  const [previewFailed, setPreviewFailed] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function loadPreview() {
    setPreviewBusy(true);
    try {
      const res = await fetch("/api/account/erasure");
      if (!res.ok) throw new Error(`preview failed: ${res.status}`);
      const data = (await res.json()) as Preview;
      // A malformed 200 cannot support the counts/blockers shown
      // under an erasure decision — treat it as the failed load it
      // is, keeping whatever was known before.
      if (!data?.counts || !Array.isArray(data.blockers)) {
        throw new Error("preview malformed");
      }
      setPreview(data);
      setPreviewFailed(false);
    } catch {
      setPreviewFailed(true);
    } finally {
      setPreviewBusy(false);
    }
  }

  useEffect(() => {
    void loadPreview();
  }, []);

  async function fail(res: Response) {
    const body = (await res.json().catch(() => ({}))) as { code?: string };
    setNotice(noticeForCode(dict, body.code, res.status));
  }

  async function download() {
    setBusy("export");
    setNotice(null);
    setDone(null);
    try {
      const res = await fetch("/api/account/data-export", {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ password: exportPassword }),
      });
      if (!res.ok) return await fail(res);
      // A 200 that is not the attachment (error JSON, a login
      // page) must not download as "my data" with a done claim;
      // the password stays typed for the retry.
      if (!(res.headers.get("content-disposition") ?? "")
          .includes("attachment")) {
        setNotice(noticeForCode(dict, undefined, 0));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "seat-invitation-my-data.json";
      link.click();
      URL.revokeObjectURL(url);
      setExportPassword("");
      setDone(dict.accountDataExportDone);
    } catch {
      // Network down / file never arrived: say so where the
      // organizer is looking, claim no download, keep the password
      // typed so the retry is one tap.
      setNotice(noticeForCode(dict, undefined, 0));
    } finally {
      setBusy(null);
    }
  }

  async function request() {
    setBusy("request");
    setNotice(null);
    setDone(null);
    try {
      const res = await fetch("/api/account/erasure", {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ password: erasurePassword, confirm: true }),
      });
      if (!res.ok) return await fail(res);
      const data = await res.json().catch(() => null) as
        { request?: unknown } | null;
      if (!data?.request || typeof data.request !== "object") {
        setNotice(noticeForCode(dict, undefined, 0));
        return;
      }
      setErasurePassword("");
      setConfirmed(false);
      setDone(dict.accountDataRequested);
      await loadPreview();
    } catch {
      // The request may never have reached us — never claim it was
      // recorded; password + confirmation stay for the retry.
      setNotice(noticeForCode(dict, undefined, 0));
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    setBusy("cancel");
    setNotice(null);
    setDone(null);
    try {
      const res = await fetch("/api/account/erasure", {
        method: "DELETE",
        headers: { ...csrfHeaders() },
      });
      if (!res.ok) return await fail(res);
      const data = await res.json().catch(() => null) as
        { cancelled?: unknown } | null;
      if (data?.cancelled !== true) {
        setNotice(noticeForCode(dict, undefined, 0));
        return;
      }
      setDone(dict.accountDataCancelled);
      await loadPreview();
    } catch {
      // Not cancelled until the server says so: the pending
      // request stays on screen with the failure beside it.
      setNotice(noticeForCode(dict, undefined, 0));
    } finally {
      setBusy(null);
    }
  }

  const blockerCopy: Record<string, string> = {
    UPCOMING_EVENT: dict.accountDataBlockerUpcoming,
    ACTIVE_PASS: dict.accountDataBlockerPass,
    WORKSPACE_OWNER: dict.accountDataBlockerWorkspace,
    OPERATOR_ACCOUNT: dict.accountDataBlockerOperator,
  };
  const inputClass =
    "mt-2 w-full rounded-xl border bg-transparent px-4 py-3 text-sm";
  const buttonClass =
    "mt-3 rounded-full border px-5 py-3 text-sm font-semibold disabled:opacity-50";

  return (
    <section className="mt-12" aria-label={dict.accountDataTitle}>
      <h2 className="text-xl font-semibold">{dict.accountDataTitle}</h2>
      <p className="mt-2 text-sm chrome-ink-2">{dict.accountDataWhat}</p>
      {notice && (
        <div className="mt-4">
          <ErrorNotice {...notice} onDismiss={() => setNotice(null)} />
        </div>
      )}
      {done && <p className="mt-4 text-sm font-semibold">{done}</p>}

      <div className="mt-8">
        <h3 className="font-semibold">{dict.accountDataExportTitle}</h3>
        <p className="mt-1 text-sm chrome-ink-2">{dict.accountDataExportWhat}</p>
        <label className="mt-3 block text-sm">
          {dict.accountDataPassword}
          <input
            type="password"
            autoComplete="current-password"
            value={exportPassword}
            onChange={(e) => setExportPassword(e.target.value)}
            className={inputClass}
            style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
          />
        </label>
        {!exportPassword && busy === null && (
          <p className="chrome-ink-2 mt-2 text-sm">
            {lang === "ar"
              ? "اكتب كلمة السر عشان تكمل."
              : "Enter your password to continue."}
          </p>
        )}
        <button
          type="button"
          disabled={!exportPassword || busy !== null}
          onClick={() => void download()}
          className={buttonClass}
          style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
        >
          {dict.accountDataExportButton}
        </button>
      </div>

      <div className="mt-10">
        <h3 className="font-semibold">{dict.accountDataErasureTitle}</h3>
        <p className="mt-1 text-sm chrome-ink-2">{dict.accountDataErasureWhat}</p>
        {previewFailed && (
          <LoadFailedNotice
            onRetry={() => void loadPreview()}
            retryBusy={previewBusy}
          />
        )}
        {preview?.pendingRequest ? (
          <>
            <p className="mt-3 text-sm font-semibold">{dict.accountDataPending}</p>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void cancel()}
              className={buttonClass}
              style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
            >
              {dict.accountDataCancelButton}
            </button>
          </>
        ) : preview ? (
          <>
            <p className="mt-3 text-sm">
              {preview.counts.events} {dict.accountDataPreviewEvents} ·{" "}
              {preview.counts.guests} {dict.accountDataPreviewGuests} ·{" "}
              {preview.counts.halls} {dict.accountDataPreviewHalls} ·{" "}
              {preview.counts.templates} {dict.accountDataPreviewTemplates}
            </p>
            {preview.blockers.map((b) => (
              <p key={b.code} className="mt-2 text-sm chrome-ink-2">
                {blockerCopy[b.code] ?? b.code}
              </p>
            ))}
            <p className="mt-4 text-sm font-semibold">
              {dict.accountDataRetainedTitle}
            </p>
            <ul className="mt-1 list-disc ps-5 text-sm chrome-ink-2">
              <li>{dict.accountDataRetainedAudit}</li>
              <li>{dict.accountDataRetainedPass}</li>
              <li>{dict.accountDataRetainedTombstone}</li>
              <li>{dict.accountDataRetainedBackup}</li>
            </ul>
            <label className="mt-4 block text-sm">
              {dict.accountDataPassword}
              <input
                type="password"
                autoComplete="current-password"
                value={erasurePassword}
                onChange={(e) => setErasurePassword(e.target.value)}
                className={inputClass}
                style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
              />
            </label>
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-1"
              />
              <span>{dict.accountDataConfirmLabel}</span>
            </label>
            {(!erasurePassword || !confirmed) && busy === null && (
              <p className="chrome-ink-2 mt-2 text-sm">
                {lang === "ar"
                  ? "اكتب كلمة السر وعلّم على التأكيد عشان تكمل."
                  : "Enter your password and tick the confirmation to continue."}
              </p>
            )}
            <button
              type="button"
              disabled={!erasurePassword || !confirmed || busy !== null}
              onClick={() => void request()}
              className={buttonClass}
              style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
            >
              {dict.accountDataRequestButton}
            </button>
          </>
        ) : previewFailed ? null : (
          <button
            type="button"
            disabled={previewBusy}
            onClick={() => void loadPreview()}
            className={buttonClass}
            style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
          >
            {dict.accountDataPreviewButton}
          </button>
        )}
      </div>
    </section>
  );
}
