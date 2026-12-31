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
 *
 * Invite35 Lane D: exits are platform chrome, not template art —
 * one neutral chrome-card frame (vivid seat-dot, sans title,
 * chrome-ink-2 body, 44px exits) for deleted/closed/invalid/
 * removed/error, and a neutral skeleton that teaches no occasion's
 * sealed shape to the others (audit §4 rows 23-25).
 */
import { useEffect, useState, type ReactNode } from "react";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { INVITE_LOAD_TIMEOUT_MS, ThemeToggle } from "@/components/ui";
import {
  DelayedLoading,
  LoadingRegion,
  Skeleton,
} from "@/components/shared/loading";
import Link from "next/link";
import identity from "@/components/identity33/identity.module.css";
import ceremonyStyles from "./occasion-ceremony.module.css";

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

/** The one chrome frame every guest state shares: platform card,
 *  vivid seat-dot as the one distinct element, title as the h1. */
export function StateFrame({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <main className={`mx-auto max-w-xl px-4 pb-16 pt-6 ${identity.scope}`}>
      <Toggles />
      <section className="chrome-card mt-6 px-6 pb-10 pt-10 text-center">
        <span
          aria-hidden="true"
          className="mx-auto block h-2.5 w-2.5 rounded-full border"
          style={{ background: "var(--vivid)", borderColor: "var(--vivid-deep)" }}
        />
        <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight">
          {title}
        </h1>
        {children}
      </section>
    </main>
  );
}

export function StateBody({ children }: { children: ReactNode }) {
  return (
    <p className="chrome-ink-2 mx-auto mt-4 max-w-sm text-[15px] leading-relaxed">
      {children}
    </p>
  );
}

function BrandExit() {
  const { dict } = useLang();
  return (
    <p className="mt-6">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center px-3 text-sm font-semibold underline underline-offset-4"
      >
        {dict.brand}
      </Link>
    </p>
  );
}

/** v2.4 (item 5): the host deleted this event. Plain language, in
 *  the guest's language, with the event name when known — never
 *  "An error occurred". */
export function DeletedInviteScreen({ eventName }: { eventName: string }) {
  const { dict } = useLang();
  return (
    <StateFrame title={dict.eventDeletedTitle}>
      {eventName && (
        <StateBody>{dict.eventDeletedWhy.replace("{name}", eventName)}</StateBody>
      )}
      <BrandExit />
    </StateFrame>
  );
}

/** Lifecycle (L3+L2): the server closed this guest view itself
 *  (410 LINK_CLOSED — enforce mode, non-grandfathered). Calm
 *  closed words; this screen can never render while the flag is
 *  off, so it never promises a closure that has not happened. */
export function ClosedInviteScreen() {
  const { dict } = useLang();
  return (
    <StateFrame title={dict.lifecycleClosedTitle}>
      <StateBody>{dict.lifecycleClosedBody}</StateBody>
      <BrandExit />
    </StateFrame>
  );
}

/** v2.5 (B): a wrong invite link / nonexistent event — its own
 *  screen, not the generic error. "The link may be mistyped,
 *  revoked by the host, or expired." */
