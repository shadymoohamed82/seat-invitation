"use client";

/** Small shared client bits: copy-link button, countdown, hold timer. */
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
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
      {current === "light" ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : current === "dark" ? (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden>
          <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden>
          <rect x="2" y="4" width="20" height="13" rx="2" />
          <path d="M8 21h8M12 17v4" />
        </svg>
      )}
    </button>
  );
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
    >
      {copied ? dict.copied : label}
    </button>
  );
}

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
  return (
    <span className="font-semibold tabular-nums" dir="ltr">
      {dict.heldForYou} — {mm}:{ss}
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
 */
export function ErrorNotice({
  title,
  reason,
  action,
  onDismiss,
}: {
  title: string;
  reason?: string;
  action?: string;
  onDismiss?: () => void;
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
