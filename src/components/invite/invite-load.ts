/**
 * Guest journey — loading the invitation and keeping it live
 * (feature-boundaries row 4C split of useInviteFlow).
 *
 * Plain async helpers, no React state of their own: useInviteFlow
 * owns every useState/useRef/useCallback/useEffect in its original
 * order and hands these functions the setters, refs and values they
 * need. The bodies are the hook's original applyPayload / loadData /
 * applyActionPayload / poll tick, moved verbatim — same fetch URLs,
 * same 3-second poll, same fingerprint sync, same error screens.
 */
import type { Dispatch, SetStateAction } from "react";
import type { Dict } from "@/lib/i18n-client";
import {
  deriveStepFromPayload,
  reconcileHoldRequests,
  type DeclinedRequest,
  type InviteData,
  type InviteStep,
  type PendingRequest,
} from "@/lib/shared/invite-flow-logic";

/** Real invite payload shape: guest + event objects and the
 * tables/seats lists. A malformed 200 is a failed load (error
 * screen + retry), never a crash or an empty invitation. */
export function isInvitePayload(v: unknown): v is InviteData {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const d = v as { guest?: unknown; event?: unknown;
    tables?: unknown; seats?: unknown };
  const rec = (x: unknown) =>
    !!x && typeof x === "object" && !Array.isArray(x);
  return rec(d.guest) && rec(d.event) &&
    typeof (d.guest as { id?: unknown }).id === "string" &&
    typeof (d.event as { id?: unknown }).id === "string" &&
    Array.isArray(d.tables) && Array.isArray(d.seats);
}

export interface ApplyInvitePayloadDeps {
  setData: Dispatch<SetStateAction<InviteData | null>>;
  setError: Dispatch<SetStateAction<string | null>>;
  setDeleted: Dispatch<SetStateAction<{ eventName: string } | null>>;
  setRemoved: Dispatch<
    SetStateAction<{ eventName: string; guestName: string } | null>
  >;
  setInvalidLink: Dispatch<SetStateAction<boolean>>;
  setPendingRequest: Dispatch<SetStateAction<PendingRequest | null>>;
  setDeclinedRequest: Dispatch<SetStateAction<DeclinedRequest | null>>;
  setStep: Dispatch<SetStateAction<InviteStep>>;
  pendingRequestRef: { current: string | null };
  stepRef: { current: InviteStep };
  versionRef: { current: string | null };
  statusRef: { current: string | null };
  requestsVersionRef: { current: string | null };
}

// S-22: applying a payload to state — shared by loadInviteData (the
// GET) and by the hold/confirm actions, whose responses now carry
// the fresh payload (`invite`) so the client skips the follow-up GET.
export function applyInvitePayload(
  deps: ApplyInvitePayloadDeps,
  next: InviteData,
): InviteData {
  const {
    setData,
    setError,
    setDeleted,
    setRemoved,
    setInvalidLink,
    setPendingRequest,
    setDeclinedRequest,
    setStep,
    pendingRequestRef,
    stepRef,
    versionRef,
    statusRef,
    requestsVersionRef,
  } = deps;
  setData(next);
  // S-22: sync the poller refs from the payload's fingerprint, so
  // the next tick sees no change and does not re-fetch the hall
  // this payload just delivered (the trailing GET the first S-22
  // build still left behind).
  if (next.fingerprint) {
    versionRef.current = next.fingerprint.version;
    statusRef.current = next.fingerprint.guestStatus;
    requestsVersionRef.current = next.fingerprint.requestsVersion;
  }
  setError(null);
  setDeleted(null);
  setRemoved(null);
  setInvalidLink(false);
  // v2.8 Wave 2 (§c.3): reconcile this guest's own seat requests
  // (see reconcileHoldRequests in @/lib/shared/invite-flow-logic).
  const reconciled = reconcileHoldRequests(
    next.holdRequests ?? [],
    pendingRequestRef.current,
  );
  if (reconciled.kind === "pending") {
    setPendingRequest(reconciled.pending);
    pendingRequestRef.current = reconciled.pending.requestId;
    setDeclinedRequest(null);
  } else if (reconciled.kind === "decided") {
    if (reconciled.declined) {
      setDeclinedRequest(reconciled.declined);
      if (reconciled.goToMap) setStep("map");
    }
    setPendingRequest(null);
    pendingRequestRef.current = null;
  }
  const nextStep = deriveStepFromPayload(
    next.guest,
    stepRef.current,
    reconciled.kind === "pending",
  );
  if (nextStep) setStep(nextStep);
  return next;
}

