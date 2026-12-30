"use client";

/**
 * Open-my-event funnel (access slice 6, slice C §5.1–5.3/5.5):
 * register wall (intent preserved — registering lands back on
 * this exact event), private-draft miniature, finance price
 * preview (price stated once per tier, from the one pricing
 * leaf), manual-payment steps, awaiting-confirmation state and
 * one-time code entry. Host-only surface: guests and the door
 * never render any of this. Nothing here sends anything; the
 * primary actions are the host's own taps.
 */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton, ErrorNotice } from "@/components/ui";
import { noticeForCode } from "@/lib/error-ui";
import { csrfHeaders } from "@/lib/host-client";
import { COUPLE_FOUNDING_AMOUNTS } from "@/lib/shared/pricing";
import { EditAnytimeNote } from "@/components/SelfServeJourney";

interface Notice { title: string; reason?: string; action?: string }

export interface OpenEventProps {
  eventId: string;
  eventName: string;
  eventDate: string;
  signedIn: boolean;
  isOwner: boolean;
  state: "draft" | "awaiting" | "code_issued" | "open" | "cancelled" | "register";
  billableGuests: number;
  fittingCap: number | null;
  demoHref: string;
  eventType?: string | null;
}

const CHANNELS = ["instapay", "vodafone-cash", "bank", "fiverr", "paypal"] as const;

