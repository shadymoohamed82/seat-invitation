"use client";

/** Small shared client bits: copy-link button, countdown, hold timer. */
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Monitor, Sun } from "lucide-react";
import { useLang } from "./LanguageProvider";

/**
 * Digits inside a serif or script face (v2.4, item 7).
 *
 * Cormorant Garamond's 1 reads as I and its 0 reads as o — "Probe
 * Guest 1" rendered as "Probe Guest I", "Still waiting (0)" as
 * "Still waiting (o)". Great Vibes (the invitation's script face)
 * draws its own stylised digits too. Any user-entered text rendered
 * in a serif or script face (event names, guest names) gets its Latin
 * digit runs wrapped in a sans tabular span, so the digits stay
 * digits. Arabic-Indic digits (٠-٩) are NOT wrapped: they belong to
 * the Arabic faces (Amiri/Cairo) and read correctly there.
 */
export function SansDigits({ text }: { text: string }) {
  const parts = text.split(/([0-9]+)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^[0-9]+$/.test(part) ? (
          <span key={i} className="font-sans tabular-nums">
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

/**
 * Theme toggle — light / dark / system, cycling in that order.
 *
 * Researched pattern (next-themes): the server does not know the
 * theme, so the control renders only after mount — otherwise the
 * server HTML (no icon) and the client HTML (sun/moon) mismatch and
 * React warns. The choice is persisted by next-themes (localStorage)
 * and "System" follows the OS until the user picks otherwise.
 */
export function ThemeToggle() {
  const { dict } = useLang();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) {
    // Same size as the real button, so the header never jumps.
    return <span className="h-11 w-11 shrink-0 rounded-full border border-current opacity-0" aria-hidden />;
  }
  const order = ["light", "dark", "system"] as const;
  const current = (order as readonly string[]).includes(theme ?? "")
    ? (theme as (typeof order)[number])
    : "system";
  const next = order[(order.indexOf(current) + 1) % order.length];
  const label =
    current === "light"
      ? dict.themeLight
      : current === "dark"
        ? dict.themeDark
        : dict.themeSystem;
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      title={`${dict.themeMode}: ${label}`}
      aria-label={`${dict.themeMode}: ${label}`}
      className="chrome-ink-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-current transition"
    >
      {/* L-12(b): the sun/moon icon cross-fades 200 ms (opacity only,
          the L-12 curve) instead of swapping. All three icons stay
          mounted, stacked; only the current one is opaque. */}
      <span className="relative block h-4 w-4" aria-hidden>
        <Sun
          className="theme-icon absolute inset-0 h-4 w-4"
          style={{ opacity: current === "light" ? 1 : 0 }}
          aria-hidden
        />
        <Moon
          className="theme-icon absolute inset-0 h-4 w-4"
          style={{ opacity: current === "dark" ? 1 : 0 }}
          aria-hidden
        />
        <Monitor
          className="theme-icon absolute inset-0 h-4 w-4"
          style={{ opacity: current === "system" ? 1 : 0 }}
          aria-hidden
        />
      </span>
    </button>
  );
}

/**
 * Named wait timeouts (S-27 / L-11) — every async wait in the product
 * ends, one way or another, within its named timeout: either the
 * answer arrives, or the caller shows the ErrorNotice shape with a
 * retry. No wait is open-ended.
 *
 *  - loads (invite, dashboard, event pickers, rules, guest list): 10 s
 *  - check-in waits (scan / typed code / manual / PIN): 15 s
 *  - saves (duplicate, guests, resend, host-gate recovery/create,
 *    seating rules): 15 s
 * Vision (30 s) is the speed worker's surface, not this one.
 */
export const LOAD_TIMEOUT_MS = 10_000;
export const INVITE_LOAD_TIMEOUT_MS = LOAD_TIMEOUT_MS;
export const DASHBOARD_LOAD_TIMEOUT_MS = LOAD_TIMEOUT_MS;
export const CHECKIN_TIMEOUT_MS = 15_000;
export const SAVE_TIMEOUT_MS = 15_000;

/** Thrown by fetchWithTimeout when the named timeout fires. */
export class WaitTimeoutError extends Error {
  readonly timeoutMs: number;
  constructor(timeoutMs: number) {
    super(`Timed out after ${timeoutMs}ms`);
    this.name = "WaitTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

export function isTimeoutError(err: unknown): boolean {
  return (
    err instanceof WaitTimeoutError ||
    (err instanceof Error && err.name === "TimeoutError") ||
    (typeof DOMException !== "undefined" &&
      err instanceof DOMException &&
      err.name === "TimeoutError")
  );
}

/**
 * fetch with a named timeout: the request is aborted at `timeoutMs`
 * and the caller gets a WaitTimeoutError (not a bare AbortError, so
 * a timeout is distinguishable from a network failure — a timeout
 * gets an error + retry, a network failure on check-in gets the
 * offline outbox instead).
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) throw new WaitTimeoutError(timeoutMs);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A timeout signal for calls that do not go through fetch directly
 * (hostFetch forwards RequestInit, so the signal rides along).
 * The caller checks `timedOut()` in its catch to tell a timeout
 * from any other failure, and MUST call `done()` (success or
 * failure) so the timer never fires after the wait is over.
 */
export function startWaitTimeout(timeoutMs: number): {
  signal: AbortSignal;
  done: () => void;
  timedOut: () => boolean;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    done: () => clearTimeout(timer),
    timedOut: () => controller.signal.aborted,
  };
}

/**
 * Loading tiers live in the shared leaf (R2-5): Skeleton +
 * PendingHairline re-exported here so existing callers keep one
 * import path. PendingSpinner is the retired name — it now renders
 * the tier-1 gold hairline, never a spinner; new code should import
 * PendingHairline from "@/components/shared/loading".
 */
export { Skeleton, PendingHairline } from "./shared/loading";
export { PendingHairline as PendingSpinner } from "./shared/loading";

/**
 * The one honest copy (R1 sweep): resolves true only when the text
 * actually landed — clipboard API first, legacy fallback second
 * (it reports refusal by returning false and can throw; a missing
 * clipboard is a failure, never a silent no-op). Every copy button
 * uses this and names dict.copyFailed on false; the text stays on
 * screen to copy by hand and the button stays live as the retry.
 */
export async function copyTextHonestly(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    try {
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      ta.remove();
    }
  }
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const { dict } = useLang();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      onClick={async () => {
        // Copy honesty (WebhookSection/TeamPanel precedent): this
        // button carries host/door/guest links and shown-once
        // reset/recovery codes, so "Copied" may only follow a copy
        // that actually landed.
        const ok = await copyTextHonestly(text);
        setState(ok ? "copied" : "failed");
        if (ok) window.setTimeout(() => setState("idle"), 2000);
      }}
      className="chrome-btn-secondary px-3 py-1.5 text-xs font-semibold transition"
      aria-live="polite"
    >
      {state === "copied" ? dict.copied
        : state === "failed" ? dict.copyFailed : label}
    </button>
  );
}

