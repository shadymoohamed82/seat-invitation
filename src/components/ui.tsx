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
    return <span className="h-7 w-7 shrink-0 rounded-full border border-current opacity-0" aria-hidden />;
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
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-current opacity-80 transition hover:opacity-100 focus-visible:opacity-100"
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
 * Skeleton loading block — the shimmer placeholder (researched: skeletons
 * beat spinners because they show the page's shape, so nothing jumps
 * when the real content arrives). Colours come from CSS vars so the
 * shimmer adapts to light AND dark; the animation stops entirely under
 * prefers-reduced-motion (see globals.css). role="status" so a screen
 * reader announces loading instead of silence.
 */
export function Skeleton({ className = "" }: { className?: string }) {
  const { dict } = useLang();
  return (
    <div
      role="status"
      aria-label={dict.loading}
      className={`skeleton ${className}`}
    />
  );
}

/**
 * L-01 (full-team round, Phase 2): the 16 px inline spinner shared
 * by every pending button in the product — Tailwind animate-spin, no
 * new CSS. Under prefers-reduced-motion it is a static ring
 * (motion-reduce:animate-none); the .btn-shimmer sweep is already
 * disabled there by globals.css. A pending button keeps its colour,
 * gains this spinner + the sweep, and names the specific verb.
 */
export function PendingSpinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
    />
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const { dict } = useLang();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }}
      className="rounded-full border px-3 py-1.5 text-xs font-semibold transition hover:opacity-80"
      aria-live="polite"
    >
      {copied ? dict.copied : label}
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
      className="mt-4 flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-start"
    >
      <span aria-hidden className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-700 text-sm font-bold text-white">
        !
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-red-900">{title}</p>
        {reason && <p className="mt-1 text-sm text-red-900/80">{reason}</p>}
        {action && <p className="mt-1 text-sm font-semibold text-red-900">{action}</p>}
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={retryBusy}
            className="mt-3 rounded-full border border-red-800 px-4 py-2 text-sm font-bold text-red-900 disabled:opacity-50"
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
          className="shrink-0 rounded-full px-2 py-1 text-sm font-bold text-red-900"
        >
          ✕
        </button>
      )}
    </div>
  );
}
