/**
 * Templates feature — public API (step 2, feature boundaries).
 *
 * This index.ts is the ONLY import surface of the templates feature.
 * Anything outside src/features/templates/ must import templates
 * code through this file, never through a deep path
 * (scripts/check-feature-boundaries.mjs enforces it, rule R2).
 *
 * The server library (templates.ts: the snapshot schema, the
 * starter templates, the save/rename/delete/list reads) lives here.
 * Two parts of the row deliberately do NOT live here:
 * - The picker/row/preview components stay shared UI in
 *   src/components/ (TemplatePicker, TemplateRow, TemplatePreview,
 *   TemplateManageActions, TemplatePickerRow): they are imported by
 *   shared client components, which can never import a feature
 *   (R5), and they import each other, which R2/R6 forbid inside a
 *   feature. Their only link to this feature is type-only imports
 *   through the legacy shim at src/lib/templates.ts (erased at
 *   compile time, so the client bundle never sees the server barrel).
 * - The display helpers live in src/lib/shared/template-display.ts
 *   (client-safe, imported by VALUE from client components) and are
 *   re-exported here so server callers have one public surface.
 *
 * The legacy shim at src/lib/templates.ts serves the callers that
 * cannot import this index yet: shared lib/components (type-only,
 * R5) and the AI feature (values, R3). Delete it once the last
 * caller re-points (rows 3/5/7 own those callers).
 */
export {
  BUILTIN_TEMPLATE_KEYS,
  TEMPLATE_DEMO_MESSAGE,
  attachSourceEventNames,
  builtinTemplateId,
  builtinTemplateKey,
  createTemplateFromEvent,
  deleteTemplate,
  getBuiltinTemplate,
  getTemplate,
  isBuiltinTemplateId,
  listBuiltinTemplates,
  listTemplates,
  renameTemplate,
  templateSnapshotSchema,
  templateSummary,
} from "./templates";
export type {
  BuiltinTemplateKey,
  EventTemplate,
  TemplateRuleSummary,
  TemplateSnapshot,
  TemplateSummary,
} from "./templates";
export {
  filterTemplateSummaries,
  homeTemplateUseHref,
  isDuplicateTemplateName,
  templateHallLine,
} from "@/lib/shared/template-display";
