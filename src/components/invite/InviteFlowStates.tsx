"use client";

/**
 * Guest journey — the early-return screens (Wave 3 split).
 *
 * The five screens InviteFlow.tsx used to return before the main
 * journey renders, moved out word for word: the host deleted the
 * event, a wrong/revoked link, the host removed this guest, a load
 * error, and the loading skeleton (shaped like the invitation — the
 * guest never sees a blank page while their link loads). No behaviour
 * change, no copy change.
 */
import { useEffect, useState } from "react";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { INVITE_LOAD_TIMEOUT_MS, ThemeToggle } from "@/components/ui";
import {
  DelayedLoading,
  LoadingRegion,
  Skeleton,
  TableConstellation,
} from "@/components/shared/loading";
import Link from "next/link";

function Toggles() {
  return (
    <div className="flex justify-end">
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <LanguageToggle />
      </div>
    </div>
  );
}

/** v2.4 (item 5): the host deleted this event. Plain language, in
 *  the guest's language, with the event name when known — never
 *  "An error occurred". */
export function DeletedInviteScreen({ eventName }: { eventName: string }) {
  const { dict } = useLang();
  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6 text-center">
      <Toggles />
      <p className="font-serif mt-10 text-3xl font-semibold">
        {dict.eventDeletedTitle}
      </p>
      {eventName && (
        <p className="mt-4 text-sm opacity-80">
          {dict.eventDeletedWhy.replace("{name}", eventName)}
        </p>
      )}
      <p className="mt-8"><Link href="/" className="text-sm font-semibold underline underline-offset-4">{dict.brand}</Link></p>
    </main>
  );
}

/** Lifecycle (L3+L2): the server closed this guest view itself
 *  (410 LINK_CLOSED — enforce mode, non-grandfathered). Calm
 *  closed words; this screen can never render while the flag is
 *  off, so it never promises a closure that has not happened. */
export function ClosedInviteScreen() {
  const { dict } = useLang();
  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6 text-center">
      <Toggles />
      <p className="font-serif mt-10 text-3xl font-semibold">
        {dict.lifecycleClosedTitle}
      </p>
      <p className="mx-auto mt-4 max-w-sm text-sm leading-relaxed opacity-80">
        {dict.lifecycleClosedBody}
      </p>
      <p className="mt-8"><Link href="/" className="text-sm font-semibold underline underline-offset-4">{dict.brand}</Link></p>
    </main>
  );
}

/** v2.5 (B): a wrong invite link / nonexistent event — its own
 *  screen, not the generic error. "The link may be mistyped,
 *  revoked by the host, or expired." */
export function InvalidLinkScreen() {
  const { dict } = useLang();
  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6 text-center">
      <Toggles />
      <p className="font-serif mt-10 text-3xl font-semibold">
        {dict.invalidLinkTitle}
      </p>
      <p className="mt-4 text-sm opacity-80">{dict.invalidLinkWhy}</p>
      <p className="mt-2 text-sm opacity-80">{dict.invalidLinkNext}</p>
      {/* R2-4: recovery lives at /invite/recover — one calm page,
          reached from where the problem is. No event context is
          known here (the token did not resolve), so no ?event=
          is carried and the phone path stays un-probeable. */}
      <p className="mt-8">
        <Link
          href="/invite/recover"
          className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold"
        >
          {dict.landingLostLink}
        </Link>
      </p>
    </main>
  );
}

/** v2.5 (B): the host removed this guest. Plain language, in the
 *  guest's language, with the guest + event names when known —
 *  never "Something went wrong". */
export function RemovedInviteScreen({
  eventName,
  guestName,
}: {
  eventName: string;
  guestName: string;
}) {
  const { dict } = useLang();
  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6 text-center">
      <Toggles />
      <p className="font-serif mt-10 text-3xl font-semibold">
        {dict.guestRemovedTitle}
      </p>
      {eventName && guestName && (
        <p className="mt-4 text-sm opacity-80">
          {dict.guestRemovedWhy
            .replace("{guest}", guestName)
            .replace("{event}", eventName)}
        </p>
      )}
    <p className="mt-8"><Link href="/" className="text-sm font-semibold underline underline-offset-4">{dict.brand}</Link></p>
    </main>
  );
}

export function InviteErrorScreen({
  error,
  onRetry,
}: {
  error: string;
  /**
   * S-27 (L-11): retry that re-runs the invite load. The caller
   * (InviteFlow) owns the load, so it owns wiring this — until it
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
    <main className="mx-auto max-w-xl px-4 pt-16 text-center">
      <p className="font-semibold">{error}</p>
      <p className="mt-2 text-sm opacity-80">{dict.loadFailedWhy}</p>
      <p className="mt-1 text-sm font-semibold">{dict.loadFailedNext}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="pill-action mt-6 min-h-11 rounded-full border px-5 py-2.5 text-sm font-bold"
        >
          {dict.tryAgain}
        </button>
      )}
      <p className="mt-6 text-sm">
        <Link href="/invite/recover" className="inline-flex min-h-11 items-center font-semibold underline">
          {dict.landingLostLink}
        </Link>
      </p>
    </main>
  );
}

/**
 * Skeleton, shaped like the invitation (seal + script name + CTA).
 *
 * L-02: the skeleton owns its own 10 s timer (the same named timeout
 * as a real load failure). If the invite payload has not arrived by
 * then, the skeleton is replaced by the same error state a real
 * failure shows — never an endless shimmer. The retry is wired by
 * the caller (InviteFlow owns the load, DIR's wiring); until it is,
 * no retry button renders and the screen keeps its existing refresh
 * next-step — the same contract as InviteErrorScreen today. The
 * seal-draw animation itself is DIR's (the real seal), not this
 * file's.
 */
export function InviteLoadingSkeleton({
  onRetry,
}: {
  onRetry?: () => void;
}) {
  const { dict } = useLang();
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(
      () => setTimedOut(true),
      INVITE_LOAD_TIMEOUT_MS,
    );
    return () => window.clearTimeout(id);
  }, []);
  if (timedOut) {
    return (
      <InviteErrorScreen error={dict.loadFailedTitle} onRetry={onRetry} />
    );
  }
  return (
    <DelayedLoading>
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
      <LoadingRegion label={dict.nightBeingSet}>
      <div className="flex justify-end gap-2">
        <Skeleton className="h-7 w-7 rounded-full" />
        <Skeleton className="h-7 w-20 rounded-full" />
      </div>
      <div className="mt-4 flex flex-col items-center">
        <Skeleton className="mt-6 h-16 w-16 rounded-full" />
        <Skeleton className="mt-4 h-3 w-40 rounded-full" />
        <Skeleton className="mt-4 h-14 w-72 rounded-2xl" />
        <Skeleton className="mt-6 h-8 w-48 rounded-2xl" />
        <Skeleton className="mt-4 h-4 w-64 rounded-2xl" />
        <Skeleton className="mt-8 h-14 w-full rounded-full" />
        <TableConstellation className="mt-8 w-full max-w-sm" />
        <p className="chrome-ink-2 mt-4 text-sm font-semibold">{dict.nightBeingSet}</p>
      </div>
      </LoadingRegion>
    </main>
    </DelayedLoading>
  );
}