export interface LoadInviteDataDeps {
  token: string;
  dict: Dict;
  applyPayload: (next: InviteData) => InviteData;
  setRemoved: Dispatch<
    SetStateAction<{ eventName: string; guestName: string } | null>
  >;
  setDeleted: Dispatch<SetStateAction<{ eventName: string } | null>>;
  setLinkClosed: Dispatch<SetStateAction<boolean>>;
  setInvalidLink: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string | null>>;
}

export async function loadInviteData(
  deps: LoadInviteDataDeps,
): Promise<InviteData | null> {
  const { token, dict, applyPayload, setRemoved, setDeleted, setLinkClosed, setInvalidLink, setError } =
    deps;
  try {
    const res = await fetch(`/api/invite/${token}`, { cache: "no-store" });
    if (!res.ok) {
      // v2.4 (item 5): 410 means the host deleted the event — the
      // body carries the event name for the deleted screen. A 410
      // with code GUEST_REMOVED means the host removed THIS guest.
      // Lifecycle (L3+L2): a 410 LINK_CLOSED is the server closing
      // the view itself (enforce mode only) — its own calm screen,
      // never mislabelled as a deletion. Every other failure stays
      // the generic error.
      if (res.status === 410) {
        const body = await res.json().catch(() => null);
        if (body?.code === "LINK_CLOSED") {
          setLinkClosed(true);
        } else if (body?.code === "GUEST_REMOVED") {
          setRemoved({
            eventName: typeof body?.eventName === "string" ? body.eventName : "",
            guestName: typeof body?.guestName === "string" ? body.guestName : "",
          });
        } else {
          setDeleted({
            eventName:
              typeof body?.eventName === "string" ? body.eventName : "",
          });
        }
        return null;
      }
      // v2.5 (B): a wrong link / nonexistent event — its own screen.
      setInvalidLink(true);
      throw new Error(dict.error);
    }
    const next: unknown = await res.json().catch(() => null);
    if (!isInvitePayload(next)) throw new Error(dict.error);
    return applyPayload(next);
  } catch (err) {
    // v2.23 (F8): a load failure is not "something was saved" and
    // never a raw browser message ("Failed to fetch" in the middle
    // of the Arabic UI) — the load-failed title, with its WHY/NEXT
    // rendered by InviteErrorScreen.
    setError(dict.loadFailedTitle);
    return null;
  }
}

export interface ApplyInviteActionPayloadDeps {
  applyPayload: (next: InviteData) => InviteData;
  loadData: () => Promise<InviteData | null>;
}

// S-22: apply an action response's payload when it carries one,
// otherwise re-fetch the GET (the old behaviour — e.g. an older
// server that does not attach `invite` yet).
export async function applyInviteActionPayload(
  deps: ApplyInviteActionPayloadDeps,
  invite: unknown,
): Promise<InviteData | null> {
  const { applyPayload, loadData } = deps;
    if (isInvitePayload(invite)) {
      return applyPayload(invite);
    }
    return loadData();
}

export interface PollInviteVersionDeps {
  token: string;
  load: () => Promise<void>;
  versionRef: { current: string | null };
  statusRef: { current: string | null };
  requestsVersionRef: { current: string | null };
}

/** One 3-second version-fingerprint tick (see useInviteFlow's poll effect). */
export async function pollInviteVersion(
  deps: PollInviteVersionDeps,
): Promise<boolean> {
  const { token, load, versionRef, statusRef, requestsVersionRef } = deps;
  if (document.hidden) return true;
  try {
    const res = await fetch(`/api/invite/${token}/version`, {
      cache: "no-store",
    });
    // v2.4 (item 5): 410 means the host deleted the event while
    // this page was open — reload so the deleted screen shows.
    if (res.status === 410) {
      await load();
      return true;
    }
    if (!res.ok) return false;
    const body = await res.json().catch(() => null) as
      { version?: unknown; guestStatus?: unknown;
        requestsVersion?: unknown } | null;
    if (typeof body?.version !== "string" ||
        typeof body.guestStatus !== "string") return false;
    const { version, guestStatus } = body as
      { version: string; guestStatus: string };
    const requestsVersion = typeof body.requestsVersion === "string"
      ? body.requestsVersion : null;
    if (versionRef.current === null) {
      versionRef.current = version;
      statusRef.current = guestStatus;
      requestsVersionRef.current = requestsVersion ?? null;
      return true;
    }
    if (
      version !== versionRef.current ||
      guestStatus !== statusRef.current ||
      requestsVersion !== requestsVersionRef.current
    ) {
      versionRef.current = version;
      statusRef.current = guestStatus;
      requestsVersionRef.current = requestsVersion ?? null;
      await load();
    }
    return true;
  } catch {
    // Offline — keep the last data; the poller backs off (slice A).
    return false;
  }
}
