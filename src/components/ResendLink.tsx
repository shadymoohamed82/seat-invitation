"use client";

/**
 * "Resend my link" (v2.6 UI, P0-3) — guest-initiated, nothing sent
 * automatically. The guest proves who they are with their name +
 * entry code (or name + phone within one event); the link appears
 * on screen, and the host can see the request was made. A non-match
 * answers the same 404 either way, so a wrong name cannot probe
 * whether a code exists.
 */
import { useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton, ErrorNotice, fetchWithTimeout, SAVE_TIMEOUT_MS } from "@/components/ui";
import { translateKnownMessage } from "@/lib/i18n-client";

export default function ResendLink({ eventId }: { eventId?: string }) {
  const { dict } = useLang();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // S-27 (L-11): which lookup the retry re-runs — name + code, or
  // name + phone. The inputs are never cleared on failure.
  const lastUsePhoneRef = useRef(false);

  async function find(usePhone: boolean) {
    if (!name.trim() || busy) return;
    if (usePhone && (!phone.trim() || !eventId)) return;
    if (!usePhone && !code.trim()) return;
    lastUsePhoneRef.current = usePhone;
    setBusy(true);
    setError(null);
    setLink(null);
    try {
      // S-27 (L-11): the resend lookup ends within 15 s.
      const res = await fetchWithTimeout("/api/invite/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          usePhone
            ? { name: name.trim(), phone: phone.trim(), eventId }
            : { name: name.trim(), entryCode: code.trim().toUpperCase() },
        ),
      }, SAVE_TIMEOUT_MS);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          data.error
            ? translateKnownMessage(String(data.error), dict)
            : dict.resendNoMatch,
        );
        return;
      }
      const origin = window.location.origin;
      setLink(`${origin}${data.invitePath}`);
    } catch {
      setError(dict.errorWhy);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border p-5" style={{ borderColor: "#C9A22744" }}>
      <h2 className="font-serif text-2xl font-semibold">{dict.resendTitle}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.resendWhy}</p>
      {error && (
        <div className="mt-3">
          <ErrorNotice
            title={dict.resendNoMatch}
            reason={error}
            onRetry={() => find(lastUsePhoneRef.current)}
            retryBusy={busy}
            onDismiss={() => setError(null)}
          />
        </div>
      )}
      <label className="mt-4 block">
        <span className="text-sm font-semibold">{dict.resendName}</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-sm"
          style={{ borderColor: "#C9A22766" }}
        />
      </label>
      <label className="mt-3 block">
        <span className="text-sm font-semibold">{dict.entryCode}</span>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder={dict.entryCodePlaceholder}
          dir="ltr"
          autoComplete="off"
          className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-center font-mono text-sm tracking-[0.15em]"
          style={{ borderColor: "#C9A22766" }}
        />
      </label>
      <button
        type="button"
        onClick={() => find(false)}
        disabled={busy || !name.trim() || !code.trim()}
        className="btn-gold mt-4 w-full rounded-full px-5 py-3 text-sm font-bold disabled:opacity-50"
      >
        {busy ? dict.pendingFindingLink : dict.resendFindLink}
      </button>
      {/* F-3: a disabled button says why — the guest never has to
          guess what is missing. Shown only while the button is
          disabled for missing input, never while it is busy. */}
      {!busy && (!name.trim() || !code.trim()) && (
        <p className="mt-2 text-sm opacity-80">{dict.resendNeedNameCode}</p>
      )}
      {eventId && (
        <>
          <p className="mt-4 text-center text-sm opacity-70">{dict.resendByPhone}</p>
          <label className="mt-2 block">
            <span className="text-sm font-semibold">{dict.phoneLabel}</span>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={dict.phonePlaceholder}
              dir="ltr"
              className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-sm"
              style={{ borderColor: "#C9A22766" }}
            />
          </label>
          <button
            type="button"
            onClick={() => find(true)}
            disabled={busy || !name.trim() || !phone.trim()}
            className="mt-3 w-full rounded-full border px-5 py-3 text-sm font-semibold disabled:opacity-50"
            style={{ borderColor: "#C9A22788" }}
          >
            {busy ? dict.pendingFindingLink : dict.resendFindLink}
          </button>
          {/* F-3: same reason line as the name + code button, for the
              phone variant. */}
          {!busy && (!name.trim() || !phone.trim()) && (
            <p className="mt-2 text-sm opacity-80">
              {dict.resendNeedNamePhone}
            </p>
          )}
        </>
      )}
      {link && (
        <div className="mt-4">
          <p className="text-sm font-semibold">{dict.resendYourLink}</p>
          <div className="mt-2 flex items-center gap-2 rounded-xl border bg-white px-3 py-2">
            <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
              {link}
            </code>
            <CopyButton text={link} label={dict.copyLink} />
          </div>
          <a
            href={link}
            className="btn-gold mt-3 block rounded-full px-5 py-3 text-center text-sm font-bold"
          >
            {dict.resendOpenLink}
          </a>
        </div>
      )}
    </section>
  );
}
