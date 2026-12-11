/**
 * Feature-boundary gate — tests/feature-boundaries.test.ts
 *
 * The CI gate for the boundary rule (GUIDE.md §4.1, bulletproof-react):
 * `scripts/check-feature-boundaries.mjs` is dependency-free and runs
 * under plain node; this file wires it into the vitest suite so a
 * boundary violation fails CI the same way a failing unit test does.
 *
 * The first test runs the checker against the REAL tree — that is the
 * gate. The remaining tests run it against small throwaway fixture
 * trees in the OS temp dir and prove the checker FAILS on each kind
 * of violation (fail-before proof), so a green suite means the gate
 * actually bites and not that it never runs.
 *
 * The last tests prove the step-1 organizer migration
 * (src/features/organizer): the new public API exports the full
 * organizer surface, the remaining legacy shims export the same
 * symbols, and the deleted pilot shims are imported by nothing.
 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHECKER = path.join(REPO_ROOT, "scripts", "check-feature-boundaries.mjs");

function runChecker(root: string): { code: number; out: string } {
  try {
    const out = execFileSync("node", [CHECKER, "--root", root], { encoding: "utf8" });
    return { code: 0, out };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    return { code: err.status ?? 1, out: `${err.stdout ?? ""}${err.stderr ?? ""}` };
  }
}

/** Build a minimal fixture tree under a temp dir. files: relPath -> content. */
function fixture(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "feature-boundary-"));
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
  }
  return dir;
}

const CLEAN_FEATURE = {
  "src/features/alpha/index.ts": `export * from "./internals";\n`,
  "src/features/alpha/internals.ts": `export const ALPHA = 1;\nexport type Alpha = { n: number };\n`,
  "src/app/page.tsx": `import { ALPHA } from "@/features/alpha";\n export default function Page() { return ALPHA; }\n`,
};