export default function OpenEventClient(props: OpenEventProps) {
  const { dict, lang } = useLang();
  const router = useRouter();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"create" | "signin">("create");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetCode, setResetCode] = useState<string | null>(null);
  const [channel, setChannel] = useState<string>("instapay");
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(props.state === "code_issued");
  const [opened, setOpened] = useState(props.state === "open");
  const [awaiting, setAwaiting] = useState(props.state === "awaiting");

  const channelLabel = (c: string) => ({
    instapay: dict.activationChannelInstapay,
    "vodafone-cash": dict.activationChannelVodafoneCash,
    bank: dict.activationChannelBank,
    fiverr: dict.activationChannelFiverr,
    paypal: dict.activationChannelPaypal,
  } as Record<string, string>)[c] ?? c;

  const fill = (template: string, values: Record<string, string | number>) =>
    Object.entries(values).reduce(
      (text, [key, value]) => text.replace(`{${key}}`, String(value)),
      template,
    );

  async function post(url: string, body: unknown): Promise<Record<string, unknown> | null> {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setNotice(noticeForCode(dict, String(data.code ?? ""), res.status));
        return null;
      }
      return data;
    } catch {
      setNotice(noticeForCode(dict, "", 0));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function doAuth() {
    const data = await post(`/api/auth/${mode === "create" ? "register" : "login"}`, {
      email: email.trim(),
      password,
    });
    if (!data) return;
    if (mode === "create" && typeof data.resetCode !== "string") {
      // The reset code is shown once — a malformed answer must
      // not march past it (password kept, retry in place).
      setNotice(noticeForCode(dict, "", 0));
      return;
    }
    if (mode !== "create" &&
        (!data.account || typeof data.account !== "object")) {
      setNotice(noticeForCode(dict, "", 0));
      return;
    }
    setPassword("");
    if (mode === "create" && typeof data.resetCode === "string") {
      // Shown once, here, before the funnel continues — the
      // intent (this event) is preserved underneath it.
      setResetCode(data.resetCode);
      return;
    }
    router.refresh();
  }

  async function requestConfirmation() {
    const data = await post(`/api/events/${props.eventId}/activation/request`, {
      channel,
      note: note.trim() || undefined,
    });
    if (data && typeof data.requestId === "string") setAwaiting(true);
    else if (data) setNotice(noticeForCode(dict, "", 0));
  }

  async function redeem() {
    const data = await post(`/api/events/${props.eventId}/activation/redeem`, {
      code: code.trim(),
    });
    if (data && data.published === true) {
      setOpened(true);
      setAwaiting(false);
    } else if (data) setNotice(noticeForCode(dict, "", 0));
  }

  const card = "mt-6 rounded-2xl border p-5";
  const cardStyle = { borderColor: "var(--gold-hairline)" };
  const label = "block text-sm font-semibold";
  const field = "mt-1 min-h-12 w-full rounded-xl border px-3 py-2.5 text-base";
  const goldBtn =
    "btn-gold inline-block min-h-12 rounded-full px-6 py-3 text-sm font-bold disabled:opacity-50";
  const quietLink =
    "inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4";
  const dateLabel = new Date(props.eventDate).toLocaleDateString(
    lang === "ar" ? "ar-EG" : "en-GB",
    { day: "numeric", month: "long", year: "numeric" },
  );

  const miniature = (
    <section className={card} style={cardStyle} aria-label={props.eventName}>
      <p className="chrome-ink-2 text-xs font-bold uppercase tracking-widest">
        {opened ? dict.openEventDoneTitle : dict.openEventDraftBadge}
      </p>
      <p className="mt-2 font-serif text-3xl font-semibold">{props.eventName}</p>
      <p className="chrome-ink-2 mt-1 text-sm">{dateLabel}</p>
    </section>
  );

  if (opened) {
    return (
      <div>
        {miniature}
        <section className={card} style={cardStyle}>
          <h2 className="font-serif text-2xl font-semibold">{dict.openEventDoneTitle}</h2>
          <p className="mt-2 text-base">{dict.openEventDoneBody}</p>
          <EditAnytimeNote dict={dict} eventType={props.eventType} />
          <Link href={`/events/${props.eventId}`} className={`${goldBtn} mt-5`}>
            {dict.openEventDashboard}
          </Link>
        </section>
      </div>
    );
  }

  if (!props.signedIn || resetCode) {
    return (
      <div>
        {miniature}
        <section className={card} style={cardStyle} aria-label={dict.registerWallEyebrow}>
          <p className="chrome-ink-2 text-xs font-bold uppercase tracking-widest">
            {dict.registerWallEyebrow}
          </p>
          <h2 className="mt-2 font-serif text-2xl font-semibold">{dict.registerWallTitle}</h2>
          <p className="mt-2 text-base">{dict.registerWallBody}</p>
          {notice ? <div className="mt-4"><ErrorNotice {...notice} /></div> : null}
          {resetCode ? (
            <div className="mt-5">
              <p className={label}>{dict.accountResetCode}</p>
              <p className="chrome-ink-2 mt-1 text-sm">{dict.accountResetCodeWhat}</p>
              <p className="mt-3 font-mono text-lg font-bold" dir="ltr">{resetCode}</p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <CopyButton text={resetCode} label={dict.accountResetCode} />
                <button type="button" className={goldBtn} onClick={() => router.refresh()}>
                  {dict.draftOpenButton}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div>
                <label className={label} htmlFor="open-email">{dict.accountEmail}</label>
                <input id="open-email" type="email" autoComplete="email" className={field}
                  value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <label className={label} htmlFor="open-password">{dict.accountPassword}</label>
                <input id="open-password" type="password"
                  autoComplete={mode === "create" ? "new-password" : "current-password"}
                  className={field} value={password}
                  onChange={(e) => setPassword(e.target.value)} />
              </div>
              <button type="button" className={goldBtn} disabled={busy || !email.trim() || !password}
                onClick={doAuth}>
                {mode === "create" ? dict.registerWallCreate : dict.registerWallSignIn}
              </button>
              <p className="chrome-ink-2 text-sm">{dict.registerWallGuests}</p>
              <div className="flex flex-wrap gap-5">
                <button type="button" className={quietLink}
                  onClick={() => setMode(mode === "create" ? "signin" : "create")}>
                  {mode === "create" ? dict.registerWallSignIn : dict.registerWallCreate}
                </button>
                <Link href={props.demoHref} className={quietLink}>{dict.registerWallBack}</Link>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (!props.isOwner) {
    return (
      <div>
        {miniature}
        <section className={card} style={cardStyle}>
          <p className="text-base">{dict.openEventNotYours}</p>
          <Link href={props.demoHref} className={`${quietLink} mt-4 inline-block`}>
            {dict.registerWallBack}
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div>
      {miniature}
      {notice ? <div className="mt-6"><ErrorNotice {...notice} /></div> : null}

      <section className={card} style={cardStyle} aria-label={dict.openEventTitle}>
        <p className="chrome-ink-2 text-xs font-bold uppercase tracking-widest">
          {dict.openEventEyebrow}
        </p>
        <h2 className="mt-2 font-serif text-2xl font-semibold">{dict.openEventTitle}</h2>
        <ul className="mt-3 list-disc space-y-1 ps-5 text-base">
          <li>{dict.openEventLineLinks}</li>
          <li>{dict.openEventLineSend}</li>
          <li>{dict.openEventLineDoor}</li>
        </ul>
        <EditAnytimeNote dict={dict} eventType={props.eventType} />
      </section>

      <section className={card} style={cardStyle} aria-label={dict.pricePreviewTitle}>
        <h3 className="font-serif text-xl font-semibold">{dict.pricePreviewTitle}</h3>
        <p className="mt-2 text-base">
          {props.fittingCap
            ? fill(dict.pricePreviewFit, { guests: props.billableGuests, cap: props.fittingCap })
            : fill(dict.pricePreviewOver, { guests: props.billableGuests })}
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {COUPLE_FOUNDING_AMOUNTS.map((band) => (
            <div key={band.id}
              className="rounded-2xl border p-4"
              style={{
                borderColor: band.headline ? "var(--brand-gold)" : "var(--gold-hairline)",
              }}>
              <p className="text-sm font-semibold">
                {band.id === "complete" ? dict.priceFoundingComplete : dict.priceFoundingEntry}
              </p>
              <p className="mt-1 font-serif text-2xl font-semibold" dir="ltr">
                {fill(dict.pricePreviewAmount, {
                  amount: band.amountEgp.toLocaleString("en-US"),
                })}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm">{dict.priceFoundingOrganizer}</p>
        <p className="chrome-ink-2 mt-3 text-sm">{dict.pricePreviewExact}</p>
      </section>

      <section className={card} style={cardStyle} aria-label={dict.activationTitle}>
        <h3 className="font-serif text-xl font-semibold">{dict.activationTitle}</h3>
        <ol className="mt-3 list-decimal space-y-1 ps-5 text-base">
          <li>{dict.activationStepPay}</li>
          <li>{dict.activationStepConfirm}</li>
          <li>{dict.activationStepCode}</li>
        </ol>

        {awaiting && !showCode ? (
          <div className="mt-5" role="status">
            <p className="font-serif text-lg font-semibold">{dict.activationAwaitingTitle}</p>
            <p className="mt-1 text-base">{dict.activationAwaitingBody}</p>
          </div>
        ) : null}
        {props.state === "code_issued" && !awaiting ? (
          <div className="mt-5" role="status">
            <p className="font-serif text-lg font-semibold">{dict.activationCodeIssuedTitle}</p>
            <p className="mt-1 text-base">{dict.activationCodeIssuedBody}</p>
          </div>
        ) : null}

        {!awaiting ? (
          <div className="mt-5 space-y-4">
            <div>
              <label className={label} htmlFor="open-channel">{dict.activationChannelLabel}</label>
              <select id="open-channel" className={field} value={channel}
                onChange={(e) => setChannel(e.target.value)}>
                {CHANNELS.map((c) => (
                  <option key={c} value={c}>{channelLabel(c)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="open-note">{dict.activationNoteLabel}</label>
              <input id="open-note" className={field} value={note}
                onChange={(e) => setNote(e.target.value)} />
              <p className="chrome-ink-2 mt-1 text-sm">{dict.activationNoteHint}</p>
            </div>
            <button type="button" className={goldBtn} disabled={busy}
              onClick={requestConfirmation}>
              {dict.activationPaidButton}
            </button>
          </div>
        ) : null}

        <div className="mt-6 border-t pt-5" style={{ borderColor: "var(--gold-hairline)" }}>
          {!showCode ? (
            <button type="button" className={quietLink} onClick={() => setShowCode(true)}>
              {dict.activationHaveCode}
            </button>
          ) : (
            <div className="space-y-4">
              <div>
                <label className={label} htmlFor="open-code">{dict.activationCodeLabel}</label>
                <input id="open-code" className={`${field} font-mono uppercase`} dir="ltr"
                  autoComplete="off" placeholder="XXXX-XXXX-XXXX-XXXX"
                  value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
              </div>
              <button type="button" className={goldBtn} disabled={busy || !code.trim()}
                onClick={redeem}>
                {dict.activationCodeButton}
              </button>
            </div>
          )}
        </div>
      </section>

      <p className="chrome-ink-2 mt-6 text-sm">{dict.openEventSaved}</p>
      <Link href={`/events/${props.eventId}`} className={`${quietLink} mt-2 inline-block`}>
        {dict.openEventNotYet}
      </Link>
    </div>
  );
}
