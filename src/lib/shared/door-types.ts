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

/** PIN kept per device per night, keyed by event (never displayed). */
export function pinStorageKey(eventId: string): string {
  return `seat-invitation:door-pin:${eventId}`;
}

/** Door credential kept per device, keyed by event (never displayed). */
export function doorCredentialStorageKey(eventId: string): string {
  return `seat-invitation:door-credential:${eventId}`;
}

/**
 * Capture the door credential from the host's door link
 * (/door?event=<id>#door=<credential>): the fragment is never sent
 * to a server, so it cannot land in logs. Stored for this session,
 * then stripped from the address bar. Returns the stored credential
 * (freshly captured or from earlier in the session), or null.
 */
export function captureDoorCredential(eventId: string): string | null {
  try {
    const match = window.location.hash.match(/#door=([A-Za-z0-9_-]+)/);
    if (match) {
      window.sessionStorage.setItem(doorCredentialStorageKey(eventId), match[1]);
      window.history.replaceState(
        null, "", window.location.pathname + window.location.search,
      );
      return match[1];
    }
    return window.sessionStorage.getItem(doorCredentialStorageKey(eventId));
  } catch {
    return null;
  }
}

export function storedDoorCredential(eventId: string): string | null {
  try {
    return window.sessionStorage.getItem(doorCredentialStorageKey(eventId));
  } catch {
    return null;
  }
}

/** Header carrying the door credential, when this device holds one. */
export function doorCredentialHeaders(eventId: string): Record<string, string> {
  const credential = storedDoorCredential(eventId);
  return credential ? { "x-door-credential": credential } : {};
}
