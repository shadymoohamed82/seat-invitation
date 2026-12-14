/**
 * Bundle budget gate — first-load JS per money route (GAP 3.7).
 *
 * Usage:
 *   node scripts/check-bundle-budget.mjs [--next-dir .next]
 *        [--budgets scripts/bundle-budgets.json] [--json]
 *   npm run check:bundle        (after `npm run build`)
 *
 * Exit 0 when every budgeted route is at or under budget,
 * 1 when a route is over budget or missing from the build,
 * 2 on usage error / no build output to measure.
 *
 * WHAT IT MEASURES: for each route in the budgets file, the gzip
 * size of the union of JS chunks Next lists for that page in
 * `.next/app-build-manifest.json` PLUS the root-layout entry
 * chunk (`static/chunks/app/layout-*.js` from the `/layout`
 * entry) — downloaded on every page even though the per-page
 * manifest entry omits it. Other chunks listed only under
 * `/layout` are async (the host assistant shell): not first load
 * on guest/door/landing routes, and host pages that do load them
 * list them in their own entry. This reproduces the "First Load
 * JS" column `next build` prints within ~1 kB (verified
 * 2026-12-15: 129/174/133/134 printed vs 129.5/173.3/134.1/134.5
 * measured). CSS is measured and reported but not gated (Next
 * reports it separately too).
 *
 * WHAT IT DOES NOT MEASURE: images, fonts, lazy chunks loaded after
 * first paint (e.g. the 3D hall twin on explicit tap), server time,
 * or real-device speed. A green gate means "the JS a mid-range
 * phone must download and parse before the page is interactive did
 * not grow past the recorded budget" — nothing more. Real mid-phone
 * feel is still Shady's phone pass. See docs/perf-budget.md.
 *
 * No dependencies: node:fs + node:zlib only, so the gate cannot
 * break because a package moved. Budgets live in
 * scripts/bundle-budgets.json and are raised only deliberately, in
 * the same commit that justifies the growth.
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const KB = 1024;

export function gzipKb(buffer) {
  return zlib.gzipSync(buffer).length / KB;
}

/**
 * Chunk files for one page key, split JS vs CSS. Returns null when
 * the route is absent from the manifest (renamed route = loud
 * failure, never a silent skip).
 */
export function routeChunkFiles(appManifest, manifestKey) {
  const files = appManifest?.pages?.[manifestKey];
  if (!Array.isArray(files)) return null;
  const layout = appManifest.pages["/layout"];
  // Layout entry JS + all layout CSS (global styles are first
  // load everywhere); async layout JS stays out, per header.
  const layoutEntry = (Array.isArray(layout) ? layout : []).filter(
    (f) => /(^|\/)app\/layout-[^/]+\.js$/.test(f) || f.endsWith(".css"),
  );
  const unique = [...new Set([...files, ...layoutEntry])];
  return {
    js: unique.filter((f) => f.endsWith(".js")),
    css: unique.filter((f) => f.endsWith(".css")),
  };
}

/**
 * Measure every budgeted route against a `.next` directory.
 * `readChunk(relPath) -> Buffer` is injectable for tests.
 * Returns rows: { route, budgetKb, baselineKb, actualKb, cssKb,
 * missing } — actualKb/cssKb are null when the route is missing.
 */
export function measureRoutes(budgets, appManifest, readChunk) {
  return budgets.routes.map((entry) => {
    const chunks = routeChunkFiles(appManifest, entry.manifestKey);
    if (!chunks) {
      return { ...entry, actualKb: null, cssKb: null, missing: true };
    }
    const sum = (files) =>
      files.reduce((total, f) => total + gzipKb(readChunk(f)), 0);
    return {
      ...entry,
      actualKb: sum(chunks.js),
      cssKb: sum(chunks.css),
      missing: false,
    };
  });
}

/** Pure verdict: a row passes only when measured and <= budget. */
export function evaluateBudgets(rows) {
  const evaluated = rows.map((row) => ({
    ...row,
    ok: !row.missing && row.actualKb <= row.budgetKb,
    overKb: row.missing ? null : row.actualKb - row.budgetKb,
  }));
  return { ok: evaluated.every((r) => r.ok), rows: evaluated };
}

export function formatReport(result) {
  const lines = [
    "Bundle budget — first-load JS (gzip), per route:",
    "",
  ];
  for (const row of result.rows) {
    if (row.missing) {
      lines.push(
        `  FAIL  ${row.route}  — route not in build output ` +
          `(manifest key ${row.manifestKey}); renamed route? ` +
          `Update scripts/bundle-budgets.json deliberately.`,
      );
      continue;
    }
    const headroom = row.budgetKb - row.actualKb;
    lines.push(
      `  ${row.ok ? "ok  " : "FAIL"}  ${row.route}  ` +
        `${row.actualKb.toFixed(1)} kB / budget ${row.budgetKb} kB ` +
        `(baseline ${row.baselineKb} kB, ` +
        `${row.ok ? `${headroom.toFixed(1)} kB headroom` : `${(-headroom).toFixed(1)} kB OVER`}` +
        `, CSS ${row.cssKb.toFixed(1)} kB not gated)`,
    );
  }
  lines.push("");
  lines.push(
    result.ok
      ? "All routes within budget."
      : "BUDGET EXCEEDED — shrink the route, or raise the budget in " +
          "scripts/bundle-budgets.json in the same commit with the reason.",
  );
  return lines.join("\n");
}

function parseArgs(argv) {
  const opts = { nextDir: ".next", budgets: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--json") opts.json = true;
    else if (arg === "--next-dir") opts.nextDir = argv[++i];
    else if (arg === "--budgets") opts.budgets = argv[++i];
    else return null;
    if ((arg === "--next-dir" || arg === "--budgets") && !argv[i]) return null;
  }
  return opts;
}

export function main(argv, cwd = process.cwd()) {
  const opts = parseArgs(argv);
  if (!opts) {
    console.error(
      "Usage: node scripts/check-bundle-budget.mjs " +
        "[--next-dir .next] [--budgets scripts/bundle-budgets.json] [--json]",
    );
    return 2;
  }
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const budgetsPath = opts.budgets
    ? path.resolve(cwd, opts.budgets)
    : path.join(scriptDir, "bundle-budgets.json");
  const manifestPath = path.join(
    path.resolve(cwd, opts.nextDir),
    "app-build-manifest.json",
  );
  if (!fs.existsSync(manifestPath)) {
    console.error(
      `No build output at ${manifestPath} — run \`npm run build\` first.`,
    );
    return 2;
  }
  const budgets = JSON.parse(fs.readFileSync(budgetsPath, "utf8"));
  const appManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const nextDir = path.resolve(cwd, opts.nextDir);
  const rows = measureRoutes(budgets, appManifest, (rel) =>
    fs.readFileSync(path.join(nextDir, rel)),
  );
  const result = evaluateBudgets(rows);
  if (opts.json) console.log(JSON.stringify(result, null, 2));
  else console.log(formatReport(result));
  return result.ok ? 0 : 1;
}

const invokedDirectly =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  process.exit(main(process.argv.slice(2)));
}
