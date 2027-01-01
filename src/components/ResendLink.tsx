"use client";

/**
 * Lost-link recovery (R2-4) — one question first: "What do you
 * still have?" [entry code] [phone] [nothing — ask the host].
 * Most guests lost the link, and the code was inside it, so the
 * old landing form (name + code up front) asked for the one thing
 * they do not have. Nothing is sent automatically, ever: only the
 * entry-code path shows the link on screen (the code is a secret);
 * the phone path never does — name + phone are identifiers, so the
 * route answers a neutral { requestReceived: true } (match and
 * no-match identical) and the host resends the link themselves.
 * The nothing path hands the guest a message to send the host
 * themselves. No public event list: the phone path only works
 * with event context carried in; from the landing it explains
 * that and routes to ask-the-host. Inputs survive path switches
 * and failures (S-27).
 */
import { useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton, ErrorNotice, fetchWithTimeout, SAVE_TIMEOUT_MS } from "@/components/ui";
import { translateKnownMessage } from "@/lib/i18n-client";

export type RecoverPath = "code" | "phone" | "nothing";

const inputClass = "mt-2 w-full rounded-xl border bg-[var(--chrome-surface)] px-4 py-3 text-base";
const inputStyle = { borderColor: "var(--chrome-line-strong)" } as const;

export default function ResendLink({
  eventId,
  initialPath,
}: {
  eventId?: string;
  initialPath?: RecoverPath;
}) {
  const { dict } = useLang();
  const [path, setPath] = useState<RecoverPath | null>(initialPath ?? null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [requestSent, setRequestSent] = useState(false);
  const [error, setError] = useState<{ title: string; reason: string } | null>(null);
  const lastUsePhoneRef = useRef(false);
  // Guardrails §6: a slow lookup must not overwrite a newer
  // state — switching path invalidates any in-flight response.
  const requestSeqRef = useRef(0);

  async function find(usePhone: boolean) {
    if (!name.trim() || busy) return;
    if (usePhone && (!phone.trim() || !eventId)) return;
    if (!usePhone && !code.trim()) return;
    lastUsePhoneRef.current = usePhone;
    const seq = ++requestSeqRef.current;
    setBusy(true);
    setError(null);
    setLink(null);
    setRequestSent(false);
    try {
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
      if (seq !== requestSeqRef.current) return;
      if (!res.ok) {
        // Honest titles: a 429 is not "no match", and the phone
        // path never answers 404 — only a code mismatch does.
        if (res.status === 429) {
          setError({
            title: dict.rateLimitedTitle,
            reason: `${dict.rateLimitedWhy} ${dict.rateLimitedNext}`,
          });
        } else if (res.status === 404 && !usePhone) {
          setError({
            title: dict.resendNoMatch,
            reason: data.error ? translateKnownMessage(String(data.error), dict) : dict.resendNoMatch,
          });
        } else {
          setError({
            title: dict.errorTitle,
            reason: data.error ? translateKnownMessage(String(data.error), dict) : dict.errorWhy,
          });
        }
        return;
      }
      if (data.requestReceived === true) {
        // Neutral phone answer: no link, no name, no match signal.
        setRequestSent(true);
        return;
      }
      if (typeof data.invitePath === "string" && data.invitePath.startsWith("/")) {
        setLink(`${window.location.origin}${data.invitePath}`);
        return;
      }
      // A 200 without a usable link is an honest error, never
      // an "origin+undefined" link.
      setError({ title: dict.errorTitle, reason: dict.errorWhy });
    } catch {
      if (seq === requestSeqRef.current) setError({ title: dict.errorTitle, reason: dict.errorWhy });
    } finally {
      if (seq === requestSeqRef.current) setBusy(false);
    }
  }

  function choose(next: RecoverPath | null) {
    requestSeqRef.current += 1;
    setBusy(false);
    setPath(next);
    setError(null);
    setLink(null);
    setRequestSent(false);
  }

  return (
    <section className="rounded-2xl border p-5" style={{ borderColor: "var(--chrome-line)" }}>
      {path === null ? (
        <Choices onChoose={choose} />
      ) : (
        <>
          <button type="button" onClick={() => choose(null)} className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
            {dict.recoverBackToChoices}
          </button>
          {error && (
            <div className="mt-3">
              <ErrorNotice
                title={error.title}
                reason={error.reason}
                onRetry={() => find(lastUsePhoneRef.current)}
                retryBusy={busy}
                onDismiss={() => setError(null)}
              />
            </div>
          )}
          {path === "code" && (
            <CodePath name={name} setName={setName} code={code} setCode={setCode} busy={busy} onFind={() => find(false)} />
          )}
          {path === "phone" && (eventId ? (
            <PhonePath name={name} setName={setName} phone={phone} setPhone={setPhone} busy={busy} onFind={() => find(true)} />
          ) : (
            <PhoneNoEvent onAskHost={() => choose("nothing")} onCode={() => choose("code")} />
          ))}
          {path === "nothing" && <AskHost name={name} setName={setName} />}
          {link && <FoundLink link={link} />}
          {requestSent && <RequestReceived />}
          {path !== "nothing" && !link && !requestSent && (
            <p className="mt-4 text-sm opacity-80">{dict.recoverStillStuck}</p>
          )}
        </>
      )}
    </section>
  );
}

function Choices({ onChoose }: { onChoose: (p: RecoverPath) => void }) {
  const { dict } = useLang();
  const options: { path: RecoverPath; title: string; why: string }[] = [
    { path: "code", title: dict.recoverHaveCode, why: dict.recoverHaveCodeWhy },
    { path: "phone", title: dict.recoverHavePhone, why: dict.recoverHavePhoneWhy },
    { path: "nothing", title: dict.recoverHaveNothing, why: dict.recoverHaveNothingWhy },
  ];
  return (
    <>
      <h2 className="text-2xl font-extrabold tracking-tight">{dict.recoverWhatHave}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.recoverWhatHaveWhy}</p>
      <div className="mt-4 grid gap-3">
        {options.map((o) => (
          <button
            key={o.path}
            type="button"
            onClick={() => onChoose(o.path)}
            className="rounded-2xl border p-4 text-start transition hover:shadow-sm"
            style={{ borderColor: "var(--chrome-line-strong)" }}
          >
            <span className="block text-base font-extrabold">{o.title}</span>
            <span className="mt-1 block text-sm opacity-70">{o.why}</span>
          </button>
        ))}
      </div>
    </>
  );
}