export function InvalidLinkScreen() {
  const { dict } = useLang();
  return (
    <StateFrame title={dict.invalidLinkTitle}>
      <StateBody>{dict.invalidLinkWhy}</StateBody>
      <StateBody>{dict.invalidLinkNext}</StateBody>
      {/* R2-4: recovery lives at /invite/recover — one calm page,
          reached from where the problem is. No event context is
          known here (the token did not resolve), so no ?event=
          is carried and the phone path stays un-probeable. */}
      <p className="mt-8">
        <Link
          href="/invite/recover"
          className="btn-gold inline-flex min-h-12 items-center rounded-full px-6 py-3 text-sm font-bold"
        >
          {dict.landingLostLink}
        </Link>
      </p>
    </StateFrame>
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
    <StateFrame title={dict.guestRemovedTitle}>
      {eventName && guestName && (
        <StateBody>
          {dict.guestRemovedWhy
            .replace("{guest}", guestName)
            .replace("{event}", eventName)}
        </StateBody>
      )}
      <BrandExit />
    </StateFrame>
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
    <StateFrame title={error}>
      <StateBody>{dict.loadFailedWhy}</StateBody>
      <p className="mt-2 text-[15px] font-semibold">{dict.loadFailedNext}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="btn-gold mt-6 min-h-12 rounded-full px-6 py-3 text-sm font-bold"
        >
          {dict.tryAgain}
        </button>
      )}
      <p className="mt-4">
        <Link href="/invite/recover" className="inline-flex min-h-11 items-center px-3 text-sm font-semibold underline underline-offset-4">
          {dict.landingLostLink}
        </Link>
      </p>
    </StateFrame>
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
    <main className={`mx-auto max-w-xl px-4 pb-16 pt-6 ${identity.scope}`}>
      <LoadingRegion label={dict.invitationOnItsWay}>
      <div className="flex justify-end gap-2">
        <Skeleton className="h-7 w-7 rounded-full" />
        <Skeleton className="h-7 w-20 rounded-full" />
      </div>
      {/* Neutral chrome skeleton — title bar, fact lines, one reply
          pill. No occasion's sealed object (arch/ribbon/candle/
          certificate) is taught to the others while loading. */}
      <div className="chrome-card mt-6 flex flex-col items-center px-6 pb-10 pt-10">
        <Skeleton className="h-2.5 w-2.5 rounded-full" />
        <Skeleton className="mt-6 h-8 w-64 max-w-full rounded-2xl" />
        <Skeleton className="mt-4 h-4 w-48 max-w-full rounded-full" />
        <Skeleton className="mt-3 h-4 w-56 max-w-full rounded-full" />
        <Skeleton className="mt-8 h-12 w-full max-w-xs rounded-full" />
      </div>
      </LoadingRegion>
    </main>
    </DelayedLoading>
  );
}

/** General link closed by the host (private invitations now, or
 *  the spreading link switched off): the same chrome state frame
 *  as every other guest exit — event name as a fact line, never
 *  script art over a red error box. Recovery keeps the event's
 *  phone context. */
export function GeneralClosedScreen({
  eventName,
  dateLine,
  recoverHref,
}: {
  eventName: string;
  dateLine: string;
  recoverHref: string;
}) {
  const { dict } = useLang();
  return (
    <StateFrame title={dict.generalLinkClosedTitle}>
      <p dir="auto" className="mt-3 break-words text-xl font-extrabold tracking-tight">
        {eventName}
      </p>
      <StateBody>{dateLine}</StateBody>
      <StateBody>{dict.generalLinkClosedWhy}</StateBody>
      <p className="mt-2 text-[15px] font-semibold">{dict.generalLinkClosedNext}</p>
      <p className="mt-8">
        <Link
          href={recoverHref}
          className="btn-gold inline-flex min-h-12 items-center rounded-full px-6 py-3 text-sm font-bold"
        >
          {dict.landingLostLink}
        </Link>
      </p>
    </StateFrame>
  );
}

/** General-link decline, received: same chrome frame, guest named,
 *  thanks in plain words. No rejoin promise the general link
 *  cannot keep (no token was issued). */
export function GeneralDeclinedScreen({ guestName }: { guestName: string }) {
  const { dict } = useLang();
  return (
    <div className="chrome-card mx-auto mt-10 max-w-sm px-6 pb-10 pt-10 text-center" data-reply-success>
      <svg aria-hidden viewBox="0 0 52 52" className={`${ceremonyStyles.checkDraw} mx-auto mb-4 h-14 w-14`}
        fill="none" stroke="var(--vivid-deep)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="26" cy="26" r="24" />
        <path d="M15 27l7.5 7.5L37 19" />
      </svg>
      {guestName && (
        <p data-addressee dir="auto" className="mt-4 break-words text-xl font-bold [overflow-wrap:anywhere]">
          {dict.ceremonyForGuest.replace("{name}", guestName)}
        </p>
      )}
      <p className="mt-2 text-2xl font-extrabold tracking-tight">{dict.filmDeclinedThanks}</p>
    </div>
  );
}
