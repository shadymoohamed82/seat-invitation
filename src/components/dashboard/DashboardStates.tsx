"use client";

/**
 * Dashboard non-dashboard states (Wave 3 split of Dashboard.tsx) —
 * the deleted-event screen, the load-error screen, and the skeleton
 * shaped like the dashboard. Moved verbatim; no copy change.
 */
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { VerdictLine } from "@/components/shared/room-state";
import { useLang } from "@/components/LanguageProvider";
import { LoadingRegion, Skeleton } from "@/components/shared/loading";
import cmd from "@/components/organizer/command-center.module.css";
import { accessRoleBanner } from "@/lib/shared/share-link";
import OrganizerShell from "@/components/organizer/OrganizerShell";

export function DeletedView({ eventName }: { eventName: string }) {
  const { dict } = useLang();
  // v2.4 (item 5): this event was already deleted — plain language,
  // with the event name when known, instead of a bare error.
  return (
    <main className="mx-auto max-w-3xl px-4 pt-16 text-center">
      <p className="chrome-title text-3xl">
        {dict.eventDeletedTitle}
      </p>
      {eventName && (
        <p className="mt-4 text-sm chrome-ink-2">
          {dict.eventDeletedWhy.replace("{name}", eventName)}
        </p>
      )}
      <p className="mt-8"><Link href="/home" className="btn-primary inline-block rounded-full px-5 py-3 text-sm font-bold">{dict.navOrganizerHome}</Link></p>
    </main>
  );
}

export function LoadErrorView({
  error,
  onRetry,
}: {
  error: string;
  /**
   * S-27 (L-11): retry that re-runs the dashboard load. The caller
   * (Dashboard) owns the load, so it owns wiring this — until it
   * does, the button is not rendered and the screen keeps its
   * existing refresh next-step.
   */
  onRetry?: () => void;
}) {
  // v2.23 (F8): a load failure says WHAT (the title), WHY (the
  // server could not be reached) and WHAT NEXT (refresh) — never
  // the bare one-liner it used to be.
  const { dict } = useLang();
  return (
    <main className="mx-auto max-w-3xl px-4 pt-16 text-center">
      <p className="font-semibold">{error}</p>
      <p className="mt-2 text-sm chrome-ink-2">{dict.loadFailedWhy}</p>
      <p className="mt-1 text-sm font-semibold">{dict.loadFailedNext}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="btn-secondary mt-6 min-h-11 rounded-full border px-5 py-2.5 text-sm font-bold"
        >
          {dict.tryAgain}
        </button>
      )}
      <p className="mt-6"><Link href="/home" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">{dict.navOrganizerHome}</Link></p>
    </main>
  );
}

export function DashboardSkeleton() {
  // Tier 0+2: nothing for 200 ms, then a skeleton shaped like
  // the Home room that actually arrives — occasion bar, verdict
  // line, fact line, Needs-you rows, bento room cards (Guests
  // wide). The old shape (constellation + four KPI tiles + three
  // tall cards) described a dashboard deleted rounds ago and
  // jumped on swap. The wait is named for screen readers.
  const { dict } = useLang();
  // Shell inside the delay: tier 0 renders NOTHING (no empty
  // shell div, no theme-derived output); after 200 ms the
  // skeleton arrives inside the one organizer identity.
  // Product41: no blank first paint — the shaped skeleton is
  // the first frame (rail + verdict + counters + needs rows in
  // the exact dashboard geometry), so arrival replaces shape
  // with content and nothing jumps. It carries no theme-derived
  // output: token surfaces only, no inline theme background.
  return (
    <OrganizerShell>
    <div className={cmd.root}>
    <div aria-hidden="true" className="fixed inset-y-0 start-0 z-50 hidden w-64 bg-[var(--scene-deep)] px-3 py-5 lg:block">
      <Skeleton className="h-6 w-32 rounded-lg" />
      {[0,1,2,3].map((i) => <Skeleton key={i} className={`${i ? "mt-3" : "mt-8"} h-11 w-full rounded-xl`} />)}
    </div>
    <main className="host-interior min-h-screen px-4 pb-16 pt-5 sm:px-6 lg:ps-72 lg:pt-8">
      <LoadingRegion label={dict.dashboardLoading}>
      <div className="flex items-center gap-3">
        <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
        <Skeleton className="h-6 w-3/5 rounded-xl" />
        <Skeleton className="ms-auto h-11 w-24 shrink-0 rounded-full" />
      </div>
      <Skeleton className="mt-8 h-5 w-24 rounded-full" />
      <Skeleton className="mt-2 h-8 w-4/5 max-w-md rounded-xl" />
      <Skeleton className="mt-2 h-4 w-3/5 rounded-full" />
      <Skeleton className="mt-6 h-12 w-full rounded-full" />
      <div className="mt-8 space-y-3">
        <Skeleton className="h-4 w-28 rounded-full" />
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-11 w-full rounded-xl" />
      </div>
      </LoadingRegion>
    </main>
    </div>
    </OrganizerShell>
  );
}