function NameField({ name, setName }: { name: string; setName: (v: string) => void }) {
  const { dict } = useLang();
  return (
    <label className="mt-4 block">
      <span className="text-sm font-semibold">{dict.resendName}</span>
      <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="name" className={inputClass} style={inputStyle} />
    </label>
  );
}

function CodePath(props: {
  name: string; setName: (v: string) => void;
  code: string; setCode: (v: string) => void;
  busy: boolean; onFind: () => void;
}) {
  const { dict } = useLang();
  const missing = !props.name.trim() || !props.code.trim();
  return (
    <>
      <h2 className="mt-3 text-2xl font-extrabold tracking-tight">{dict.recoverHaveCode}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.recoverCodeWhy}</p>
      <NameField name={props.name} setName={props.setName} />
      <label className="mt-3 block">
        <span className="text-sm font-semibold">{dict.entryCode}</span>
        <input
          value={props.code}
          onChange={(e) => props.setCode(e.target.value.toUpperCase())}
          placeholder={dict.entryCodePlaceholder}
          dir="ltr"
          autoComplete="off"
          className={`${inputClass} text-center font-mono tracking-[0.15em]`}
          style={inputStyle}
        />
      </label>
      <button type="button" onClick={props.onFind} disabled={props.busy || missing} className="btn-primary mt-4 min-h-12 w-full rounded-full px-5 py-3 text-sm font-bold">
        {props.busy ? dict.pendingFindingLink : dict.resendFindLink}
      </button>
      {!props.busy && missing && <p id="recover-missing-code" className="mt-2 text-sm opacity-80">{dict.resendNeedNameCode}</p>}
    </>
  );
}

