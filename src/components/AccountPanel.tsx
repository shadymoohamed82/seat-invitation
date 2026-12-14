"use client";

/**
 * Host account panel (v2.11, Phase 3 — dashboard).
 *
 * One account for all of a host's events — OPTIONAL, never required.
 * The panel does three things, and nothing else:
 * 1. Sign in / create an account (email + password). Registration
 *    returns the reset code ONCE — shown here with Copy until the
 *    host confirms they saved it. No email is ever sent (there is
 *    no email sending in this product); the code is the only way
 *    back in after a forgotten password, and the panel says so.
 * 2. Claim THIS event into the signed-in account. Proof is the host
 *    secret already in this tab (the host opened the dashboard
 *    through the link), or the recovery code typed in. Claiming
 *    never retires the host link — the panel says so, and the link
 *    keeps working afterwards.
 * 3. Signed-in devices: every session with its label and last-seen
 *    time, each revocable on its own; plus "get a new reset code"
 *    (the old code stops working at once).
 *
 * The demo event can never be claimed (it belongs to everyone), so
 * the claim block hides there. A host who is only exploring the
 * demo still gets the sign-in form — their account is for THEIR
 * events, and claiming happens on those dashboards.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { CopyButton, ErrorNotice } from "@/components/ui";
import { DelayedLoading, SkeletonRows } from "@/components/shared/loading";
import { csrfHeaders, getHostSecret } from "@/lib/host-client";
import { formatDeviceLabel } from "@/lib/device-label";
import { formatEventDateTime } from "@/lib/i18n-client";
import { noticeForCode } from "@/lib/error-ui";
import type { Event, VenueTheme } from "@/lib/types";

interface MeAccount {
  id: string;
  email: string;
}

interface MeResponse {
  signedIn: boolean;
  account?: MeAccount;
  events?: Array<{ id: string; name: string; date: string }>;
}

interface SessionView {
  id: string;
  accountId: string;
  expiresAt: string;
  createdAt: string;
  lastSeenAt: string;
  deviceLabel: string | null;
  current: boolean;
}

export default function AccountPanel({
  event,
  theme,
  isDemo = false,
}: {
  event: Event;
  theme: VenueTheme;
  isDemo?: boolean;
}) {
  const { dict, lang } = useLang();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [mode, setMode] = useState<"signin" | "create" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetCodeInput, setResetCodeInput] = useState("");
  const [recoveryInput, setRecoveryInput] = useState("");
  const [freshResetCode, setFreshResetCode] = useState<string | null>(null);
  const [resetCodeSaved, setResetCodeSaved] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [claimed, setClaimed] = useState<boolean | null>(null);
  const [claimOther, setClaimOther] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ title: string; reason?: string; action?: string } | null>(null);

  async function loadMe(): Promise<MeResponse | null> {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as MeResponse;
      setMe(data);
      setClaimed(data.signedIn ? (data.events ?? []).some((e) => e.id === event.id) : null);
      return data;
    } catch {
      return null;
    }
  }

  async function loadSessions(): Promise<void> {
    try {
      const res = await fetch("/api/auth/sessions", { cache: "no-store" });
      if (res.ok) setSessions(((await res.json()) as { sessions: SessionView[] }).sessions);
    } catch {
      // Sessions are a convenience list — the panel works without it.
    }
  }

  useEffect(() => {
    void loadMe().then((data) => {
      if (data?.signedIn) void loadSessions();
    });
    // The event id is stable for this panel's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fail(res: Response): Promise<void> {
    const data = (await res.json().catch(() => ({}))) as { code?: string };
    setNotice(noticeForCode(dict, data.code, res.status));
  }

  async function doAuth(kind: "login" | "register"): Promise<void> {
    if (!email.trim() || !password || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/auth/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await res.json().catch(() => ({}))) as { resetCode?: string; code?: string };
      if (!res.ok) {
        setNotice(noticeForCode(dict, data.code, res.status));
        return;
      }
      if (kind === "register" && data.resetCode) {
        setFreshResetCode(data.resetCode);
        setResetCodeSaved(false);
      }
      setPassword("");
      const next = await loadMe();
      if (next?.signedIn) void loadSessions();
    } catch {
      setNotice({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
    } finally {
      setBusy(false);
    }
  }

  async function doReset(): Promise<void> {
    if (!email.trim() || !resetCodeInput.trim() || !newPassword || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/auth/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          resetCode: resetCodeInput.trim(),
          newPassword,
        }),
      });
      if (!res.ok) {
        await fail(res);
        return;
      }
      setResetDone(true);
      setNewPassword("");
      setResetCodeInput("");
      setMode("signin");
    } catch {
      setNotice({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
    } finally {
      setBusy(false);
    }
  }

  async function doLogout(): Promise<void> {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
      });
    } catch {
      // The cookie is cleared server-side when the call lands; a
      // failed call leaves the session, and the panel reloads below.
    } finally {
      setBusy(false);
      setMe({ signedIn: false });
      setSessions([]);
      setClaimed(null);
      setFreshResetCode(null);
    }
  }

  async function doClaim(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    setClaimOther(false);
    try {
      const secret = getHostSecret(event.id);
      const body = secret
        ? { secret }
        : recoveryInput.trim()
          ? { recoveryCode: recoveryInput.trim() }
          : null;
      if (!body) {
        setNotice({ title: dict.accountClaimNeedsProof, action: dict.hostGateWhereFrom });
        return;
      }
      const res = await fetch(`/api/events/${event.id}/claim`, {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { code?: string };
      if (!res.ok) {
        if (data.code === "ALREADY_CLAIMED") setClaimOther(true);
        setNotice(noticeForCode(dict, data.code, res.status));
        return;
      }
      setClaimed(true);
      setRecoveryInput("");
      await loadMe();
    } catch {
      setNotice({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
    } finally {
      setBusy(false);
    }
  }

  async function doNewResetCode(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/auth/reset-code", {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
      });
      const data = (await res.json().catch(() => ({}))) as { resetCode?: string; code?: string };
      if (!res.ok) {
        setNotice(noticeForCode(dict, data.code, res.status));
        return;
      }
      if (data.resetCode) {
        setFreshResetCode(data.resetCode);
        setResetCodeSaved(false);
      }
    } catch {
      setNotice({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
    } finally {
      setBusy(false);
    }
  }

  async function doRevokeSession(sessionId: string, current: boolean): Promise<void> {
    try {
      const res = await fetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
        headers: { ...csrfHeaders() },
      });
      if (!res.ok) {
        await fail(res);
        return;
      }
      if (current) {
        setMe({ signedIn: false });
        setSessions([]);
        setClaimed(null);
        return;
      }
      await loadSessions();
    } catch {
      setNotice({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
    }
  }

  const inputClass =
    "w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-[var(--theme-gold,#c9a227)]";
  const buttonClass =
    "rounded-full border px-4 py-2 text-sm font-semibold transition hover:opacity-80 disabled:opacity-50";

  return (
    <section
      className="card-admin mt-6 p-4"
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.accountTitle}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.accountWhat}</p>

      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={() => setNotice(null)}
        />
      )}

      {me === null ? (
        <DelayedLoading><SkeletonRows rows={2} label={dict.nightBeingSet} className="mt-3" /></DelayedLoading>
      ) : !me.signedIn ? (
        <div className="mt-3">
          {resetDone && (
            <p className="mb-3 text-sm font-semibold">{dict.accountResetDone}</p>
          )}
          <div className="flex flex-wrap gap-2 text-sm">
            <button
              type="button"
              onClick={() => setMode("signin")}
              className={`rounded-full border px-3 py-1.5 font-semibold ${mode === "signin" ? "opacity-100" : "opacity-60"}`}
            >
              {dict.accountSignIn}
            </button>
            <button
              type="button"
              onClick={() => setMode("create")}
              className={`rounded-full border px-3 py-1.5 font-semibold ${mode === "create" ? "opacity-100" : "opacity-60"}`}
            >
              {dict.accountCreate}
            </button>
            <button
              type="button"
              onClick={() => setMode("forgot")}
              className={`rounded-full border px-3 py-1.5 font-semibold ${mode === "forgot" ? "opacity-100" : "opacity-60"}`}
            >
              {dict.accountForgot}
            </button>
          </div>

          {mode === "forgot" ? (
            <div className="mt-3 flex flex-col gap-2">
              <label className="text-sm font-semibold" htmlFor="account-reset-email">
                {dict.accountEmail}
              </label>
              <input
                id="account-reset-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                dir="ltr"
              />
              <label className="text-sm font-semibold" htmlFor="account-reset-code">
                {dict.accountResetCode}
              </label>
              <input
                id="account-reset-code"
                type="text"
                autoComplete="off"
                value={resetCodeInput}
                onChange={(e) => setResetCodeInput(e.target.value)}
                className={inputClass}
                dir="ltr"
              />
              <label className="text-sm font-semibold" htmlFor="account-reset-new">
                {dict.accountPassword}
              </label>
              <input
                id="account-reset-new"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={dict.accountPasswordPlaceholder}
                className={inputClass}
              />
              <div>
                <button
                  type="button"
                  onClick={doReset}
                  disabled={busy || !email.trim() || !resetCodeInput.trim() || newPassword.length < 12}
                  className={buttonClass}
                >
                  {dict.accountReset}
                </button>
              </div>
              {/* v2.23 (F7): a disabled Reset password must say why. */}
              {!busy &&
                (!email.trim() || !resetCodeInput.trim() || newPassword.length < 12) && (
                  <p className="mt-2 text-xs opacity-70">{dict.enterResetDetailsFirst}</p>
                )}
              <p className="text-xs opacity-70">{dict.accountResetCodeWhat}</p>
            </div>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              <label className="text-sm font-semibold" htmlFor="account-email">
                {dict.accountEmail}
              </label>
              <input
                id="account-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                dir="ltr"
              />
              <label className="text-sm font-semibold" htmlFor="account-password">
                {dict.accountPassword}
              </label>
              <input
                id="account-password"
                type="password"
                autoComplete={mode === "create" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={dict.accountPasswordPlaceholder}
                className={inputClass}
              />
              <div>
                <button
                  type="button"
                  onClick={() => void doAuth(mode === "create" ? "register" : "login")}
                  disabled={busy || !email.trim() || password.length < 12}
                  className={buttonClass}
                >
                  {mode === "create" ? dict.accountCreate : dict.accountSignIn}
                </button>
              </div>
              {/* v2.23 (F7): a disabled Sign in / Create account must say why. */}
              {!busy && (!email.trim() || password.length < 12) && (
                <p className="mt-2 text-xs opacity-70">{dict.enterAccountDetailsFirst}</p>
              )}
              <p className="text-xs opacity-70">
                {mode === "create" ? dict.accountHaveAccount : dict.accountNeedAccount}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-3">
          <p className="text-sm">
            <span className="opacity-70">{dict.accountSignedInAs} </span>
            <span className="font-semibold" dir="ltr">{me.account?.email}</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={doLogout} disabled={busy} className={buttonClass}>
              {dict.accountSignOut}
            </button>
            <button type="button" onClick={doNewResetCode} disabled={busy} className={buttonClass}>
              {dict.accountNewResetCode}
            </button>
            {/* Phase 4 (O3): the return path to the Organizer Home.
                It lives in this signed-in branch only — an anonymous
                visitor never sees this block, so the link can never
                appear to them, and the public front door (/) stays
                untouched. Same words as the home's own title, so the
                host recognises it as the same place. */}
            <Link href="/home" className={buttonClass}>
              {dict.homeTitle}
            </Link>
          </div>
          <p className="mt-1 text-xs opacity-70">{dict.accountNewResetCodeWhat}</p>

          {freshResetCode && (
            <div className="mt-3">
              <p className="text-sm font-semibold">{dict.accountResetCode}</p>
              <p className="mt-1 text-sm opacity-70">{dict.accountResetCodeWhat}</p>
              <div
                className="mt-2 flex items-center gap-2 rounded-xl border px-3 py-2"
                style={{ background: "var(--chrome-surface)", borderColor: `${theme.gold}44` }}
              >
                <code className="min-w-0 flex-1 break-all text-sm" dir="ltr">
                  {freshResetCode}
                </code>
                <CopyButton text={freshResetCode} label={dict.copyCode} />
              </div>
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={resetCodeSaved}
                  onChange={(e) => setResetCodeSaved(e.target.checked)}
                />
                {dict.accountResetCodeSaved}
              </label>
            </div>
          )}

          {!isDemo && claimed === false && (
            <div className="mt-4">
              <p className="text-sm font-semibold">{dict.accountClaim}</p>
              <p className="mt-1 text-sm opacity-70">{dict.accountClaimWhat}</p>
              {!getHostSecret(event.id) && (
                <input
                  type="text"
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value)}
                  placeholder={dict.recoveryCodeLabel}
                  aria-label={dict.recoveryCodeLabel}
                  className={`${inputClass} mt-2`}
                  dir="ltr"
                />
              )}
              <div className="mt-2">
                <button
                  type="button"
                  onClick={doClaim}
                  disabled={busy}
                  className={buttonClass}
                >
                  {dict.accountClaim}
                </button>
              </div>
              {claimOther && (
                <p className="mt-2 text-sm font-semibold">{dict.accountClaimedByOther}</p>
              )}
            </div>
          )}
          {!isDemo && claimed === true && (
            <p className="mt-3 text-sm font-semibold">{dict.accountClaimed}</p>
          )}

          {sessions.length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-semibold">{dict.accountSessions}</p>
              <ul className="mt-2 flex flex-col gap-2">
                {sessions.map((s) => (
                  <li
                    key={s.id}
                    className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-sm"
                    style={{ borderColor: `${theme.gold}44` }}
                  >
                    <span className="min-w-0 flex-1 break-all">
                      {/* R13a: the stored label is the raw user-agent
                          string — parse it at display time ("Chrome on
                          Linux"), never show the raw UA. */}
                      {formatDeviceLabel(s.deviceLabel) || s.id.slice(0, 8)}
                      {s.current ? ` · ${dict.accountCurrentDevice}` : ""}
                      {/* Last seen is the only way to tell two sessions
                          apart when their labels match (the label is
                          the parsed browser + OS — "Chrome on Linux" —
                          so two logins from one browser read
                          identically). The date uses the same localised
                          formatter as every event date in the product. */}
                      <span className="block text-xs opacity-70">
                        {dict.accountLastSeen}{" "}
                        {formatEventDateTime(new Date(s.lastSeenAt), lang)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void doRevokeSession(s.id, s.current)}
                      className="rounded-full border px-3 py-1 text-xs font-semibold"
                    >
                      {dict.accountRevoke}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
