"use client";

/**
 * ExitCreation — the labelled way out of /events/new (clarity
 * slice B). Leaving was browser-back only, with the draft's
 * fate unstated; no draft persists, so the note says so
 * plainly. The wayfinding frame above stays the nav — this is
 * the deliberate "stop creating" door. Quiet, never gold: the
 * one distinct element remains finishing the event.
 */
import Link from "next/link";
import { X } from "lucide-react";
import type { Dict } from "@/lib/i18n-client";

export default function ExitCreation({
  dict,
  signedIn,
}: {
  dict: Dict;
  signedIn: boolean;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
      <Link
        href={signedIn ? "/home" : "/"}
        className="quiet-link inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold"
      >
        <X aria-hidden size={16} />
        <span>{dict.newEventExit}</span>
      </Link>
      <p className="chrome-ink-2 text-sm">{dict.newEventExitWhat}</p>
    </div>
  );
}