/** The hold lasts 5 minutes (HOLD_MINUTES default in src/lib/booking.ts). */
export const HOLD_TOTAL_SECONDS = 300;

/** mm:ss countdown to a server-provided expiry. Calls onExpire once at 0. */
export function HoldTimer({
  expiresAt,
  onExpire,
}: {
  expiresAt: string;
  onExpire: () => void;
}) {
  const { dict } = useLang();
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)),
  );
  useEffect(() => {
    const id = window.setInterval(() => {
      const left = Math.max(
        0,
        Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000),
      );
      setRemaining(left);
      if (left <= 0) {
        window.clearInterval(id);
        onExpire();
      }
    }, 500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiresAt]);
  const mm = String(Math.floor(remaining / 60)).padStart(2, "0");
  const ss = String(remaining % 60).padStart(2, "0");
  // L-04: the countdown is drawn as well as told — a gold underline
  // drains left-to-right over the 5 minutes (scaleX driven by the
  // same `remaining` value, no new timer, no fake progress: it IS
  // the countdown). At 60 s the text BECOMES the warning (the mm:ss
  // goes away) in burgundy. The underline transition lives in
  // globals.css (.hold-underline) so reduced-motion can stop it.
  const urgent = remaining <= 60;
  return (
    <span className="relative inline-block font-semibold tabular-nums" dir="ltr">
      <span className={urgent ? "text-burgundy" : undefined}>
        {urgent ? dict.holdOneMinuteLeft : `${dict.heldForYou} — ${mm}:${ss}`}
      </span>
      <span
        aria-hidden
        className="hold-underline absolute inset-x-0 -bottom-1 h-0.5 origin-left bg-gold"
        style={{ transform: `scaleX(${remaining / HOLD_TOTAL_SECONDS})` }}
      />
    </span>
  );
}

/**
 * Error notice — NN/g error-message guidelines (heuristic #9: help users
 * recognise, diagnose and recover from errors).
 *
 * Every error shows three things, in plain language, next to the thing
 * that failed — never a bare "something went wrong", never a modal:
 *   1. WHAT happened (title)
 *   2. WHY it happened (reason)
 *   3. WHAT TO DO NEXT (action)
 * The indicator is redundant (icon + bold text + border), never colour
 * alone. The user's input is preserved — the notice never clears a form.
 * S-27 (L-11): when `onRetry` is given, a "Try again" button sits
 * beside the failure and re-runs the same call — never a full page
 * reload as the only path. The button uses the existing dictionary
 * string (no new wording); `retryBusy` disables it while the retry
 * itself is in flight.
 */
export function ErrorNotice({
  title,
  reason,
  action,
  onDismiss,
  onRetry,
  retryBusy,
}: {
  title: string;
  reason?: string;
  action?: string;
  onDismiss?: () => void;
  onRetry?: () => void;
  retryBusy?: boolean;
}) {
  const { dict } = useLang();
  return (
    <div
      role="alert"
      className="chrome-danger mt-4 flex items-start gap-3 rounded-2xl border p-4 text-start"
    >
      <span aria-hidden className="chrome-danger-solid mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold">
        !
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        {reason && <p className="mt-1 text-sm">{reason}</p>}
        {action && <p className="mt-1 text-sm font-semibold">{action}</p>}
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={retryBusy}
            className="pill-action chrome-danger mt-3 rounded-full border px-4 py-2 text-sm font-bold disabled:opacity-50"
          >
            {dict.tryAgain}
          </button>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dict.dismiss}
          className="pill-action min-w-11 shrink-0 rounded-full px-2 py-1 text-sm font-bold"
        >
          ✕
        </button>
      )}
    </div>
  );
}

/**
 * The one load-failure shape: a load that failed is not an empty
 * list/form — loadFailedTitle/Why (EN/AR) + Try again re-running
 * the same load in place. Every surface whose load can fail
 * renders this instead of returning silently.
 */
export function LoadFailedNotice({
  onRetry,
  retryBusy,
}: {
  onRetry: () => void;
  retryBusy?: boolean;
}) {
  const { dict } = useLang();
  return (
    <ErrorNotice title={dict.loadFailedTitle} reason={dict.loadFailedWhy}
      onRetry={onRetry} retryBusy={retryBusy} />
  );
}
