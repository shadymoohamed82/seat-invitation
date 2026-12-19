"use client";
/**
 * ONE calm smart strip on the organizer home, directly under
 * "Needs you" — where the organizer actually works. It shows a
 * single ranked next-best-action (smart-strip-view.ts) with the
 * why in plain words and one tap into the existing flow that
 * owns the decision. Dismissing ("Not now") reveals the next
 * suggestion; the dismissal is remembered on this device by
 * signature (kind + event + triggering count), so the same
 * suggestion does not nag, but a changed count speaks again.
 *
 * This strip REPLACES the two demoted generic assistant cards
 * that used to sit below the events (the journey strip mount and
 * the agent entry card): one intelligent surface in the work,
 * not two brochures under it. Nothing here applies, approves or
 * sends — every action is a link to the existing human flow.
 * The page's one gold stays on "New event"; this action is quiet
 * (Waheed 60-30-10, one distinct element per screen).
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, X } from "lucide-react";
import type { Lang } from "@/lib/i18n-core";
import { smartStripCopy, type SmartSuggestion } from "./smart-strip-view";

const DISMISSED_KEY = "seat-smart-strip-dismissed";

function readDismissed(): string[] {
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

export default function SmartStrip({
  lang,
  suggestions,
}: {
  lang: Lang;
  suggestions: SmartSuggestion[];
}) {
  const copy = smartStripCopy(lang);
  // Start empty so server and first client render agree; the
  // remembered dismissals load right after mount.
  const [dismissed, setDismissed] = useState<string[] | null>(null);
  useEffect(() => {
    setDismissed(readDismissed());
  }, []);

  if (dismissed === null) return null;
  const current = suggestions.find((s) => !dismissed.includes(s.id));
  if (!current) return null;

  const dismiss = () => {
    const next = [...dismissed, current.id].slice(-50);
    setDismissed(next);
    try {
      window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    } catch {
      // Private mode: dismissal still holds for this visit.
    }
  };

  return (
    <section
      data-smart-strip={current.kind}
      className="chrome-card mt-4 p-4"
      aria-label={copy.stripLabel}
    >
      <div className="flex items-start gap-3">
        <Sparkles aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold">
            <bdi>{current.title}</bdi>
          </h2>
          <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">
            <bdi>{current.why}</bdi>
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Link
              href={current.href}
              className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-5 py-2 text-sm font-bold"
            >
              {current.action}
            </Link>
            <Link
              href="/prepared#waiting"
              className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
            >
              {copy.allTools}
            </Link>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={copy.dismiss}
          title={copy.dismiss}
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full"
        >
          <X aria-hidden className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
