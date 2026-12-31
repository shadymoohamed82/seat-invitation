"use client";

/**
 * Sign-in / create-account form for the Organizer Home (Phase 4, O2).
 *
 * A visitor without a session gets a clear path, never a dead end:
 * sign in with the account that owns their events, or create one.
 * Claiming itself happens on an event's dashboard (it needs the
 * host link or the recovery code for that event) — the signed-out
 * copy above this form says so.
 *
 * Same endpoints and error shapes as the dashboard's AccountPanel
 * (POST /api/auth/login | /api/auth/register | /api/auth/reset,
 * noticeForCode on failure). Registration returns the reset code
 * ONCE: it is shown here with Copy until the host confirms they
 * saved it — the code is the only way back in after a forgotten
 * password, and there is no email reset. Step 4 adds the third
 * mode, "reset": the same no-email 12-char reset-code bridge the
 * dashboards already offer (email + reset code + new password),
 * surfaced here because a signed-out organizer who forgot their
 * password gets stuck exactly here, with no dashboard to reach.
 * On success the router refreshes, so the server component
 * re-renders with the session and the event list appears.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { localizedHref } from "@/lib/shared/public-lang";
import { CopyButton, ErrorNotice, SAVE_TIMEOUT_MS, startWaitTimeout } from "@/components/ui";
import { noticeForCode } from "@/lib/error-ui";
import SocialSignInButtons from "@/components/SocialSignInButtons";
import { PasswordToggle, RoomField } from "@/components/shared/room-state";

export default function HomeSignInForm({
  nextPath = null,
  socialSignInEnabled = false,
}: {
  /** Market journey: where the visitor was headed — honoured
   * after sign-in/register (already safeNextPath-validated). */
  nextPath?: string | null;
  /** Server-read AUTH_BETTER_ENABLED (ci318-b): while off the
   * social buttons never probe the status endpoint. */
  socialSignInEnabled?: boolean;
}) {
  const { dict, lang } = useLang();
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "create" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetCodeInput, setResetCodeInput] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetDone, setResetDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState<{
    title: string;
    reason?: string;
    action?: string;
  } | null>(null);
  const [freshResetCode, setFreshResetCode] = useState<string | null>(null);
  // Register created the account but the session write failed:
  // the code below is still shown once, and the next step is
  // signing in — never a refresh that pretends to be signed in.
  const [sessionFailed, setSessionFailed] = useState(false);

  function continueOnward() {
    if (nextPath) router.push(nextPath);
    else router.refresh();
  }

  async function doAuth(kind: "login" | "register"): Promise<void> {
    if (!email.trim() || !password || busy) return;
    setBusy(true);
    setNotice(null);
    // S-27 (L-11): the sign-in save ends within 15 s.
    const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
    try {
      const res = await fetch(`/api/auth/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: wait.signal,
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        resetCode?: unknown;
        account?: unknown;
        code?: string;
        sessionFailed?: unknown;
      };
      if (!res.ok ||
          (kind === "register" && typeof data.resetCode !== "string") ||
          !data.account || typeof data.account !== "object") {
        // Malformed 200: password + form stay; never march past
        // the once-shown reset code or claim a sign-in.
        setNotice(noticeForCode(dict, data.code, res.ok ? 0 : res.status));
        return;
      }
      // Registration shows the reset code ONCE — the host saves it
      // before the list appears. Sign-in goes straight to the list.
      if (kind === "register" && typeof data.resetCode === "string") {
        setSessionFailed(data.sessionFailed === true);
        setFreshResetCode(data.resetCode);
        setPassword("");
        return;
      }
      setPassword("");
      continueOnward();
    } catch {
      setNotice({
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
      });
    } finally {
      setBusy(false);
    }
  }

  async function doReset(): Promise<void> {
    // Step 4: mirrors AccountPanel's doReset exactly — same
    // endpoint, same body, same single-use code bridge (the reset
    // route revokes all sessions; a wrong code is a generic
    // refusal via noticeForCode, never an enumeration leak).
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
      const data = (await res.json().catch(() => ({}))) as
        { code?: string; reset?: unknown };
      if (!res.ok || data.reset !== true) {
        setNotice(noticeForCode(dict, data.code, res.ok ? 0 : res.status));
        return;
      }
      setResetDone(true);
      setNewPassword("");
      setResetCodeInput("");
      setMode("signin");
    } catch {
      setNotice({
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
      });
    } finally {
      setBusy(false);
    }
  }

  if (freshResetCode) {
    return (
      <section
        id="signin"
        className="home-anchor mt-8 scroll-mt-8 rounded-2xl border p-5"
        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
      >
        <h2 className="chrome-title text-2xl">
          {dict.accountResetCode}
        </h2>
        <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
          {dict.accountResetCodeWhat}
        </p>
        {sessionFailed && (
          <p className="mt-2 text-sm font-semibold leading-relaxed">
            {dict.accountCreatedSignInNext}
          </p>
        )}
        <p className="mt-3 font-mono text-lg font-boldst">
          {freshResetCode}
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <CopyButton text={freshResetCode} label={dict.copyCode} />
          <button
            type="button"
            onClick={() => {
              if (sessionFailed) {
                // No session exists: back to sign-in, email kept,
                // password re-entered by the host.
                setFreshResetCode(null);
                setSessionFailed(false);
                setMode("signin");
              } else {
                continueOnward();
              }
            }}
            className="btn-gold rounded-full px-5 py-3 text-sm font-bold"
          >
            {sessionFailed
              ? dict.homeResetSavedSignIn
              : dict.homeResetSavedContinue}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      id="signin"
      className="home-anchor mt-8 scroll-mt-8 rounded-2xl border p-5"
      style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
    >
     <form
      onSubmit={(e) => {
        e.preventDefault();
        if (mode === "reset") void doReset();
        else void doAuth(mode === "signin" ? "login" : "register");
      }}
     >
      <h2 className="chrome-title text-2xl">
        {mode === "signin"
          ? dict.homeSignInHeading
          : mode === "create"
            ? dict.accountCreate
            : dict.accountReset}
      </h2>
      {mode !== "reset" && (
        <SocialSignInButtons enabled={socialSignInEnabled} />
      )}
      {resetDone && (
        <p className="mt-3 text-sm font-semibold">{dict.accountResetDone}</p>
      )}
      <div className="mt-4 space-y-3">
        <RoomField id="home-signin-email" label={dict.accountEmail}
          error={notice ? notice.title : null}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            inputMode="email"
            className="block w-full rounded-xl border px-3 py-3 text-base font-normal"
            style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
          />
        </RoomField>
        {mode === "reset" ? (
          <>
            <label className="block text-sm font-semibold">
              {dict.accountResetCode}
              <input
                type="text"
                value={resetCodeInput}
                onChange={(e) => setResetCodeInput(e.target.value)}
                autoComplete="off"
                dir="ltr"
                className="mt-1 block w-full rounded-xl border px-3 py-3 text-base font-normal"
                style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
              />
            </label>
            <label className="block text-sm font-semibold">
              {dict.accountPassword}
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder={dict.accountPasswordPlaceholder}
                className="mt-1 block w-full rounded-xl border px-3 py-3 text-base font-normal"
                style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
              />
            </label>
            <p className="text-sm chrome-ink-2">{dict.accountResetCodeWhat}</p>
          </>
        ) : (
          <label className="block text-sm font-semibold">
            {dict.accountPassword}
            <span className="flex items-center gap-2">
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={
                mode === "signin" ? "current-password" : "new-password"
              }
              placeholder={mode === "create" ? dict.accountPasswordPlaceholder : undefined}
              className="mt-1 block min-w-0 flex-1 rounded-xl border px-3 py-3 text-base font-normal"
              style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
            />
            <PasswordToggle shown={showPassword} onToggle={() => setShowPassword((v) => !v)}
              showLabel={dict.passwordShow} hideLabel={dict.passwordHide} />
            </span>
            {mode === "create" && (
              <span className="mt-1 block text-xs font-normal chrome-ink-2">
                {dict.trustPasswordHint}
              </span>
            )}
          </label>
        )}
      </div>
      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={() => setNotice(null)}
        />
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {mode === "reset" ? (
          <>
            <button
              type="submit"
              disabled={
                busy ||
                !email.trim() ||
                !resetCodeInput.trim() ||
                newPassword.length < 12
              }
              className="btn-gold rounded-full px-5 py-3 text-sm font-bold"
            >
              {dict.accountReset}
            </button>
            <button
              type="button"
              onClick={() => setMode("signin")}
              className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
            >
              {dict.accountHaveAccount}
            </button>
          </>
        ) : (
          <>
            <button
              type="submit"
              disabled={busy || !email.trim() || !password || (mode === "create" && password.length < 12)}
              className="btn-gold rounded-full px-5 py-3 text-sm font-bold"
            >
              {mode === "signin" ? dict.accountSignIn : dict.accountCreate}
            </button>
            <button
              type="button"
              onClick={() =>
                setMode(mode === "signin" ? "create" : "signin")
              }
              className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
            >
              {mode === "signin"
                ? dict.accountNeedAccount
                : dict.accountHaveAccount}
            </button>
            {mode === "signin" && (
              <button
                type="button"
                onClick={() => setMode("reset")}
                className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
              >
                {dict.accountForgot}
              </button>
            )}
          </>
        )}
      </div>
      {/* v2.23 (F7): a disabled Reset password must say why. */}
      {mode === "reset" &&
        !busy &&
        (!email.trim() || !resetCodeInput.trim() || newPassword.length < 12) && (
          <p className="mt-2 text-sm chrome-ink-2">{dict.enterResetDetailsFirst}</p>
        )}
      {mode === "create" &&
        !busy &&
        (!email.trim() || password.length < 12) && (
          <p className="mt-2 text-sm chrome-ink-2">{dict.trustCreateDisabledWhy}</p>
        )}
      {mode === "signin" && !busy && (!email.trim() || !password) && (
        <p className="mt-2 text-sm chrome-ink-2">{dict.enterSignInDetailsFirst}</p>
      )}
      <p className="mt-4 text-xs leading-relaxed chrome-ink-2">
        {dict.trustSignInNote}{" "}
        <a href={localizedHref("/privacy", lang)} className="inline-flex min-h-11 items-center font-semibold underline">{dict.trustFooterPrivacy}</a>
        {" · "}
        <a href={localizedHref("/help", lang)} className="inline-flex min-h-11 items-center font-semibold underline">{dict.trustFooterHelp}</a>
      </p>
     </form>
    </section>
  );
}
