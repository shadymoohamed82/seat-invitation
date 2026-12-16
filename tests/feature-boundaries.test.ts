/**
 * Feature-boundary gate — tests/feature-boundaries.test.ts
 *
 * The CI gate for the boundary rule (GUIDE.md §4.1, bulletproof-react):
 * `scripts/check-feature-boundaries.mjs` parses with the TypeScript
 * compiler API (already a devDependency) and runs under plain node;
 * this file wires it into the vitest suite so a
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

  it("a sibling import inside the same feature passes (internal wiring)", () => {
    const dir = fixture({
      "src/features/alpha/index.ts": `export * from "./consumer";\n`,
      "src/features/alpha/internals.ts": `export const ALPHA = 1;\n`,
      "src/features/alpha/consumer.ts": `import { ALPHA } from "./internals";\n export const B = ALPHA;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(out).toContain("PASS");
    expect(code).toBe(0);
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
    const overridesShim = await import("@/lib/event-identity-overrides");
    const profilesShim = await import("@/lib/organizer-profiles");
    // Same references: each shim is a pass-through, not a copy.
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
      "engagement",
      "katb-kitab",
      "henna",
      "birthday",
      "graduation",
      "baby-shower",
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

  it("check8: the templates + wedding-film-store shims are deleted — composition imports the indexes", () => {
    // Check8 slice B: the AI creation loaders/chip wiring moved to
    // app composition (src/app/api/ai/create-composition.ts) and
    // duplicate's film copy to duplicate-composition.ts, so no
    // caller needs either shim. The files are gone and nothing in
    // src/tests/scripts may import the old paths (this file
    // excluded: it names them in this assertion only).
    for (const rel of ["src/lib/templates.ts", "src/lib/wedding-film-store.ts"]) {
      expect(fs.existsSync(path.join(REPO_ROOT, rel)), rel).toBe(false);
    }
    const deadSpecifiers = ['"@/lib/templates"', '"@/lib/wedding-film-store"'];
    const scan = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === "node_modules" ? [] : scan(p);
        return /\.(ts|tsx|mjs)$/.test(e.name) ? [p] : [];
      });
    for (const root of ["src", "tests", "scripts"]) {
      for (const file of scan(path.join(REPO_ROOT, root))) {
        if (file.endsWith("feature-boundaries.test.ts")) continue;
        const text = fs.readFileSync(file, "utf8");
        for (const spec of deadSpecifiers) {
          expect(text.includes(spec), `${file} imports ${spec}`).toBe(false);
        }
      }
    }
    // The composition wiring imports the feature indexes directly.
    const composition = fs.readFileSync(
      path.join(REPO_ROOT, "src/app/api/ai/create-composition.ts"), "utf8");
    expect(composition).toContain('"@/features/templates"');
    expect(composition).toContain('"@/features/seating"');
    expect(composition).toContain('"@/features/organizer"');
    const dupComposition = fs.readFileSync(
      path.join(REPO_ROOT, "src/app/api/events/[id]/duplicate/duplicate-composition.ts"), "utf8");
    expect(dupComposition).toContain('"@/features/wedding-film"');
    expect(dupComposition).toContain('"@/features/events"');
  });

  it("shared type callers use shared/template-types; value wiring is app composition (R5/R3 pin)", () => {
    // Check7: template types + snapshot schema live in shared, so
    // shared lib/components import TYPES from there directly — no
    // shim, no feature import. Check8: the VALUE callers (AI
    // feature R3, shared ai-create-merge R5) drained to app
    // composition; neither file imports templates at all now.
    const typeCallers = [
      "src/components/TemplatePicker.tsx",
      "src/components/template-picker-helpers.ts",
      "src/components/TemplatePreview.tsx",
      "src/components/TemplateRow.tsx",
      "src/components/TemplateManageActions.tsx",
      "src/components/TemplatePickerRow.tsx",
      "src/components/dashboard/TemplatesSection.tsx",
      "src/lib/shared/new-event-derived.ts",
      "src/components/new-event/new-event-template-actions.ts",
      "src/lib/shared/template-display.ts",
    ];
    for (const rel of typeCallers) {
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      expect(text, rel).toContain('"@/lib/shared/template-types"');
      expect(text, rel).not.toContain('"@/lib/templates"');
      expect(text, rel).not.toContain('"@/features/templates"');
    }
    for (const rel of ["src/features/ai/create.ts", "src/lib/ai-create-merge.ts"]) {
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      expect(text, rel).not.toContain('"@/lib/templates"');
      expect(text, rel).not.toContain('"@/features/templates"');
      // The other drained shims stay drained in these two files.
      expect(text, rel).not.toContain('"@/lib/venues"');
      expect(text, rel).not.toContain('"@/lib/organizer-profiles"');
    }
  });
});

describe("row 4 (4E): src/features/guests — full API + retained shims", () => {
  it("the public index exports the full guests API", async () => {
    const mod = await import("@/features/guests");
    // Guest hub (guests.ts).
    for (const name of [
      "approveGuest", "findGuestForResend", "getDeletedGuestByToken",
      "getGuestByEntryCode", "getGuestById", "getGuestByToken",
      "listGuests", "listLinkResends", "mapGuest", "markReminderSent",
      "recordLinkResend", "regenerateToken", "registerGeneralGuest",
      "removeGuest", "restoreGuest", "saveGuests", "setGuestPhone",
      "updateGuestAnswers",
      // Seat-pick requests (seat-pick-requests.ts, D-4-6 names kept).
      "createHoldRequest", "decideBulk", "decideHoldRequest",
      "flagHoldRequest", "getHoldRequest", "listHoldRequests",
      "listHoldRequestsForGuest", "sweepDeadlineRequests",
      // Invite payload assembly (invite-payload.ts, D-4-8).
      "loadInvitePayload",
      // Shared leaves re-exported for server/test callers (D-4-2).
      "parseGuestListExcel", "parseGuestListText",
      "countCoveredSeats", "deriveStepFromPayload",
      "effectivePartyComing", "reconcileHoldRequests", "seatsOfGuest",
    ] as const) {
      expect(typeof mod[name], name).toBe("function");
    }
    expect(typeof mod.PARTY_SIZE_CAP).toBe("number");
  });

  it("the retained guests shim re-exports exactly the same symbols", async () => {
    const feature = await import("@/features/guests");
    const guestsShim = await import("@/lib/guests");
    // Same references: each shim is a pass-through, not a copy (D-4-3).
    for (const name of [
      "approveGuest", "findGuestForResend", "getDeletedGuestByToken",
      "getGuestByEntryCode", "getGuestById", "getGuestByToken",
      "listGuests", "listLinkResends", "mapGuest", "markReminderSent",
      "recordLinkResend", "regenerateToken", "registerGeneralGuest",
      "removeGuest", "restoreGuest", "saveGuests", "setGuestPhone",
      "updateGuestAnswers",
    ] as const) {
      expect(guestsShim[name], name).toBe(feature[name]);
    }
  });

  it("check6+check7: seat-pick, account-data-erasure, event-identity shims are deleted — nothing imports them", () => {
    // Check6: their only importers were same-feature siblings
    // (invite-payload, erasure-execution), which now import the
    // sibling module directly under the internal-module concept.
    // Check7: event-identity's only importer took the
    // EffectiveOrganizerIdentity type, already in shared.
    for (const rel of [
      "src/lib/seat-pick-requests.ts",
      "src/lib/account-data-erasure.ts",
      "src/lib/event-identity.ts",
    ]) {
      expect(fs.existsSync(path.join(REPO_ROOT, rel)), rel).toBe(false);
    }
    const deadSpecifiers = [
      '"@/lib/seat-pick-requests"',
      '"@/lib/account-data-erasure"',
      '"@/lib/event-identity"',
    ];
    const scan = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === "node_modules" ? [] : scan(p);
        return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
      });
    for (const root of ["src", "tests", "scripts"]) {
      for (const file of scan(path.join(REPO_ROOT, root))) {
        if (file.endsWith("feature-boundaries.test.ts")) continue;
        const text = fs.readFileSync(file, "utf8");
        for (const spec of deadSpecifiers) {
          expect(text.includes(spec), `${file} imports ${spec}`).toBe(false);
        }
      }
    }
  });

  it("row 4 deletions are gone — nothing imports the old paths, dead resends route deleted", () => {
    // 4A/4B old paths + the 4E dead GET route (D-4-5; the live
    // POST /api/invite/resend is a different route and stays).
    for (const rel of [
      "src/lib/hold-requests.ts",
      "src/lib/invite-payload.ts",
      "src/lib/parse-guest-list.ts",
      "src/components/invite/icons.tsx",
      "src/components/invite/invite-flow-logic.ts",
      "src/app/api/events/[id]/resends/route.ts",
    ]) {
      expect(fs.existsSync(path.join(REPO_ROOT, rel)), rel).toBe(false);
    }
    expect(
      fs.existsSync(path.join(REPO_ROOT, "src/app/api/invite/resend/route.ts")),
    ).toBe(true);
    const deadSpecifiers = [
      '"@/lib/hold-requests"',
      '"@/lib/invite-payload"',
      '"@/lib/parse-guest-list"',
      '"@/components/invite/icons"',
      '"@/components/invite/invite-flow-logic"',
      '"./hold-requests"',
      '"./invite-payload"',
      '"./parse-guest-list"',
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
      ...walkTs(path.join(REPO_ROOT, "scripts")),
    ].filter((f) => f !== path.join(REPO_ROOT, "tests/feature-boundaries.test.ts"));
    const offenders: string[] = [];
    for (const f of files) {
      const text = fs.readFileSync(f, "utf8");
      for (const spec of deadSpecifiers) {
        // The guests index's own sibling re-export of invite-payload
        // is the feature's internal wiring, not a stale import.
        if (spec === '"./invite-payload"' && f.endsWith("src/features/guests/index.ts")) continue;
        if (text.includes(spec)) offenders.push(`${path.relative(REPO_ROOT, f)} imports ${spec}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("no client component imports the guests server barrel (1d pin)", () => {
    const walkTsx = (dir: string, out: string[] = []): string[] => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walkTsx(p, out);
        else if (/\.tsx$/.test(e.name)) out.push(p);
      }
      return out;
    };
    const offenders = walkTsx(path.join(REPO_ROOT, "src/components")).filter((f) =>
      fs.readFileSync(f, "utf8").includes('"@/features/guests"'),
    );
    expect(offenders).toEqual([]);
  });
});

describe("row 5 (5B/5D): src/features/events — full API + retained shim", () => {
  it("the public index exports the full events API, unscoped listing deleted (D-FB4/W2-04)", async () => {
    const mod = await import("@/features/events");
    for (const name of [
      "createEvent", "createEventWithHostSecret", "getEvent",
      "hashDoorPin", "doorPinMatches", "listVisibleEvents",
      "eventVersion", "requestsVersion",
      "eventStats", "updateEventSettings",
      "hasDoorCheckins", "mealBookingCounts",
      "deleteEvent", "getDeletedEvent", "getDeletedEventByToken",
      "recordGeneralLinkOpen", "confirmedGuests",
      "setNumbersDeadline",
      // Row 5 slice 5E (E9/D-5-10): duplicate + the demo split
      // (seeder + scratch cleanup) join the feature.
      "duplicateEvent", "ensureDemoSeeded", "resetDemoEvent",
      "cleanupLiveVerificationEvents", "cleanupLiveVerificationVenues",
      // Row 5 slice 5F (E10/D-5-7): creation orchestration joins;
      // the schema vocabulary is shared, NOT on this index.
      "createEventInTransaction", "executeEventCreation",
      "finalizeEventCreation",
      // Shared event-row leaves re-exported (D-5-6).
      "mapEvent", "publicEvent",
    ] as const) {
      expect(typeof mod[name], name).toBe("function");
    }
    expect(typeof mod.DEFAULT_MEAL_AR).toBe("object");
    expect(typeof mod.DOOR_MODE_LOCKED_MESSAGE).toBe("string");
    expect(typeof mod.DEMO_EVENT_ID).toBe("string");
    expect(typeof mod.LIVE_VERIFICATION_CUTOFF).toBe("string");
    expect(Array.isArray(mod.SCRATCH_CLEANUP_IDS)).toBe(true);
    expect(Array.isArray(mod.SCRATCH_CLEANUP_RULES)).toBe(true);
    expect(Array.isArray(mod.SCRATCH_VENUE_NAMES)).toBe(true);
    // Row 5 slice 5D (E7/E8): hall reads + the seating engine are
    // seating-owned now, preview builders are shared, and the dead
    // getSeat / VENUE_LAYOUT_LOCKED_MESSAGE are deleted (D-FB5) —
    // none of them is on the events index any more.
    for (const name of [
      "listTables", "listTablesWithSeats", "listSeats", "mapSeatView",
      "isVenueLayoutLocked", "updateVenueLayout", "changeEventVenue",
      "setEventSeating", "layoutTablesForVenue", "demoLayoutTables",
      "getSeat", "SEATING_HAS_BOOKINGS_MESSAGE",
      "SEATING_NEEDS_HALL_MESSAGE", "VENUE_LAYOUT_LOCKED_MESSAGE",
    ]) {
      expect(name in mod, name).toBe(false);
    }
    const seating = await import("@/features/seating");
    for (const name of [
      "listTables", "listTablesWithSeats", "listSeats", "mapSeatView",
      "isVenueLayoutLocked", "updateVenueLayout", "changeEventVenue",
      "setEventSeating",
    ] as const) {
      expect(typeof seating[name], name).toBe("function");
    }
    expect(typeof seating.SEATING_HAS_BOOKINGS_MESSAGE).toBe("string");
    expect(typeof seating.SEATING_NEEDS_HALL_MESSAGE).toBe("string");
    expect("getSeat" in seating).toBe(false);
    expect("VENUE_LAYOUT_LOCKED_MESSAGE" in seating).toBe(false);
    const venueLayout = await import("@/lib/shared/venue-layout");
    expect(typeof venueLayout.layoutTablesForVenue).toBe("function");
    expect(typeof venueLayout.demoLayoutTables).toBe("function");
    expect(typeof venueLayout.specsToPreviewTables).toBe("function");
    // D-FB4 kept the unscoped listing off the public index;
    // ATLAS W2-04 deleted it outright — no route/OpenAPI surface
    // can serve every event because no such function exists
    // (P0-1). Same for the 5A extractions.
    expect("listEvents" in mod).toBe(false);
    expect("buildGuestCsv" in mod).toBe(false);
    expect("isNumbersFrozen" in mod).toBe(false);
    // D-5-7: schema vocabulary lives in shared, not on the index.
    expect("createSchema" in mod).toBe(false);
    expect("isRetiredVenueId" in mod).toBe(false);
    const createSchemaLeaf = await import("@/lib/shared/event-create-schema");
    expect(typeof createSchemaLeaf.isRetiredVenueId).toBe("function");
    expect(typeof createSchemaLeaf.createSchema.parse).toBe("function");
    const listing = await import("@/lib/shared/event-listing");
    expect("listEvents" in listing).toBe(false);
    expect(typeof listing.listEventsWhere).toBe("function");
  });

  it("the retained events shim re-exports exactly the same symbols (D-5-3)", async () => {
    const feature = await import("@/features/events");
    const shim = await import("@/lib/events");
    // Same references: the shim is a pass-through, not a copy.
    for (const name of Object.keys(feature) as (keyof typeof feature)[]) {
      expect(shim[name], name).toBe(feature[name]);
    }
    expect(Object.keys(shim).sort()).toEqual(Object.keys(feature).sort());
    expect("listEvents" in shim).toBe(false);
  });
});

describe("AST checker (regex failure modes + shim detection)", () => {
  it("an import spelled inside a string literal is not an import (no false positive)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/lib/doc.ts":
        'export const DOC = "import { ALPHA } from \'@/features/alpha/internals\'";\n',
    });
    const { code, out } = runChecker(dir);
    expect(out).toContain("PASS");
    expect(code).toBe(0);
  });

  it("a deep import after a comment-like string still fails (no masking hole)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/app/page.tsx":
        'const s = "/*";\nimport { ALPHA } from "@/features/alpha/internals";\nexport default function Page() { return ALPHA + s; }\n',
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R2]");
  });

  it("an inline type-only cycle is not a value cycle (R6 stays honest)", () => {
    // a -> own index is type-only, index -> a is the value edge:
    // no value cycle.
    const dir = fixture({
      "src/features/alpha/index.ts": `export * from "./a";\n`,
      "src/features/alpha/a.ts": `import { type A as Self } from "@/features/alpha";\n export type A = { self: Self };\n`,
    });
    const { code, out } = runChecker(dir);
    expect(out).toContain("PASS");
    expect(code).toBe(0);
  });

  it("a computed dynamic import inside src/ fails (R7)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/lib/loader.ts": `export async function load(name: string) { return import(name); }\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R7]");
  });

  it("require() of feature internals fails (R2)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/app/page.tsx": `const m = require("@/features/alpha/internals");\n export default function Page() { return m.ALPHA; }\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R2]");
  });

  it("import-type of feature internals fails (R2)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/app/page.tsx": `type T = import("@/features/alpha/internals").Alpha;\n export type U = T;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R2]");
  });

  it("an unresolved deep specifier into a feature fails (R2)", () => {
    const dir = fixture({
      ...CLEAN_FEATURE,
      "src/app/page.tsx": `import { X } from "@/features/alpha/gone";\n export default function Page() { return X; }\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R2]");
    expect(out).toContain("unresolved");
  });

  it("a registered shim that only re-exports its feature index passes", () => {
    const dir = fixture({
      "src/features/events/index.ts": `export const EVENTS = 1;\n`,
      "src/lib/events.ts": `export { EVENTS } from "@/features/events";\n`,
      "src/lib/consumer.ts": `import { EVENTS } from "./events";\n export const C = EVENTS;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(out).toContain("PASS");
    expect(code).toBe(0);
  });

  it("a registered shim carrying extra code fails (R5)", () => {
    const dir = fixture({
      "src/features/events/index.ts": `export const EVENTS = 1;\n`,
      "src/lib/events.ts": `export { EVENTS } from "@/features/events";\nexport const EXTRA = 2;\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R5]");
    expect(out).toContain("beyond re-export");
  });

  it("a registered shim importing feature internals fails (R5)", () => {
    const dir = fixture({
      "src/features/events/index.ts": `export * from "./hub";\n`,
      "src/features/events/hub.ts": `export const EVENTS = 1;\n`,
      "src/lib/events.ts": `export { EVENTS } from "@/features/events/hub";\n`,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R5]");
    expect(out).toContain("non-index");
  });

  it("a dead LEGACY_SHIMS registry entry fails on this repo's root shape (R5)", () => {
    const dir = fixture({
      "package.json": JSON.stringify({ name: "seat-invitation" }),
      ...CLEAN_FEATURE,
    });
    const { code, out } = runChecker(dir);
    expect(code).toBe(1);
    expect(out).toContain("[R5]");
    expect(out).toContain("missing");
  });
});