function PhonePath(props: {
  name: string; setName: (v: string) => void;
  phone: string; setPhone: (v: string) => void;
  busy: boolean; onFind: () => void;
}) {
  const { dict } = useLang();
  const missing = !props.name.trim() || !props.phone.trim();
  return (
    <>
      <h2 className="mt-3 text-2xl font-extrabold tracking-tight">{dict.recoverHavePhone}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.recoverPhoneWhy}</p>
      <NameField name={props.name} setName={props.setName} />
      <label className="mt-3 block">
        <span className="text-sm font-semibold">{dict.phoneLabel}</span>
        <input
          value={props.phone}
          onChange={(e) => props.setPhone(e.target.value)}
          placeholder={dict.phonePlaceholder}
          type="tel"
          inputMode="tel"
          dir="ltr"
          autoComplete="tel"
          className={inputClass}
          style={inputStyle}
        />
      </label>
      <button type="button" onClick={props.onFind} disabled={props.busy || missing} className="btn-primary mt-4 min-h-12 w-full rounded-full px-5 py-3 text-sm font-bold">
        {props.busy ? dict.recoverPhoneSending : dict.recoverAskHostTitle}
      </button>
      {!props.busy && missing && <p id="recover-missing-phone" className="mt-2 text-sm opacity-80">{dict.resendNeedNamePhone}</p>}
    </>
  );
}

function PhoneNoEvent({ onAskHost, onCode }: { onAskHost: () => void; onCode: () => void }) {
  const { dict } = useLang();
  return (
    <>
      <h2 className="mt-3 text-2xl font-extrabold tracking-tight">{dict.recoverPhoneNoEventTitle}</h2>
      <p className="mt-2 text-sm leading-relaxed opacity-80">{dict.recoverPhoneNoEventWhy}</p>
      <button type="button" onClick={onAskHost} className="btn-primary mt-4 min-h-12 w-full rounded-full px-5 py-3 text-sm font-bold">
        {dict.recoverHaveNothing}
      </button>
      <button type="button" onClick={onCode} className="btn-secondary mt-3 min-h-12 w-full rounded-full border px-5 py-3 text-sm font-semibold" style={{ borderColor: "var(--chrome-line-strong)" }}>
        {dict.recoverHaveCode}
      </button>
    </>
  );
}

function AskHost({ name, setName }: { name: string; setName: (v: string) => void }) {
  const { dict } = useLang();
  const message = name.trim()
    ? dict.recoverCopyMessage.replace("{name}", name.trim())
    : dict.recoverCopyMessageNoName;
  return (
    <>
      <h2 className="mt-3 text-2xl font-extrabold tracking-tight">{dict.recoverAskHostTitle}</h2>
      <p className="mt-1 text-sm leading-relaxed opacity-80">{dict.recoverAskHostWhy}</p>
      <NameField name={name} setName={setName} />
      <p className="mt-4 text-sm font-semibold">{dict.recoverCopyMessageLabel}</p>
      <div className="mt-2 flex items-start gap-2 rounded-xl border bg-[var(--chrome-surface)] px-3 py-3" style={inputStyle}>
        <p className="min-w-0 flex-1 text-sm leading-relaxed">{message}</p>
        <CopyButton text={message} label={dict.recoverCopyMessageButton} />
      </div>
      <p className="mt-4 text-sm leading-relaxed opacity-80">{dict.recoverDoorFallback}</p>
    </>
  );
}

function RequestReceived() {
  const { dict } = useLang();
  return (
    <div className="mt-4 rounded-xl border bg-[var(--chrome-surface)] px-4 py-4" style={inputStyle} role="status">
      <p className="text-sm font-bold">{dict.recoverPhoneRequestTitle}</p>
      <p className="mt-1 text-sm leading-relaxed opacity-80">{dict.recoverPhoneRequestWhy}</p>
    </div>
  );
}

function FoundLink({ link }: { link: string }) {
  const { dict } = useLang();
  return (
    <div className="mt-4">
      <p className="text-sm font-semibold">{dict.resendYourLink}</p>
      <div className="mt-2 flex items-center gap-2 rounded-xl border bg-[var(--chrome-surface)] px-3 py-2">
        <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">{link}</code>
        <CopyButton text={link} label={dict.copyLink} />
      </div>
      <a href={link} className="btn-primary mt-3 flex min-h-12 items-center justify-center rounded-full px-5 py-3 text-center text-sm font-bold">
        {dict.resendOpenLink}
      </a>
    </div>
  );
}
