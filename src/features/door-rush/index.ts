/** Door rush feature — public API (server-only store). Pure rules
 * live in @/lib/shared/door-rush so client components use them
 * without importing this barrel (1d lesson). */
export {
  admitWalkIn, declineWalkIn, joinWaitlist, recordWalkIn, OperationConflictError, WaitlistNotEligibleError, type WalkInResult,
} from "./store";
