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
 *   feature. Their only link to this feature is the template types
 *   in shared/template-types.ts (check7; erased at compile time, so
 *   the client bundle never sees the server barrel).
 * - The display helpers live in src/lib/shared/template-display.ts
 *   (client-safe, imported by VALUE from client components) and are
 *   re-exported here so server callers have one public surface.
 *
 * Check8 slice B: the legacy shim at src/lib/templates.ts is
 * DELETED — its only VALUE callers (the AI feature, R3, and
 * shared ai-create-merge, R5) were composition wiring and moved
 * to src/app/api/ai/create-composition.ts, which imports this
 * index directly.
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
