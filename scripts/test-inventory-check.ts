/**
 * Test-inventory check — verifies scripts/test-inventory.ts
 * against the tree (quality-proof slice, 2026-12-17). Read-only,
 * offline, runs no gate itself: CI jobs/commands, every package
 * script and scripts/ file classified, no parked skips, visual
 * baselines/coverage claims matching the tree, and the testing
 * doc naming every inventory entry. Every problem is a named rot:
 * fix the tree or the inventory, never silence the check.
 */
import fs from "node:fs";
import path from "node:path";
import {
  ALLOWED_SKIPS,
  INVENTORY,
  REQUIRED_CI_JOBS,
  SCRIPT_CLASSES,
  SCRIPT_FILE_CLASSES,
} from "./test-inventory";

export interface InventoryCheck {
  ok: boolean;
  problems: string[];
  entries: number;
  ciJobs: string[];
  visualBaselines: number;
  skips: string[];
}

function read(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), "utf8");
  } catch {
    return null;
  }
}

function walkTests(root: string, dir: string, out: string[]): void {
  let names: string[] = [];
  try {
    names = fs.readdirSync(path.join(root, dir));
  } catch {
    return;
  }
  for (const name of names) {
    const rel = `${dir}/${name}`;
    const abs = path.join(root, rel);
    if (fs.statSync(abs).isDirectory()) walkTests(root, rel, out);
    else if (/\.test\.tsx?$/.test(name)) out.push(rel);
  }
}

/**
 * Verify the inventory against the tree. Read-only; runs no gate.
 * Every problem is a named rot: fix the tree or the inventory,
 * never silence the check.
 */
