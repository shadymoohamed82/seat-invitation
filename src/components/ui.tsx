"use client";

/** Small shared client bits: copy-link button, countdown, hold timer. */
import { useEffect, useState } from "react";
import { useLang } from "./LanguageProvider";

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
          aria-label="Dismiss"
          className="shrink-0 rounded-full px-2 py-1 text-sm font-bold text-red-900"
        >
          ✕
        </button>
      )}
    </div>
  );
}
