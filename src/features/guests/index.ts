/**
 * Guests feature — public API (row 4 (4B), feature boundaries).
 *
 * This index.ts is the ONLY import surface of the guests feature.
 * Anything outside src/features/guests/ must import guests code
 * through this file, never through a deep path
 * (scripts/check-feature-boundaries.mjs enforces it, rule R2).
 *
 * SERVER BARREL — a client component must NEVER import this file:
 * it re-exports database code (guests.ts, seat-pick-requests.ts),
 * so a client import pulls `pg` toward the client bundle and
 * breaks the build with "Can't resolve 'pg'" (the 1d lesson).
 * Client code imports the client-safe leaves by their shared paths
 * directly (below); app routes/pages, tests and scripts use this
 * index.
 *
 * What lives in the feature (server-only, moved verbatim in 4B):
 * - guests.ts — the guest hub (import, general-link registration,
 *   approve/remove/restore, tombstones, answers, reminders,
 *   resends). Its @/lib/events import stays legacy until row 5
 *   (D-4-9).
 * - seat-pick-requests.ts — approval-mode seat picks (the control
 *   dial), renamed by concept from hold-requests.ts (D-4-6: export
 *   names, the wire field `holdRequests` and the DB table keep the
 *   old vocabulary; SeatPick* type aliases below carry the clear
 *   name). Sibling/seating inputs come through the retained shims
 *   (R2/R3 — row-3 permanent-wiring mechanism).
 * - guest-csv.ts — guest list / attendance CSV export (row 5, 5A;
 *   moved from lib/events.ts, plan E3; getEvent via the legacy
 *   events path, R3).
 * - invite-payload.ts — guest-owned payload assembly (D-4-8),
 *   importing guests/seat-pick through their shims, events legacy,
 *   venues/booking + organizer identity through retained shims.
 *
 * What deliberately does NOT live here, though it is guests-owned:
 * - The client-safe leaves parse-guest-list.ts,
 *   invite-flow-logic.ts and guest-filter.ts (Details Wave 2 D-a:
 *   filter/search logic for Screen F) live in src/lib/shared/ and
 *   are RE-EXPORTED here (seating precedent, D-4-2): GuestManager
 *   and useInviteFlow import them by value, and a leaf a client
 *   component needs lives in shared, never behind a server barrel.
 *   Server/test callers may use this index; client callers import
 *   the shared path directly.
 * - The client UI (InviteFlow, invite/*, GuestManager, ResendLink,
 *   OrganizerMark) stays in src/components (D-4-1), as do the
 *   shared CrownIcon/PlateIcon marks (src/components/icons.tsx,
 *   4A) — icons are NOT re-exported here: no server caller needs
 *   them through this barrel, and re-exporting a client component
 *   from a server barrel only invites the 1d mistake.
 *
 * Retained shims (D-4-3, registered in LEGACY_SHIMS):
 * src/lib/guests.ts (seating + events-duplicate R3; checkin R5
 * until row 6; seat-pick + invite-payload siblings R2) and
 * src/lib/seat-pick-requests.ts (invite-payload sibling R2).
 */
export {
  PARTY_SIZE_CAP,
  parseGuestListExcel,
  parseGuestListText,
} from "@/lib/shared/parse-guest-list";
export type { ParsedGuestRow } from "@/lib/shared/parse-guest-list";
export {
  countCoveredSeats,
  deriveStepFromPayload,
  effectivePartyComing,
  reconcileHoldRequests,
  seatsOfGuest,
} from "@/lib/shared/invite-flow-logic";
export type {
  DeclinedRequest,
  HoldRequestView,
  InviteData,
  InviteStep,
  PendingRequest,
} from "@/lib/shared/invite-flow-logic";
export {
  DEFAULT_GUEST_FILTER,
  GUEST_STATUS_FILTERS,
  decodeGuestFilterParams,
  encodeGuestFilterParams,
  filterGuests,
  guestFilterOptions,
  guestStatusBucket,
  guestStatusCounts,
  isGuestFilterActive,
  normalizeSearchText,
  searchNamesFolded,
} from "@/lib/shared/guest-filter";
export type {
  FilterableGuest,
  GuestFilter,
  GuestFilterContext,
  GuestFilterOption,
  GuestFilterOptions,
  GuestStatusBucket,
  GuestStatusCounts,
  GuestStatusFilter,
} from "@/lib/shared/guest-filter";
export {
  approveGuest,
  findGuestForResend,
  getDeletedGuestByToken,
  getGuestByEntryCode,
  getGuestById,
  getGuestByToken,
  listGuests,
  listLinkResends,
  mapGuest,
  markInviteSent,
  markReminderSent,
  recordLinkOpened,
  recordLinkResend,
  regenerateToken,
  revokeGuestLink,
  registerGeneralGuest,
  renameGuest,
  AlreadyRepliedError,
  removeGuest,
  restoreGuest,
  saveGuests,
  saveGuestsIdempotent,
  setGuestPhone,
  updateGuestAnswers,
} from "./guests";
export type { GuestImportOperation, GuestRowInput, LinkResendRecord, ResendRequest, SaveGuestsOutcome } from "./guests";
export { bulkUpdateGuests, undoBulkGuests } from "./bulk";
export { listPendingGeneralGuests } from "./pending-general-guests";
export type { BulkGuestAction, BulkAffectedGuest, BulkResult } from "./bulk";
export { decideBulk } from "./seat-pick-bulk";
export {
  createHoldRequest,
  decideHoldRequest,
  flagHoldRequest,
  flagHoldRequests,
  getHoldRequest,
  listHoldRequests,
  listHoldRequestsForGuest,
  sweepDeadlineRequests,
} from "./seat-pick-requests";
export type { HoldRequest, RequestFlags } from "./seat-pick-requests";
/** Clear-name aliases for the seat-pick vocabulary (D-4-6). The
 * underlying types keep their Hold* names; new code should prefer
 * these. */
export type {
  HoldRequest as SeatPickRequest,
  RequestFlags as SeatPickRequestFlags,
} from "./seat-pick-requests";
export { buildGuestCsv } from "./guest-csv";
export { loadInvitePayload } from "./invite-payload";
export type { InvitePayload, InvitePayloadResult } from "./invite-payload";