export function checkInventory(root: string): InventoryCheck {
  const problems: string[] = [];

  // --- CI: required jobs exist, run their command, never soft-fail.
  const ci = read(root, ".github/workflows/ci.yml");
  const ciJobs: string[] = [];
  if (ci === null) {
    problems.push(".github/workflows/ci.yml missing — CI inventory cannot be verified");
  } else {
    if (/continue-on-error:\s*true/.test(ci))
      problems.push("ci.yml contains continue-on-error: true — a required gate must fail the workflow");
    for (const { job, mustRun } of REQUIRED_CI_JOBS) {
      if (!new RegExp(`^  ${job}:`, "m").test(ci)) {
        problems.push(`ci.yml lost the ${job} job`);
        continue;
      }
      ciJobs.push(job);
      if (!ci.includes(mustRun))
        problems.push(`ci.yml ${job} job no longer runs: ${mustRun}`);
    }
    // Screens stays weekly/manual by explicit decision; if that
    // changes, the inventory + docs change in the same commit.
    if (!ci.includes("cron: \"0 3 * * 0\""))
      problems.push("ci.yml weekly screens schedule (Sun 03:00 UTC) changed — update the inventory");
    if (!/screens:[\s\S]*?if: github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'/.test(ci))
      problems.push("ci.yml screens job is no longer schedule/dispatch-only — update the inventory");
    for (const job of ["pg-race", "openapi", "lighthouse"])
      if (!new RegExp(`${job}:[\\s\\S]*?if: github\\.event_name == 'push'`).test(ci))
        problems.push(`ci.yml ${job} job lost its push/PR condition — update the inventory`);
  }

  // --- package.json: every script classified; inventory commands real.
  const pkgRaw = read(root, "package.json");
  let scripts: Record<string, string> = {};
  if (pkgRaw === null) {
    problems.push("package.json missing — script inventory cannot be verified");
  } else {
    try {
      scripts = (JSON.parse(pkgRaw) as { scripts?: Record<string, string> }).scripts ?? {};
    } catch {
      problems.push("package.json is not valid JSON");
    }
  }
  for (const name of Object.keys(scripts))
    if (!(name in SCRIPT_CLASSES))
      problems.push(`package script "${name}" is unclassified in scripts/test-inventory.ts`);
  for (const name of Object.keys(SCRIPT_CLASSES))
    if (!(name in scripts))
      problems.push(`inventory classifies package script "${name}" but package.json has no such script`);
  // A script classified "ci" must actually appear in ci.yml
  // (build/test appear as `npm run build` / `npm test`).
  if (ci !== null)
    for (const [name, cls] of Object.entries(SCRIPT_CLASSES)) {
      if (cls !== "ci") continue;
      const needle = name === "test" ? "npm test" : `npm run ${name}`;
      if (!ci.includes(needle))
        problems.push(`package script "${name}" is classified ci but ci.yml never runs ${needle}`);
    }
  // Every `npm run X` named in an inventory command must exist.
  for (const e of INVENTORY)
    for (const m of e.command.matchAll(/npm run ([\w:.-]+)/g))
      if (!(m[1] in scripts))
        problems.push(`inventory ${e.id} command references missing package script ${m[1]}`);

  // --- scripts/: every entry/helper/operator classified, recursively.
  const scriptFiles: string[] = [];
  const walkScripts = (dir: string): void => {
    let names: string[] = [];
    try {
      names = fs.readdirSync(path.join(root, dir));
    } catch {
      problems.push("scripts/ missing — script-file inventory cannot be verified");
      return;
    }
    for (const name of names) {
      const rel = `${dir}/${name}`;
      if (fs.statSync(path.join(root, rel)).isDirectory()) walkScripts(rel);
      else if (/\.(ts|mjs|js|sh|py)$/.test(name))
        scriptFiles.push(rel.slice("scripts/".length));
    }
  };
  walkScripts("scripts");
  for (const name of scriptFiles)
    if (!(name in SCRIPT_FILE_CLASSES))
      problems.push(`scripts/${name} is unclassified in scripts/test-inventory.ts`);
  for (const name of Object.keys(SCRIPT_FILE_CLASSES))
    if (!scriptFiles.includes(name))
      problems.push(`inventory classifies scripts/${name} but the file does not exist`);

  // --- Skips: only the named allowlist, nothing parked silently.
  const testFiles: string[] = [];
  walkTests(root, "tests", testFiles);
  const skips: string[] = [];
  for (const rel of testFiles) {
    const src = read(root, rel) ?? "";
    for (const m of src.matchAll(/\b(?:it|test|describe)\.(skip|todo|only)\s*\(\s*["'`]([^"'`]*)/g)) {
      const label = `${rel}: ${m[1]} "${m[2]}"`;
      skips.push(label);
      const allowed = ALLOWED_SKIPS.some(
        (a) => a.file === rel && m[2].startsWith(a.name) && m[1] === "skip",
      );
      if (!allowed)
        problems.push(`unallowed ${label} — adjudicate it or name it in ALLOWED_SKIPS with a reason`);
    }
  }
  for (const a of ALLOWED_SKIPS)
    if (!skips.some((s) => s.startsWith(`${a.file}: skip "${a.name}`)))
      problems.push(`ALLOWED_SKIPS entry ${a.name} no longer exists — remove the stale allowance`);

  // --- Visual baselines: docs must match the tree, both directions.
  let visualBaselines = 0;
  try {
    visualBaselines = fs
      .readdirSync(path.join(root, "tests/visual/__snapshots__"))
      .filter((n) => n.endsWith(".png")).length;
  } catch {
    visualBaselines = 0;
  }
  const visualReadme = read(root, "tests/visual/README.md") ?? "";
  const visualEntry = INVENTORY.find((e) => e.id === "visual-baselines");
  if (visualBaselines === 0) {
    if (!/not yet committed/i.test(visualReadme))
      problems.push(
        "tests/visual has no committed baselines but its README does not say so — first run writes, it does not diff",
      );
    if (visualEntry && visualEntry.status !== "unproven")
      problems.push("visual-baselines must stay unproven while no baselines are committed");
  } else if (visualEntry && visualEntry.status === "unproven") {
    problems.push(
      `tests/visual now has ${visualBaselines} committed baselines — upgrade visual-baselines in the inventory with the diff run that proved them`,
    );
  }

  // --- Coverage: absence is stated; adding it must update the entry.
  const vitestConfig = read(root, "vitest.config.ts") ?? "";
  const hasCoverage =
    /coverage\s*:/.test(vitestConfig) || /@vitest\/coverage/.test(pkgRaw ?? "");
  const coverageEntry = INVENTORY.find((e) => e.id === "coverage");
  if (hasCoverage && coverageEntry?.status === "unproven")
    problems.push("coverage tooling appeared — record its command/thresholds in the inventory");
  if (!hasCoverage && coverageEntry?.status !== "unproven")
    problems.push("coverage is claimed without any coverage tool/config in the tree");

  // --- Docs: every inventory id is named in the testing doc, so the
  // human table and this data cannot drift apart silently.
  const doc = read(root, "docs/comprehensive-testing.md");
  if (doc === null) {
    problems.push("docs/comprehensive-testing.md missing");
  } else {
    for (const e of INVENTORY)
      if (!doc.includes(`\`${e.id}\``))
        problems.push(`docs/comprehensive-testing.md does not name inventory entry \`${e.id}\``);
  }

  // --- Inventory self-consistency.
  const ids = new Set<string>();
  for (const e of INVENTORY) {
    if (ids.has(e.id)) problems.push(`duplicate inventory id ${e.id}`);
    ids.add(e.id);
    if (e.where === "documented-only" && e.status === "proven")
      problems.push(`inventory ${e.id} is documented-only but claimed proven`);
    if (e.status === "proven" && e.where !== "ci-push-pr")
      problems.push(`inventory ${e.id} is claimed proven but does not run on push/PR`);
  }

  return {
    ok: problems.length === 0,
    problems,
    entries: INVENTORY.length,
    ciJobs,
    visualBaselines,
    skips,
  };
}