/**
 * R2-6: deputy/host labelled on open — the deputy link looks like
 * the host link, so the dashboard says which one was opened.
 * Demo/public see neither (accessRoleBanner decides).
 */
export function AccessRoleBanner({ callerRole, isDemo }: { callerRole: "host" | "deputy" | null | undefined; isDemo: boolean }) {
  const { dict } = useLang();
  const role = accessRoleBanner(callerRole, isDemo);
  if (role === "deputy") {
    return (
      <p className="card-admin mt-4 p-3 text-sm" role="status">
        <span className="font-bold">{dict.accessBannerDeputy}</span>
        <span className="chrome-ink-2"> — {dict.accessBannerDeputyWhat}</span>
      </p>
    );
  }
  if (role === "host") {
    return <p className="mt-4 text-sm font-bold" role="status">{dict.accessBannerHost}</p>;
  }
  return null;
}

/** Transient "Saved ✓" after a settings save — silent success
 * read as "did it save?"; failures show the notice instead. */
export function SavedFeedback({ savedAt }: { savedAt: number | null }) {
  const { dict } = useLang();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!savedAt) { setShown(false); return; }
    setShown(true);
    const t = setTimeout(() => setShown(false), 4000);
    return () => clearTimeout(t);
  }, [savedAt]);
  if (!shown) return null;
  return (
    /* S6 feedback at point of action: a fixed pill above the room
       bar, visible wherever the organizer is scrolled in the room —
       page-top text read as no feedback at all on a phone. */
    <p role="status" data-saved-feedback
      className="card pointer-events-none fixed bottom-24 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold shadow-xl lg:bottom-8">
      {/* Calm drawn check (motion patterns); words unchanged,
          the glyph became a stroke that settles, no fanfare. */}
      <span aria-hidden className="motion-success-check">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path className="motion-success-check-path" pathLength={1}
            d="M2.5 7.5 5.5 10.5 11.5 3.5" stroke="currentColor"
            strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      {dict.savedFeedback}
    </p>
  );
}

/** Phase verdict when counts earn no headline. */
export function PhaseLine({ phase }: { phase: "before" | "during" | "after" }) {
  const { dict } = useLang();
  const label = phase === "before" ? dict.phaseBefore : phase === "during" ? dict.phaseDuring : dict.phaseAfter;
  return <VerdictLine dataAttrs={{ "data-phase-line": phase }}>{label}</VerdictLine>;
}

/** Draft publish entry: only when server resolved a publish href. No price here. */
export function PublishDraftBanner({ href }: { href: string }) {
  const { dict } = useLang();
  return (
    <section data-publish-draft className="card-admin mt-6 p-5" aria-label={dict.draftOpenButton}>
      <p className="eyebrow">{dict.openEventDraftBadge}</p>
      <h2 className="mt-2 chrome-title text-2xl">{dict.openEventTitle}</h2>
      <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">{dict.openEventSaved}</p>
      <Link href={href} className="btn-primary mt-4 inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide">{dict.draftOpenButton}</Link>
    </section>
  );
}

const FOLD_HASHES = new Set(["#vip", "#dashboard-seating", "#place-hall", "#hall", "#swap"]);
/** Hall + seating behind one fold; legacy hashes open it. */
export function HallSeatingFold({ children }: { children: ReactNode }) {
  const { dict } = useLang();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const openForHash = () => { if (FOLD_HASHES.has(window.location.hash)) setOpen(true); };
    openForHash();
    window.addEventListener("hashchange", openForHash);
    return () => window.removeEventListener("hashchange", openForHash);
  }, []);
  return (
    <details data-hall-seating-fold open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="chrome-border mt-6 border-t">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between py-2 text-sm font-bold [&::-webkit-details-marker]:hidden">
        {dict.hallSeatingFold}<span aria-hidden className="chrome-ink-2">⌄</span>
      </summary>
      {children}
    </details>
  );
}
