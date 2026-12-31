"use client";

/**
 * Bundle slice A (CI #241: invite first load over its 190 kB
 * budget) — only the invitation itself is first paint, so only
 * InviteScreen (ceremony seal / RSVP entry) rides the first load
 * of /invite/[token]. The later steps and the GuestAsk AI line
 * are lazy chunks: a confirmation-only wedding guest never
 * downloads the seat map, the QR entry card or the change flow
 * their combination does not have (persona-true: off capability,
 * off download too). ssr:false is honest here — the payload is
 * fetched client-side by useInviteFlow, so no step ever
 * server-renders with data. While a step chunk loads, the shared
 * delayed skeleton shows (200 ms grace, reduced-motion safe,
 * dict copy EN/AR); GuestAsk simply appears when ready, never a
 * ghost shell.
 */
import dynamic from "next/dynamic";
import { useLang } from "@/components/LanguageProvider";
import {
  DelayedLoading,
  LoadingRegion,
  Skeleton,
} from "@/components/shared/loading";

function StepLoading() {
  const { dict } = useLang();
  return (
    <DelayedLoading>
      <LoadingRegion label={dict.invitationOnItsWay}>
        <div className="chrome-card mx-auto mt-10 flex max-w-md flex-col items-center p-6" aria-hidden>
          <Skeleton className="h-3 w-40 rounded-full" />
          <Skeleton className="mt-4 h-10 w-72 max-w-full rounded-2xl" />
          <Skeleton className="mt-4 h-11 w-48 rounded-full" />
        </div>
      </LoadingRegion>
    </DelayedLoading>
  );
}

export const HallStep = dynamic(() => import("./HallStep"), {
  ssr: false,
  loading: StepLoading,
});
export const ConfirmStep = dynamic(() => import("./ConfirmStep"), {
  ssr: false,
  loading: StepLoading,
});
export const EntryCard = dynamic(() => import("./EntryCard"), {
  ssr: false,
  loading: StepLoading,
});
export const ChangeStep = dynamic(() => import("./ChangeStep"), {
  ssr: false,
  loading: StepLoading,
});
export const GuestAsk = dynamic(() => import("./GuestAsk"), {
  ssr: false,
  loading: () => null,
});

/**
 * Warm the lazy chunks this guest can reach next, shortly after
 * the invitation paints — never on first load, and never a step
 * their combination does not have (no seat map for a no-hall
 * guest; `hallReachable` is derived from data by the caller).
 * A failed warm-up is silent: the tap loads the chunk then, with
 * the skeleton above. Returns the cancel function for cleanup.
 */
export function scheduleInviteChunkWarmup(hallReachable: boolean): () => void {
  const loaders: Array<() => Promise<unknown>> = [
    () => import("./ConfirmStep"),
    () => import("./GuestAsk"),
  ];
  if (hallReachable) loaders.push(() => import("./HallStep"));
  const id = window.setTimeout(() => {
    for (const loadChunk of loaders) void loadChunk().catch(() => {});
  }, 1500);
  return () => window.clearTimeout(id);
}
