/** Host calm feature — public API (server-only store). Pure rules
 * live in @/lib/shared/host-calm so client components use them
 * without importing this barrel (1d lesson). */
export {
  freezeCatering, getHostCalmState, recordPrintRun, unfreezeCatering,
  type HostCalmState,
} from "./store";
