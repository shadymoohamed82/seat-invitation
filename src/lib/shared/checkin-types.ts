/**
 * Check-in wire types (row 6): the client-safe leaf shared by the
 * server check-in feature, the offline outbox and the API routes,
 * so the door client never imports server code for a type.
 */
import type { CheckInMethod } from "@/lib/types";

export type CheckInResult =
  | { ok: true; guestId: string; guestName: string; tableLabel: string | null; seatLabel: string | null; enteredAt: string; alreadyEntered: boolean; /** Wave 4 Slice 4: a DIFFERENT operation found the guest already inside (second device/scan) — a named duplicate at sync, earliest entry wins. Absent on replay of the same operation. */ duplicateScan?: boolean; /** Living Demo (migration 020): the guest is one of the demo's labelled samples — the result card badges them. */ isSample: boolean }
  | { ok: false; error: "NOT_FOUND" | "CONFLICT" | "NOT_CONFIRMED" | "NOT_APPROVED" | "WRONG_HALL"; message: string;
      /** REC-4A: which separated-hall refusal this is — the three
       * cases need three different guidances at the gate (guide to
       * the other hall / ask the host to assign a hall / this device
       * must choose its lane first). Only on WRONG_HALL. */
      hallDecision?: "wrong-hall" | "unassigned" | "lane-required";
      /** REC-4A: on a WRONG_HALL refusal for a guest who already
       * entered, their ORIGINAL entry time — the anti-passback
       * signal must not be masked by the hall refusal. No name or
       * seat rides along: the other hall's card stays private. */
      enteredAt?: string };

/** Entry-code shape: two letters, four alphanumerics, two alphanumerics
 * ("QW-XR95-PP"). Client AND server use it: a code that cannot match
 * is "invalid code" immediately — it must never reach the database,
 * and never enter the offline outbox (v2.5, A7). Lives in
 * ./entry-code (client-safe); re-exported above. */

export interface CheckInEvent {
  operationId: string;
  /**
   * The entry code (scan / typed-code path). Omitted on the manual
   * path: a manual check-in names the guest by id instead, and the
   * server resolves their code itself — the code never travels to
   * the door device. Exactly one of `code` / `guestId` must be set.
   */
  code?: string;
  /** The guest, for the manual path (door detail / offline outbox). */
  guestId?: string;
  /**
   * How the guest entered (full-team round, Phase 2, door mode —
   * design §5). Recorded on checkin_events.method. Absent on old
   * callers (pre-method outbox entries, tests that predate the
   * column) reads as 'qr' — the historic default path — except the
   * manual route, which always sets its own method explicitly.
   */
  method?: CheckInMethod;
  scannedAt: string; // ISO, when the scan happened on the device
  deviceLabel?: string;
  /**
   * Optional event scope (v1.4): when the door page was opened from a
   * dashboard (`/checkin?event=<id>`), a code only works for THAT
   * event — a code from another event the same night is rejected, so
   * two dinners at one venue cannot check each other's guests in.
   * Omitted (a bare door device) means "any event", exactly as before.
   */
  eventId?: string;
  /** v2.5 (B): the door PIN, when the host set one for the scoped event. */
  pin?: string;
  /** Security A: the door credential, carried by queued door entries
   * (manual/walk-in/sync). Never a guest credential. */
  doorCredential?: string;
  /** Wave 4 Slice 4: an offline walk-in — name + party size recorded
   * at the door; sync creates the guest under the host's policy. */
  walkin?: { name: string; partySize: number };
  /** E11: which separated hall's gate this scan is at. Required
   * (server-enforced) when the event has separated halls; a pass
   * for the other hall is refused WRONG_HALL at this gate. */
  sectionId?: "men" | "women";
}
