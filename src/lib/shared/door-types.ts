/**
 * Door view data shapes (row 6, feature boundaries): the client-safe
 * leaf shared by the door feature, its section components and the
 * controller hooks. No server imports — a client component may
 * import this directly (the guests/seating leaf precedent).
 */
export interface DoorGuest {
  guestId: string;
  guestName: string;
  tableLabel: string | null;
  seatLabel: string | null;
  partySize: number;
  status: string;
  meal: string | null;
  accessRequest: "entrance" | "step-free" | null;
  vip: boolean;
  checkedInAt: string | null;
  /** Living Demo (migration 020): one of the demo's labelled samples. */
  isSample: boolean;
  /**
   * Group name, when the host set one (design §3): the second
   * distinguisher when two guests share a name ("Sara from
   * Finance, or Sara from Sales?").
   */
  groupName: string | null;
}

export interface StillOutsideRow {
  guestId: string;
  guestName: string;
  tableLabel: string | null;
  seatLabel: string | null;
  status: string;
  partySize: number;
  // Living Demo (migration 020): one of the demo's labelled samples.
  isSample: boolean;
  // DF-78: the server carries these on the still-outside row (see
  // src/lib/checkin.ts) so the offline detail shows the same guest
  // the online refetch would — meal, VIP, group, access flag.
  meal: string | null;
  accessRequest: "entrance" | "step-free" | null;
  vip: boolean;
  groupName: string | null;
}

export interface DoorScanResult {
  guestName: string;
  tableLabel: string | null;
  seatLabel: string | null;
  partySize: number;
  meal: string | null;
  accessRequest: "entrance" | "step-free" | null;
  vip: boolean;
  enteredAt: string;
  alreadyEntered: boolean;
  /** Living Demo (migration 020): one of the demo's labelled samples. */
  isSample: boolean;
}

export interface Notice {
  title: string;
  reason?: string;
  action?: string;
  /** The one next step the verdict button offers. "search" only
   * when finding the guest by name is the real fix (unknown
   * code); every other exception returns to the express lane
   * ("scan", the default) instead of sending the door team to
   * search for a guest whose problem is not a missing phone. */
  next?: "search" | "scan";
}

export interface DoorProgress {
  arrived: number;
  expected: number;
  list: StillOutsideRow[];
  /** General-link guests waiting for the host's approval (C#10) —
   * visible as pending, never counted in arrived/expected. */
  pendingApproval: StillOutsideRow[];
  arrivedRecent?: number;
}

export interface QueuedGuest {
  guestName: string;
  tableLabel: string | null;
  seatLabel: string | null;
  isSample: boolean;
}

/**
 * Door secrets, split by what the cousin at the door can retype
 * (Transform3, experience judged before execution): the PIN is
 * short and human-known, so it lives in MEMORY ONLY — a refresh
 * re-asks four digits, seconds of friction. The door credential
 * is a long opaque bearer he cannot retype; losing it on an
 * Android tab-discard mid-rush would lock him out until the
 * organizer resends the link, so it stays TAB-SCOPED in
 * sessionStorage (dies with the tab, never localStorage).
 * Legacy PIN copies are purged on first touch. An httpOnly
 * door-session cookie with night-bound expiry is the named
 * follow-up, designed properly, not rushed.
 */
const memoryPins = new Map<string, string>();

function purgeLegacy(eventId: string): void {
  try {
    window.sessionStorage.removeItem(`seat-invitation:door-pin:${eventId}`);
    window.localStorage.removeItem(`seat-invitation:door-pin:${eventId}`);
    window.localStorage.removeItem(`seat-invitation:door-credential:${eventId}`);
  } catch {
    /* storage unavailable — nothing to purge */
  }
}

function credentialKey(eventId: string): string {
  return `seat-invitation:door-credential:${eventId}`;
}

export function rememberDoorPin(eventId: string, pin: string): void {
  purgeLegacy(eventId);
  memoryPins.set(eventId, pin);
}
export function storedDoorPin(eventId: string): string | null {
  return memoryPins.get(eventId) ?? null;
}
export function forgetDoorPin(eventId: string): void {
  purgeLegacy(eventId);
  memoryPins.delete(eventId);
}

/**
 * Capture the door credential from the host's door link
 * (/door?event=<id>#door=<credential>): the fragment is never sent
 * to a server, so it cannot land in logs. Kept tab-scoped for
 * the night, then stripped from the address bar.
 */
export function captureDoorCredential(eventId: string): string | null {
  purgeLegacy(eventId);
  try {
    const match = window.location.hash.match(/#door=([A-Za-z0-9_-]+)/);
    if (match) {
      window.sessionStorage.setItem(credentialKey(eventId), match[1]);
      window.history.replaceState(
        null, "", window.location.pathname + window.location.search,
      );
      return match[1];
    }
    return window.sessionStorage.getItem(credentialKey(eventId));
  } catch {
    return null;
  }
}

export function storedDoorCredential(eventId: string): string | null {
  try {
    return window.sessionStorage.getItem(credentialKey(eventId));
  } catch {
    return null;
  }
}

/** Header carrying the door credential, when this device holds one. */
export function doorCredentialHeaders(eventId: string): Record<string, string> {
  const credential = storedDoorCredential(eventId);
  return credential ? { "x-door-credential": credential } : {};
}

/** PIN travels in a header, never a query string (logs). */
export function doorPinHeaders(pin: string | null | undefined): Record<string, string> {
  return pin ? { "x-door-pin": pin } : {};
}
