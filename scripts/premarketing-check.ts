/**
 * Pre-marketing comprehensive-testing gate check (check12 slice C).
 *
 * Read-only and offline: verifies the plan in
 * scripts/premarketing/plan.ts still matches the tree — every
 * evidence file exists, the screens matrix is the full
 * EN/AR x 390/1280 x light/dark cross product with unique shot
 * names, and .lighthouserc.json still carries its error gates.
 * Then prints the ordered runbook from docs/comprehensive-testing.md.
 *
 *   npx tsx scripts/premarketing-check.ts          # report, exit 0/1
 *   npx tsx scripts/premarketing-check.ts --json   # machine-readable
 *
 * Exit 1 = the plan has rotted (missing evidence / weakened gate);
 * fix the plan or the tree, never silence this. It runs no gate
 * itself and touches no database, network, or flag.
 */
import fs from "node:fs";
import path from "node:path";
import { GATES, SCREENS, allEvidence, screensMatrix } from "./premarketing/plan";
import { INVENTORY } from "./test-inventory";
import { checkInventory } from "./test-inventory-check";

export interface PlanCheck {
  ok: boolean;
  missing: string[];
  matrixCells: number;
  lighthouseErrors: string[];
  problems: string[];
}

export function checkPlan(root: string): PlanCheck {
  const problems: string[] = [];
  const missing = allEvidence().filter((p) => !fs.existsSync(path.join(root, p)));
  if (missing.length) problems.push(`missing evidence: ${missing.join(", ")}`);

  const cells = screensMatrix();
  const shots = new Set(cells.map((c) => c.shot));
  if (shots.size !== cells.length) problems.push("screens matrix shot names are not unique");
  for (const lang of ["en", "ar"] as const)
    for (const width of [390, 1280] as const)
      for (const theme of ["light", "dark"] as const)
        if (!cells.some((c) => c.lang === lang && c.width === width && c.theme === theme))
          problems.push(`screens matrix has no ${lang}/${width}/${theme} cell`);

  let lighthouseErrors: string[] = [];
  try {
    const rc = JSON.parse(fs.readFileSync(path.join(root, ".lighthouserc.json"), "utf8")) as {
      ci?: { assert?: { assertions?: Record<string, [string, { minScore?: number }]> } };
    };
    const a = rc.ci?.assert?.assertions ?? {};
    lighthouseErrors = Object.entries(a)
      .filter(([, v]) => v[0] === "error")
      .map(([k]) => k)
      .sort();
    for (const gate of ["categories:accessibility", "categories:best-practices"])
      if (!lighthouseErrors.includes(gate))
        problems.push(`lighthouse gate ${gate} is no longer an error assertion`);
    // An error gate with minScore lowered to ~0 is a weakened gate
    // wearing the same label — pin the floors from docs/lighthouse.md.
    const floors: Record<string, number> = {
      "categories:accessibility": 0.9,
      "categories:best-practices": 0.85,
    };
    for (const [gate, floor] of Object.entries(floors)) {
      const score = a[gate]?.[1]?.minScore;
      if (typeof score !== "number" || score < floor)
        problems.push(`lighthouse gate ${gate} minScore ${score ?? "missing"} below floor ${floor}`);
    }
  } catch {
    problems.push(".lighthouserc.json unreadable or invalid JSON");
  }

  // Screens-matrix coverage audit: the harness must actually be
  // able to produce every matrix screen (EN + AR names), otherwise
  // PLAN CHECK PASS would hide unproducible cells. Invite is shot
  // as invite-<width> / invite-ar after the guest walk.
  try {
    const harness = fs.readFileSync(path.join(root, "scripts/verify-screens.ts"), "utf8");
    for (const screen of SCREENS) {
      const en = screen.id === "invite" ? "invite-${tag}" : `"${screen.id}"`;
      const ar = `"${screen.id}-ar"`;
      if (!harness.includes(en)) problems.push(`verify-screens cannot produce EN ${screen.id} cell`);
      if (!harness.includes(ar)) problems.push(`verify-screens cannot produce AR ${screen.id} cell`);
    }
    if (!harness.includes("assertLoopbackTarget"))
      problems.push("verify-screens lost its loopback (scratch-only) guard");
  } catch {
    problems.push("scripts/verify-screens.ts unreadable for matrix coverage audit");
  }
  // Gate commands must reference files that exist (a renamed test
  // in a command string is plan rot the evidence list may miss).
  for (const g of GATES)
    for (const m of g.command.matchAll(/(tests|scripts)\/[\w./-]+\.(?:ts|js)/g))
      if (!fs.existsSync(path.join(root, m[0])))
        problems.push(`gate ${g.id} command references missing ${m[0]}`);

  // Test inventory (quality-proof): CI jobs/commands, every package
  // script and scripts/ file classified, no parked skips, visual
  // baselines/coverage claims matching the tree, docs naming every
  // entry. A documented check with no runnable command, or a CI job
  // silently dropping a required suite, fails here and in
  // tests/test-inventory-gate.test.ts.
  problems.push(...checkInventory(root).problems);

  return { ok: problems.length === 0, missing, matrixCells: cells.length, lighthouseErrors, problems };
}

function main(): void {
  const check = checkPlan(process.cwd());
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ ...check, gates: GATES.map((g) => g.id) }, null, 1));
  } else {
    console.log("Pre-marketing comprehensive testing — ordered runbook");
    console.log("(detail + entry/exit criteria: docs/comprehensive-testing.md)\n");
    GATES.forEach((g, i) => {
      console.log(`${i + 1}. [${g.id}] ${g.title}`);
      console.log(`   $ ${g.command.replaceAll("\n", "\n   $ ")}`);
      console.log(`   proves: ${g.proves}\n`);
    });
    console.log(
      `Screens matrix: ${check.matrixCells} cells (9 screens x EN/AR x 390/1280 x light/dark).`,
    );
    console.log(`Lighthouse error gates: ${check.lighthouseErrors.join(", ") || "NONE"}.`);
    const inv = checkInventory(process.cwd());
    const unproven = INVENTORY.filter((e) => e.status === "unproven").map((e) => e.id);
    console.log(
      `Test inventory: ${inv.entries} entries, CI jobs ${inv.ciJobs.join("/")}, ` +
        `visual baselines committed: ${inv.visualBaselines}, named skips: ${inv.skips.length}.`,
    );
    console.log(`Unproven (never implied green): ${unproven.join(", ")}.`);
    console.log(
      check.ok
        ? "PLAN CHECK: PASS — every evidence file exists, matrix complete, gates intact."
        : `PLAN CHECK: FAIL — ${check.problems.join("; ")}`,
    );
  }
  process.exit(check.ok ? 0 : 1);
}

// Run only when invoked directly, so tests can import checkPlan.
if (process.argv[1]?.endsWith("premarketing-check.ts")) main();
