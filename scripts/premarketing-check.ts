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
import { GATES, allEvidence, screensMatrix } from "./premarketing/plan";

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
  } catch {
    problems.push(".lighthouserc.json unreadable or invalid JSON");
  }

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
