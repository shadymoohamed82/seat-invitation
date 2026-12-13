/**
 * Access feature — grandfathering backfill shape, re-exported
 * from the shared leaf (slice 5: backfill.ts and reconcile.ts
 * both need these values and feature leaves cannot import each
 * other's values — the billable-guests / refund-policy
 * precedent). The public surface is unchanged; the definition
 * lives in src/lib/shared/access-backfill.ts. Retained wiring,
 * recorded in the slice-5 manifest.
 */
export {
  GRANDFATHER_CAP_FLOOR,
  planGrandfatherBackfill,
  type BackfillEventInput,
  type BackfillPassRow,
} from "@/lib/shared/access-backfill";
