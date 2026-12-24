/**
 * Access feature — public API (access-control slices 0–2).
 *
 * This index.ts is the ONLY import surface of the access feature
 * (feature-boundaries rule; scripts/check-feature-boundaries.mjs
 * enforces it). The lock is its own independent module: it imports
 * shared lib code only, never another feature, and payment
 * providers will call its grant API from app-level composition —
 * access never imports billing (slice A §5.1).
 *
 * Slice 1 adds the publish boundary: gateAccess/isAccessBlocked
 * (guest/door/export refusal behind ACCESS_LOCK_MODE=enforce) and
 * publishEvent (atomic pass attach, owner account only).
 * Slice 2 adds account-to-create: gateCreateEvent (anonymous /
 * second-draft named refusals), the in-transaction draft-slot
 * assertion, and getDraftHooks (watermark/cap data for screens).
 * Slice 3 adds cap assertion on every increase path
 * (draft hard cap refused by name; published overflow
 * admit-and-reconcile), consumption/date rules, cancelled state
 * and the refund/revoke policy. Slice 4 adds the operator
 * surface: grant/revoke/refund/extend/cap/move with reason +
 * audit, ledger/audit/search reads (counts only, no guest data),
 * host own pass history, and passkey-satisfiable step-up with
 * the go-live gate (password refused in any enforcing stage).
 * Slice 5 adds the grandfather backfill execution (idempotent,
 * cutoff-disciplined), reconciliation counts, and the staged
 * flip readiness verdict (off → shadow → enforce-publish →
 * enforce; rollback always flag off). The flag itself stays
 * off/shadow until the coordinator flips it live — nothing in
 * this module flips it. Slice 6 adds manual activation: the
 * operator-issued one-time code (hashed, bound to account +
 * event, single-use) that opens exactly one night, the host's
 * awaiting-confirmation request, and the funnel state the
 * screens render — all behind the flag (off = zero change).
 */
export {
  accessLockMode,
  assertDraftSlotInTransaction,
  createGateEnforced,
  publishGateEnforced,
  DraftLimitError,
  evaluateAccess,
  gateCreateEvent,
  gateAccess,
  getEventAccessState,
  isAccessBlocked,
  listUnpublishedDrafts,
  shadowCheck,
  type ShadowResult,
  type UnpublishedDraft,
} from "./access";
export {
  evaluateLinkLifetime,
  gateLinkLifetime,
  type LinkLifetimeAction,
  type LinkLifetimeDecision,
} from "./link-lifetime";
export {
  DRAFT_GUEST_HARD_CAP,
  getDraftHooks,
  PASS_GUEST_CAPS,
  type DraftHooks,
} from "./draft-hooks";
export { publishEvent, type PublishResult } from "./publish";
export {
  evaluateGuestCap,
  gateGuestCap,
  getCapReconcileState,
  type CapReconcileState,
  type GuestCapDecision,
  type GuestCapOutcome,
  type GuestIncreasePath,
} from "./cap";
export {
  cancelEvent,
  evaluateRedate,
  gateRedate,
  getConsumptionState,
  refundPolicy,
  REFUND_CREDIT_MONTHS,
  REFUND_UNSENT_WINDOW_DAYS,
  type CancelResult,
  type ConsumptionReason,
  type ConsumptionState,
  type RedateCode,
  type RefundPhase,
  type RefundPolicy,
  type RefundPolicyInput,
} from "./lifecycle";
export {
  GRANDFATHER_CAP_FLOOR,
  planGrandfatherBackfill,
  type BackfillEventInput,
  type BackfillPassRow,
} from "./backfill-plan";
export {
  executeGrandfatherBackfill,
  recordedBackfillCutoff,
  type BackfillErrorCode,
  type BackfillInput,
  type BackfillReport,
  type BackfillResult,
} from "./backfill";
export {
  evaluateFlipReadiness,
  formatReconciliationReport,
  reconcileAccessState,
  type AccessReconciliation,
  type FlipBlockerCode,
  type FlipFinding,
  type FlipReadiness,
  type FlipWarningCode,
} from "./reconcile";
export type {
  AccessAction,
  AccessCheckInput,
  AccessDecision,
  AccessLockMode,
  AccessReasonCode,
  EntitlementKind,
  EntitlementRef,
  EventAccessState,
  EventAccessStateKind,
  PassStatus,
} from "./types";
export {
  extendPass,
  grantPass,
  isOperatorAccount,
  listHostPassHistory,
  listOperatorAudit,
  listOperatorLedger,
  movePass,
  PASS_EXPIRY_MS,
  PASS_SOURCES,
  recordOperatorView,
  revokePass,
  searchOperatorAccounts,
  setPassCap,
  type AuditEntryView,
  type GrantPassInput,
  type HostPassHistory,
  type LedgerFilter,
  type OperatorErrorCode,
  type OperatorPassView,
  type OperatorResult,
  type OperatorSearchResult,
  type PassSource,
  type RevokePassInput,
} from "./operator";
export {
  ACTIVATION_CHANNELS,
  ACTIVATION_CODE_TTL_MS,
  issueActivationCode,
  normaliseActivationCode,
  redeemActivationCode,
  requestActivation,
  revokeActivationCode,
  type ActivationChannel,
  type ActivationErrorCode,
  type ActivationResult,
  type IssueActivationCodeInput,
} from "./activation";
export {
  getActivationState,
  listOperatorActivationRequests,
  type ActivationState,
  type ActivationStateKind,
  type OperatorActivationRequest,
} from "./activation-state";
export {
  recoverLockedLegacyEvent,
  type OperatorRecoveryErrorCode,
  type OperatorRecoveryResult,
  type RecoverLockedLegacyEventInput,
} from "./operator-recovery";
export {
  hasFreshStepUp,
  operatorErrorResponse,
  operatorStepUpGate,
  performStepUp,
  requireOperator,
  STEP_UP_TTL_MS,
  type OperatorAuth,
  type StepUpCredential,
  type StepUpMethod,
  type StepUpResult,
} from "./operator-auth";
export {
  buildAttentionQueue,
  getOperatorOverview,
  OVERVIEW_DEMO_EVENT_ID,
  type OperatorOverview,
} from "./operator-overview";
export {
  rollbackGrandfatherBackfill,
  type BackfillRollbackReport,
  type BackfillRollbackResult,
} from "./backfill-rollback";
export {
  evaluateOperatorPasskeys,
  operatorPasskeyReadiness,
  OPERATOR_PASSKEY_MINIMUM,
  type OperatorPasskeyReadiness,
  type OperatorPasskeyVerdict,
} from "./operator-passkey";
export {
  buildFlagOnReport,
  formatFlagOnReport,
  passkeyGateSatisfied,
  type BackfillShape,
  type FlipVerdictShape,
  type PasskeyReadinessShape,
  type FlagOnReport,
  type FlagOnReportInput,
  type ProviderReadinessShape,
} from "./flag-on-report";
export {
  grantSupportAccess,
  listSupportGrants,
  revokeSupportAccess,
  useSupportAccess,
  SUPPORT_GRANT_DEFAULT_MINUTES,
  SUPPORT_GRANT_MAX_MINUTES,
  type SupportAccessErrorCode,
  type SupportEventSummary,
  type SupportGrant,
} from "./support-access";
