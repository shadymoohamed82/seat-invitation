/**
 * Door feature — public API (row 6, feature boundaries).
 *
 * CLIENT BARREL: the door UI only. Server check-in lives in
 * src/features/checkin (its own index) so importing this file from
 * the door page can never pull the database layer toward the
 * client bundle (the 1d lesson; ai / ai-assistant precedent).
 *
 * What lives here: door-view.tsx (state composer) and
 * door-picker.tsx (bare /door event choice). The controller hooks
 * and section builders they compose live in src/components/door/
 * (shared composition layer — R2 forbids sibling imports inside a
 * feature), and the offline outbox stays the client-safe leaf
 * src/lib/checkin-queue.ts, re-exported below for door callers.
 */
export { default } from "./door-view";
export { DoorEventPicker } from "./door-picker";
export {
  dismissRejected,
  drainOutbox,
  loadOutbox,
  outboxState,
  queueCheckIn,
  queueManualCheckIn,
  queueWalkIn,
  removeFromOutbox,
  OUTBOX_WARN_AT,
} from "@/lib/checkin-queue";
export type {
  DrainResult, OutboxEntry, OutboxEntryState, OutboxState,
} from "@/lib/checkin-queue";
export type {
  DoorGuest, DoorProgress, DoorScanResult, Notice, QueuedGuest,
  StillOutsideRow,
} from "@/lib/shared/door-types";
