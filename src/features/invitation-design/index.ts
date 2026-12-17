/** InvitationDesign feature — public API (server-only store).
 * The pure document/revision/renderer core lives in
 * @/lib/invitation-design so client components can use it without
 * importing this barrel (1d lesson). */
export {
  appendEventDesignRevision,
  copyDesignHistory,
  isDesignStoreUnavailable,
  listDesignRevisions,
  type AppendDesignResult,
  type DesignWrite,
} from "./store";
