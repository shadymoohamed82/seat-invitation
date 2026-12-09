"use client";

/**
 * Dashboard non-dashboard states (Wave 3 split of Dashboard.tsx) —
 * the deleted-event screen, the load-error screen, and the skeleton
 * shaped like the dashboard. Moved verbatim; no copy change.
 */
import { useLang } from "@/components/LanguageProvider";
import { Skeleton } from "@/components/ui";

export function DeletedView({ eventName }: { eventName: string }) {
  const { dict } = useLang();
  // v2.4 (item 5): this event was already deleted — plain language,
  // with the event name when known, instead of a bare error.
  return (
    <main className="mx-auto max-w-3xl px-4 pt-16 text-center">
      <p className="font-serif text-3xl font-semibold">
        {dict.eventDeletedTitle}
      </p>
      {eventName && (
        <p className="mt-4 text-sm opacity-80">
          {dict.eventDeletedWhy.replace("{name}", eventName)}
        </p>
      )}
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
      <p className="mt-2 text-sm opacity-80">{dict.loadFailedWhy}</p>
      <p className="mt-1 text-sm font-semibold">{dict.loadFailedNext}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-6 rounded-full border px-5 py-2.5 text-sm font-bold"
        >
          {dict.tryAgain}
        </button>
      )}
    </main>
  );
}

export function DashboardSkeleton() {
  // D15 (market readiness): a labelled wait — "Loading your
  // evening…" — reads as intentional; a bare skeleton reads as
  // broken. The label is the dictionary's, in the current language.
  const { dict } = useLang();
  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8" aria-busy="true">
      <p className="text-center text-sm font-semibold opacity-70" role="status">
        {dict.dashboardLoading}
      </p>
      <div className="mt-4 flex items-start justify-between gap-4">
        <div className="flex-1">
          <Skeleton className="h-3 w-32 rounded-full" />
          <Skeleton className="mt-2 h-10 w-3/4 rounded-2xl" />
          <Skeleton className="mt-2 h-4 w-1/2 rounded-2xl" />
        </div>
        <Skeleton className="h-7 w-20 shrink-0 rounded-full" />
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
      <Skeleton className="mt-3 h-72 rounded-2xl" />
      <Skeleton className="mt-6 h-40 rounded-2xl" />
      <Skeleton className="mt-6 h-40 rounded-2xl" />
    </main>
  );
}