describe("feature-boundary gate (real tree)", () => {
  it("the checker passes on the current tree", () => {
    const { code, out } = runChecker(REPO_ROOT);
    expect(out).toContain("PASS");
    expect(code).toBe(0);
  });

  it("a feature directory without a public index.ts fails (R1)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/features/orphan/impl.ts": `export const X = 1;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R1]");
    expect(out).toContain("orphan");
  });
});

describe("feature-boundary gate (fail-before fixtures)", () => {
  it("a deep import into another feature fails (R2)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/features/beta/consumer.ts": `import { ALPHA } from "../alpha/internals";\n export const B = ALPHA;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R2]");
  });

  it("a deep import from the app layer fails (R2)", () => {
    const dir = fixture({
      "src/features/alpha/index.ts": `export * from "./internals";\n`,
      "src/features/alpha/internals.ts": `export const ALPHA = 1;\n`,
      "src/app/page.tsx": `import { ALPHA } from "@/features/alpha/internals";\n export default function Page() { return ALPHA; }\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R2]");
  });

  it("a feature importing another feature's public index fails (R3)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/features/beta/index.ts": `export * from "./impl";\n`,
      "src/features/beta/impl.ts": `import { ALPHA } from "@/features/alpha";\n export const B = ALPHA;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R3]");
  });

  it("a feature importing app code fails (R4)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/features/alpha/internals.ts": `import { x } from "@/app/helper";\n export const ALPHA = x;\n`,
      "src/app/helper.ts": `export const x = 1;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R4]");
  });

  it("shared code importing a feature fails (R5)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/lib/helper.ts": `import { ALPHA } from "@/features/alpha";\n export const H = ALPHA;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R5]");
  });

  it("a value cycle inside src/features fails (R6)", () => {
    const dir = fixture({
      "src/features/alpha/index.ts": `export * from "./a";\n`,
      "src/features/alpha/a.ts": `import { b } from "./b";\n export const a = b;\n`,
      "src/features/alpha/b.ts": `import { a } from "./a";\n export const b = a;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R6]");
  });

  it("a clean tree — app imports only the public index — passes", () => {
    const { code, out } = runChecker(fixture(CLEAN_FEATURE));
    expect(out).toContain("PASS");
    expect(code).toBe(0);
  });
});

describe("step 1: src/features/organizer — full API", () => {
  it("the public index exports the identity + logo API", async () => {
    const mod = await import("@/features/organizer");
    expect(typeof mod.resolveDisplayName).toBe("function");
    expect(typeof mod.organizerMonogram).toBe("function");
    expect(typeof mod.accentPassesContrast).toBe("function");
    expect(typeof mod.validateLogoFile).toBe("function");
    expect(typeof mod.processLogoFile).toBe("function");
    expect(mod.ACCENT_MIN_CONTRAST_ON_BLACK).toBe(4.5);
    expect(mod.ORGANIZER_LOGO_MAX_CHARS).toBe(400_000);
    expect(mod.LOGO_MIN_SHORT_SIDE_PX).toBe(256);
  });

  it("the public index exports the full organizer API (profiles, overrides, draft, resolution, components)", async () => {
    const mod = await import("@/features/organizer");
    // Profiles (1c).
    expect(typeof mod.getOrganizerProfile).toBe("function");
    expect(typeof mod.upsertOrganizerProfile).toBe("function");
    expect(typeof mod.resolveOrganizerProfileForEvent).toBe("function");
    expect(typeof mod.publicOrganizerProfile).toBe("function");
    expect(typeof mod.organizerProfileSummary).toBe("function");
    // Per-event overrides + effective-identity resolution (1b).
    expect(typeof mod.getEventIdentityOverrides).toBe("function");
    expect(typeof mod.upsertEventIdentityOverrides).toBe("function");
    expect(typeof mod.eventIdentityOverrideInputSchema).toBe("object");
    expect(typeof mod.resolveEffectiveIdentity).toBe("function");
    expect(typeof mod.resolveEffectiveIdentityForEvent).toBe("function");
    expect(typeof mod.createEffectiveIdentityResolver).toBe("function");
    // Profile draft + meals (1a/1b).
    expect(typeof mod.draftFromProfile).toBe("function");
    expect(typeof mod.profileMealsDraft).toBe("function");
    expect(typeof mod.profileMealsSave).toBe("function");
    expect(typeof mod.profileDraftIsDirty).toBe("function");
    expect(typeof mod.mealsEditAssertsDefault).toBe("function");
    // Shared contracts re-exported through the index (1a/1c).
    expect(typeof mod.organizerProfileInputSchema).toBe("object");
    expect(typeof mod.organizerColoursSchema).toBe("object");
    expect(typeof mod.profileNameField).toBe("function");
    expect(typeof mod.validateLogoDataUrl).toBe("function");
    expect(typeof mod.LOGO_SERVER_MESSAGES).toBe("object");
  });

  it("the remaining legacy shims re-export exactly the same symbols", async () => {
    const feature = await import("@/features/organizer");
    const identityShim = await import("@/lib/event-identity");
    const overridesShim = await import("@/lib/event-identity-overrides");
    const profilesShim = await import("@/lib/organizer-profiles");
    // Same references: each shim is a pass-through, not a copy.
    expect(identityShim.resolveEffectiveIdentity).toBe(feature.resolveEffectiveIdentity);
    expect(overridesShim.getEventIdentityOverrides).toBe(feature.getEventIdentityOverrides);
    expect(overridesShim.upsertEventIdentityOverrides).toBe(feature.upsertEventIdentityOverrides);
    expect(overridesShim.resolveEffectiveIdentityForEvent).toBe(feature.resolveEffectiveIdentityForEvent);
    expect(overridesShim.eventIdentityOverrideInputSchema).toBe(feature.eventIdentityOverrideInputSchema);
    expect(profilesShim.getOrganizerProfile).toBe(feature.getOrganizerProfile);
    expect(profilesShim.upsertOrganizerProfile).toBe(feature.upsertOrganizerProfile);
    expect(profilesShim.resolveOrganizerProfileForEvent).toBe(feature.resolveOrganizerProfileForEvent);
    expect(profilesShim.publicOrganizerProfile).toBe(feature.publicOrganizerProfile);
    expect(profilesShim.organizerProfileSummary).toBe(feature.organizerProfileSummary);
    expect(profilesShim.organizerProfileInputSchema).toBe(feature.organizerProfileInputSchema);
    expect(profilesShim.organizerColoursSchema).toBe(feature.organizerColoursSchema);
    expect(profilesShim.profileNameField).toBe(feature.profileNameField);
  });

  it("step 1 (1f): the pilot shims are deleted — nothing imports them", () => {
    // The files themselves are gone (push-time deletion already applied
    // in this tree), and no source or test file may import the old
    // paths — a re-introduced import fails loudly here, not silently
    // at the next row's re-pointing. This test file is excluded from
    // the walk: it names the deleted paths in this assertion only.
    expect(fs.existsSync(path.join(REPO_ROOT, "src/lib/organizer-identity.ts"))).toBe(false);
    expect(fs.existsSync(path.join(REPO_ROOT, "src/lib/organizer-logo.ts"))).toBe(false);
    const deadSpecifiers = [
      '"@/lib/organizer-identity"',
      '"@/lib/organizer-logo"',
      '"./organizer-identity"',
      '"./organizer-logo"',
    ];
    const walkTs = (dir: string, out: string[] = []): string[] => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walkTs(p, out);
        else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
      }
      return out;
    };
    const files = [
      ...walkTs(path.join(REPO_ROOT, "src")),
      ...walkTs(path.join(REPO_ROOT, "tests")),
    ].filter((f) => f !== path.join(REPO_ROOT, "tests/feature-boundaries.test.ts"));
    const offenders: string[] = [];
    for (const f of files) {
      const text = fs.readFileSync(f, "utf8");
      for (const spec of deadSpecifiers) {
        if (text.includes(spec)) offenders.push(`${path.relative(REPO_ROOT, f)} imports ${spec}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("step 2 (2a): template display helpers live in shared", () => {
  it("src/lib/template-display.ts is deleted — nothing imports the old path", () => {
    // Step 2 (2a): template-display.ts moved to
    // src/lib/shared/template-display.ts (1g pattern — the picker,
    // the dashboard list and /home import these helpers by VALUE
    // from client components, so they cannot live behind the
    // templates feature's server barrel). The old path is gone and
    // no source or test file may import it — a re-introduced import
    // fails loudly here. This test file is excluded from the walk:
    // it names the deleted path in this assertion only.
    expect(fs.existsSync(path.join(REPO_ROOT, "src/lib/template-display.ts"))).toBe(false);
    const deadSpecifiers = [
      '"@/lib/template-display"',
      '"./template-display"',
    ];
    const walkTs = (dir: string, out: string[] = []): string[] => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walkTs(p, out);
        else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
      }
      return out;
    };
    const files = [
      ...walkTs(path.join(REPO_ROOT, "src")),
      ...walkTs(path.join(REPO_ROOT, "tests")),
    ].filter((f) => f !== path.join(REPO_ROOT, "tests/feature-boundaries.test.ts"));
    const offenders: string[] = [];
    for (const f of files) {
      const text = fs.readFileSync(f, "utf8");
      for (const spec of deadSpecifiers) {
        if (text.includes(spec)) offenders.push(`${path.relative(REPO_ROOT, f)} imports ${spec}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the shared display helpers are the same functions the old module exported", async () => {
    const mod = await import("@/lib/shared/template-display");
    expect(typeof mod.templateHallLine).toBe("function");
    expect(typeof mod.filterTemplateSummaries).toBe("function");
    expect(typeof mod.isDuplicateTemplateName).toBe("function");
    expect(typeof mod.homeTemplateUseHref).toBe("function");
    expect(mod.homeTemplateUseHref("t-1")).toBe("/events/new?template=t-1");
  });
});

describe("step 2 (2f): src/features/templates — full API", () => {
  it("the public index exports the full templates API", async () => {
    const mod = await import("@/features/templates");
    // Snapshot shape + summary builders.
    expect(typeof mod.templateSnapshotSchema).toBe("object");
    expect(typeof mod.templateSummary).toBe("function");
    expect(typeof mod.attachSourceEventNames).toBe("function");
    // Starter templates (step 5, D3).
    expect(mod.BUILTIN_TEMPLATE_KEYS).toEqual([
      "annual-dinner",
      "wedding",
      "standing-reception",
      "conference",
    ]);
    expect(typeof mod.builtinTemplateId).toBe("function");
    expect(typeof mod.isBuiltinTemplateId).toBe("function");
    expect(typeof mod.builtinTemplateKey).toBe("function");
    expect(typeof mod.listBuiltinTemplates).toBe("function");
    expect(typeof mod.getBuiltinTemplate).toBe("function");
    // Reads + save / rename / delete.
    expect(typeof mod.getTemplate).toBe("function");
    expect(typeof mod.listTemplates).toBe("function");
    expect(typeof mod.createTemplateFromEvent).toBe("function");
    expect(typeof mod.renameTemplate).toBe("function");
    expect(typeof mod.deleteTemplate).toBe("function");
    // The demo-refusal message (the route throws it, 2e).
    expect(mod.TEMPLATE_DEMO_MESSAGE).toBe(
      "Templates cannot be saved from the demo event.",
    );
    // Display helpers re-exported from shared (2a).
    expect(typeof mod.templateHallLine).toBe("function");
    expect(typeof mod.filterTemplateSummaries).toBe("function");
    expect(typeof mod.isDuplicateTemplateName).toBe("function");
    expect(typeof mod.homeTemplateUseHref).toBe("function");
  });

  it("the legacy shim re-exports exactly the same symbols", async () => {
    const feature = await import("@/features/templates");
    const shim = await import("@/lib/templates");
    // Same references: the shim is a pass-through, not a copy.
    expect(shim.templateSnapshotSchema).toBe(feature.templateSnapshotSchema);
    expect(shim.templateSummary).toBe(feature.templateSummary);
    expect(shim.attachSourceEventNames).toBe(feature.attachSourceEventNames);
    expect(shim.BUILTIN_TEMPLATE_KEYS).toBe(feature.BUILTIN_TEMPLATE_KEYS);
    expect(shim.builtinTemplateId).toBe(feature.builtinTemplateId);
    expect(shim.isBuiltinTemplateId).toBe(feature.isBuiltinTemplateId);
    expect(shim.builtinTemplateKey).toBe(feature.builtinTemplateKey);
    expect(shim.listBuiltinTemplates).toBe(feature.listBuiltinTemplates);
    expect(shim.getBuiltinTemplate).toBe(feature.getBuiltinTemplate);
    expect(shim.getTemplate).toBe(feature.getTemplate);
    expect(shim.listTemplates).toBe(feature.listTemplates);
    expect(shim.createTemplateFromEvent).toBe(feature.createTemplateFromEvent);
    expect(shim.renameTemplate).toBe(feature.renameTemplate);
    expect(shim.deleteTemplate).toBe(feature.deleteTemplate);
    expect(shim.TEMPLATE_DEMO_MESSAGE).toBe(feature.TEMPLATE_DEMO_MESSAGE);
  });

  it("no shared file imports the feature except through the shim (R5 pin)", () => {
    // The checker already gates this on the real tree; this test names
    // the exact callers that must stay on the shim so a future
    // re-pointing does not silently break the build: shared
    // lib/components import only TYPES from @/lib/templates, and the
    // AI feature imports values through it (R3). If a file below
    // gains a value import from @/features/templates, the checker
    // fails first — this list is the human-readable record.
    const shimCallers = [
      "src/components/TemplatePicker.tsx",
      "src/components/TemplatePreview.tsx",
      "src/components/TemplateRow.tsx",
      "src/components/TemplateManageActions.tsx",
      "src/components/TemplatePickerRow.tsx",
      "src/components/dashboard/TemplatesSection.tsx",
      "src/components/new-event/newEventDerived.ts",
      "src/components/new-event/useNewEventForm.ts",
      "src/lib/shared/template-display.ts",
      "src/features/ai/create.ts",
    ];
    for (const rel of shimCallers) {
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      expect(text).toContain('"@/lib/templates"');
      expect(text).not.toContain('"@/features/templates"');
    }
  });
});
