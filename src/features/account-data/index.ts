/**
 * Account-data feature — owner data export + safe erasure path
 * (market gap 9.10). Public surface only; see export.ts and
 * erasure.ts for the isolation / no-credentials / no-auto-delete
 * contracts, and docs/account-data-erasure.md for the decision.
 */
export { buildAccountExport, scrubJson, type AccountExport } from "./export";
export {
  executeErasureRequest,
  listOperatorErasureQueue,
  reviewErasureRequest,
  type ErasureExecutionCounts,
  type ErasurePhotoCleanup,
  type ErasureExecutionErrorCode,
  type OperatorErasureQueueItem,
} from "./erasure-execution";
export {
  cancelErasureRequest,
  confirmAccountPassword,
  erasurePreview,
  listPendingErasureRequests,
  pendingErasureRequest,
  requestErasure,
  type ErasureBlocker,
  type ErasurePreview,
  type ErasureRequest,
  type ErasureRequestResult,
  type PasswordConfirm,
} from "./erasure";
export {
  ERASURE_COVERAGE, ERASED_ACTOR_ID, RETENTION_WINDOWS_DAYS,
  isRetentionDue, retentionCutoffIso,
  type ErasureCoveredTable, type RetentionClass,
} from "./retention";
export {
  deleteOrphanPhotoObjects, type PhotoObjectDeletion,
} from "./erasure-photos";
