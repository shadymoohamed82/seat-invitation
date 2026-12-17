import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BUILTIN_TEMPLATE_KEYS,
  getBuiltinTemplate,
  listBuiltinTemplates,
} from "@/features/templates";

/**
 * CI314: the production build crashed prerendering /api/templates
 * with "Cannot read properties of undefined (reading 'find')".
 * BUILTIN_TEMPLATES was built at import time and builtinSnapshot
 * reads DEFAULT_VENUES through the venues shim / seating barrel;
 * in the circular import chain the barrel can be partially
 * initialized during prerender, so DEFAULT_VENUES was undefined.
 * The starters must build lazily on first use, never at import.
 */
describe("ci314 builtin templates build lazily, not at import time", () => {
  it("source has no import-time starter construction", () => {
    const src = readFileSync(
      "src/features/templates/builtin-templates.ts",
      "utf8",
    );
    expect(src).not.toMatch(
      /const BUILTIN_TEMPLATES[^=]*=\s*BUILTIN_TEMPLATE_KEYS\.map/,
    );
    expect(src).toContain("builtinTemplatesCache");
  });

  it("list/get still return every starter, validated", () => {
    const all = listBuiltinTemplates();
    expect(all.map((t) => t.id)).toEqual(
      BUILTIN_TEMPLATE_KEYS.map((k) => `builtin-${k}`),
    );
    expect(getBuiltinTemplate("builtin-wedding")?.name).toBe("Wedding");
    expect(getBuiltinTemplate("builtin-nope")).toBeUndefined();
    // Memoized constants: a second list is equal but not shared.
    const again = listBuiltinTemplates();
    expect(again).toEqual(all);
    expect(again).not.toBe(all);
  });
});
