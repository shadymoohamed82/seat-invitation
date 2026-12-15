/**
 * Permanent intra-feature wiring (market-gaps2 slice B, row-3
 * mechanism): erasure-execution.ts needs the sibling
 * erasurePreview, but R2 forbids a sibling value import and
 * importing the account-data index would be an R6 cycle (the
 * index re-exports the execution module). This shim is ONLY a
 * re-export from the feature's public index. If the checker
 * ever gains an internal-module concept, this moves inside.
 */
export { erasurePreview } from "@/features/account-data";
export type { ErasurePreview } from "@/features/account-data";
