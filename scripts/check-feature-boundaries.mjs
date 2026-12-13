/**
 * Feature-boundary check — dependency-free, plain `node`.
 *
 * Usage:
 *   node scripts/check-feature-boundaries.mjs [--root <dir>] [--json]
 *
 * Exit 0 when the tree complies, 1 when it does not, 2 on usage error.
 *
 * THE RULE (bulletproof-react, GUIDE.md §4.1 — structure + boundary
 * rules adopted, library choices NOT adopted):
 *
 *   - A feature lives under src/features/<name>/ and exposes ONLY its
 *     public API through src/features/<name>/index.ts(x).
 *   - A feature may import only shared code (src/lib, src/components,
 *     src/hooks) and its own files. Features NEVER import each other —
 *     composition happens at the app level (src/app, src/components
 *     dashboard composition). A feature never imports src/app.
 *   - NOBODY imports a feature's internals: any import resolving to
 *     src/features/<name>/<anything-but-index> is a violation, whoever
 *     the importer is (app, tests, scripts, another feature, shared).
 *   - Shared code (src/lib, src/components, src/hooks) may NOT import
 *     from src/features/ at all — not even the public index — because
 *     shared sits BELOW features in the layering. The single exception
 *     is a registered legacy shim (LEGACY_SHIMS below): a file whose
 *     whole content is re-exports from one feature's public index,
 *     kept only so old import paths keep working while callers move.
 *     Each shim is named future work: delete it once its callers
 *     import @/features/<name> directly.
 *   - No value import cycle may exist wholly inside src/features/.
 *     (Type-only cycles are erased at compile time and are not flagged.)
 *
 * The check is static and regex-based (the same parser shape as the
 * audit in docs/feature-boundary-audit.md). It deliberately has no
 * dependency: no ESLint, no plugin, no workflow-file change — the
 * vitest test tests/feature-boundaries.test.ts runs this script, so
 * CI fails on a violation through the existing suite.
 *
 * On ESLint: the guide's mechanism is an ESLint boundary rule. That
 * is the right long-term enforcement (richer messages, editor
 * feedback), but the repo has NO eslint config today and adding
 * eslint + a plugin is a new dependency, which needs the
 * coordinator's decision. This script is the CI gate either way; if
 * ESLint lands later it must enforce AT LEAST these rules.
 *
 * Limitations (named, not hidden):
 *   - Static regex parsing, not a TS AST: a commented-out import is
 *     ignored (comments are masked first), but an import specifier
 *     built dynamically (e.g. `await import(variable)`) is invisible
 *     to this check. Dynamic imports of feature internals must not
 *     exist; grep for `import(` when in doubt.
 *   - Barrel re-exports (`export ... from`) count as imports, because
 *     they create the same dependency.
 */

import fs from "node:fs";
import path from "node:path";

// ---------------------------------------------------------------------------
// Legacy shims: old path -> the ONE feature it may re-export from.
// A shim file must contain ONLY re-export statements from that
// feature's public index.ts. Anything else in the file fails the check.
// ---------------------------------------------------------------------------
const LEGACY_SHIMS = {
  // Step 1 (feature boundaries): the organizer-rest moves below land
  // behind the feature index; each shim serves only the callers that
  // cannot import the feature yet (shared lib/components, or another
  // feature — R5/R3). Delete a shim once its last caller re-points.
  // Step 1 (1f): the pilot shims (organizer-identity.ts,
  // organizer-logo.ts) are DELETED — their 12 + 1 callers re-pointed
  // to @/features/organizer (app/tests) or @/lib/shared (shared code).
  "src/lib/event-identity.ts": "organizer",
  "src/lib/event-identity-overrides.ts": "organizer",
  // Step 1 (1c): the logo-server shim is gone — its last caller
  // (profiles.ts) now imports the gates from shared, and the tests
  // import them from the feature index.
  "src/lib/organizer-profiles.ts": "organizer",
  // Step 2 (feature boundaries): the templates move lands behind the
  // feature index; the shim serves only the callers that cannot
  // import the feature yet — shared lib/components (type-only, R5)
  // and the AI feature (values, R3). Delete it once the last caller
  // re-points (rows 3/5/7 own those callers).
  "src/lib/templates.ts": "templates",
  // Step 3 (feature boundaries, row 3): the seating moves land behind
  // the feature index. At step (l) the webgl, place-cards, vision,
  // retired-venues, demo-layout, custom-venue and parse-venue shims
  // were DELETED (callers re-pointed to the index or to shared).
  // Four shims remain, each a recorded exception:
  // - keep-apart + seating-rules: PERMANENT intra-feature wiring
  //   (coordinator ruling, row 3): booking.ts imports the rules
  //   engine through them because R2 forbids a sibling value import
  //   and importing the index would be an R6 cycle. If the checker
  //   ever gains an internal-module concept, these move inside first.
  // - venues + booking: their implementations are feature-resident
  //   and server-only, but feature callers (the events feature's
  //   own modules since row 5 — R3/R2) and other
  //   features (templates, ai, organizer, guests —
  //   R3) cannot import the seating index. Row 4 landed and they
  //   are STILL retained (D-4-3: the guests feature cannot import
  //   the seating index either); they delete when the remaining
  //   caller rows (5/7) land or a checker internal-module concept
  //   exists — same mechanism as the two ruled shims above.
  "src/lib/keep-apart.ts": "seating",
  "src/lib/seating-rules.ts": "seating",
  "src/lib/venues.ts": "seating",
  "src/lib/booking.ts": "seating",
  // Row 4 (feature boundaries, 4B): the guests server modules land
  // behind the feature index; two shims remain, each a recorded
  // exception (D-4-3, row-3 permanent-wiring mechanism):
  // - guests: seating feature callers (R3), shared lib callers
  //   checkin (R5, row 6) + events duplicate (R3, row 5), and the
  //   guests feature's
  //   own siblings seat-pick-requests/invite-payload (R2; importing
  //   the index would be an R6 cycle).
  // - seat-pick-requests: the sibling invite-payload only (R2).
  "src/lib/guests.ts": "guests",
  "src/lib/seat-pick-requests.ts": "guests",
  // Row 5 (feature boundaries, 5B): the events hub lands behind the
  // feature index; the shim is PERMANENT wiring (D-5-3, row-3/4
  // mechanism): seating/guests/templates feature callers (R3),
  // the events feature's own siblings (R2), the client
  // DuplicateForm type import (R5) cannot import the events index.
  // Tests/scripts migrated in 5H (E11 as amended); the one remaining
  // test import is the shim-equivalence pin. The unscoped
  // listing was deleted outright (ATLAS W2-04; D-FB4 had kept it
  // off the index and the shim) — listVisibleEvents is the only
  // listing that exists.
  "src/lib/events.ts": "events",
};

const SHARED_DIRS = ["src/lib", "src/components", "src/hooks"];
const FEATURES_DIR = "src/features";

function parseArgs(argv) {
  const out = { root: process.cwd(), json: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--root") {
      out.root = path.resolve(argv[++i] ?? "");
      if (!out.root || argv[i] === undefined) return null;
    } else if (argv[i] === "--json") {
      out.json = true;
    } else {
      return null;
    }
  }
  return out;
}

// Mask comments with spaces (newlines preserved) so match indices and
// line numbers stay true to the original file.
function maskComments(text) {
  let out = "";
  let i = 0;
  const n = text.length;
  while (i < n) {
    if (text[i] === "/" && text[i + 1] === "*") {
      let j = text.indexOf("*/", i + 2);
      if (j < 0) j = n - 2;
      for (let k = i; k <= j + 1 && k < n; k++) out += text[k] === "\n" ? "\n" : " ";
      i = j + 2;
    } else if (text[i] === "/" && text[i + 1] === "/") {
      let j = text.indexOf("\n", i);
      if (j < 0) j = n;
      for (let k = i; k < j; k++) out += " ";
      i = j;
    } else {
      out += text[i];
      i++;
    }
  }
  return out;
}

const IMPORT_RES = [
  /import\s+(?:type\s+)?[\s\S]*?from\s*['"]([^'"]+)['"]/g,
  /import\s*\(\s*['"]([^'"]+)['"]/g,
  /export\s+(?:type\s+)?[\s\S]*?from\s*['"]([^'"]+)['"]/g,
  /import\s*['"]([^'"]+)['"]/g,
];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function resolveSpecifier(root, fromFile, spec) {
  const srcDir = path.join(root, "src");
  let base = null;
  if (spec.startsWith("@/")) base = path.join(srcDir, spec.slice(2));
  else if (spec.startsWith("./") || spec.startsWith("../")) {
    base = path.resolve(path.dirname(fromFile), spec);
  } else {
    return null; // external package / node builtin / next/* — out of scope
  }
  const candidates = [
    base,
    base + ".ts",
    base + ".tsx",
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ];
  for (const c of candidates) {
    try {
      if (fs.statSync(c).isFile()) return toPosix(path.relative(root, c));
    } catch {
      // not this candidate
    }
  }
  return null; // non-TS target (css, asset, json) — out of scope
}

function featureOf(relPath) {
  const m = /^src\/features\/([^/]+)\//.exec(relPath);
  return m ? m[1] : null;
}

function isFeatureIndex(relPath) {
  return /^src\/features\/[^/]+\/index\.tsx?$/.test(relPath);
}

function kindOf(relPath) {
  if (featureOf(relPath)) return "feature";
  if (relPath.startsWith("src/app/")) return "app";
  if (SHARED_DIRS.some((d) => relPath === d || relPath.startsWith(d + "/"))) return "shared";
  if (relPath === "src/instrumentation.ts") return "shared";
  if (relPath.startsWith("tests/")) return "test";
  if (relPath.startsWith("scripts/")) return "script";
  return "other";
}

function isShimFile(relPath, root) {
  const feature = LEGACY_SHIMS[relPath];
  if (!feature) return { shim: false };
  const text = maskComments(fs.readFileSync(path.join(root, relPath), "utf8"));
  // Every import/export statement must target the registered feature's index.
  const bad = [];
  for (const re of IMPORT_RES) {
    let m;
    while ((m = re.exec(text))) {
      const target = resolveSpecifier(root, path.join(root, relPath), m[1]);
      if (target !== `src/features/${feature}/index.ts` && target !== `src/features/${feature}/index.tsx`) {
        bad.push(m[1]);
      }
    }
  }
  if (bad.length > 0) {
    return { shim: false, reason: `shim imports non-index target(s): ${bad.join(", ")}` };
  }
  // Nothing but import/export statements may remain.
  const stripped = text
    .replace(/import\s+(?:type\s+)?[\s\S]*?from\s*['"][^'"]+['"]\s*;?/g, "")
    .replace(/import\s*\(\s*['"][^'"]+['"]\s*\)\s*;?/g, "")
    .replace(/export\s+(?:type\s+)?[\s\S]*?from\s*['"][^'"]+['"]\s*;?/g, "")
    .replace(/import\s*['"][^'"]+['"]\s*;?/g, "")
    .replace(/['"][^'"]*['"]/g, "")
    .replace(/[{}(),;:\s]/g, "");
  if (/[A-Za-z0-9_$]/.test(stripped)) {
    return { shim: false, reason: "shim contains code beyond re-export statements" };
  }
  return { shim: true, feature };
}

export function checkBoundaries(root) {
  const violations = [];
  const add = (rule, file, line, message) => violations.push({ rule, file, line, message });

  const srcDir = path.join(root, "src");
  const featuresDir = path.join(root, FEATURES_DIR);

  // R1: every feature directory must expose a public index.
  if (fs.existsSync(featuresDir)) {
    for (const e of fs.readdirSync(featuresDir, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const idxTs = path.join(featuresDir, e.name, "index.ts");
      const idxTsx = path.join(featuresDir, e.name, "index.tsx");
      if (!fs.existsSync(idxTs) && !fs.existsSync(idxTsx)) {
        add("R1", `src/features/${e.name}`, 0, `feature '${e.name}' has no public index.ts — add src/features/${e.name}/index.ts exposing its public API`);
      }
    }
  }

  // Collect all TS/TSX files under src/, tests/ and scripts/.
  const files = [
    ...walk(srcDir),
    ...walk(path.join(root, "tests")),
    ...walk(path.join(root, "scripts")),
  ].map((f) => toPosix(path.relative(root, f)));

  // Value-import graph inside src/features, for R6 cycle detection.
  const featureValueEdges = new Map(); // file -> Set<file>

  for (const rel of files) {
    const abs = path.join(root, rel);
    const text = maskComments(fs.readFileSync(abs, "utf8"));
    const importerFeature = featureOf(rel);
    const importerKind = kindOf(rel);
    const shim = importerKind === "shared" ? isShimFile(rel, root) : { shim: false };

    for (const re of IMPORT_RES) {
      let m;
      while ((m = re.exec(text))) {
        const spec = m[1];
        const line = text.slice(0, m.index).split("\n").length;
        const isType = /^\s*(import|export)\s+type\b/.test(m[0]);
        const target = resolveSpecifier(root, abs, spec);
        if (!target) continue;

        const targetFeature = featureOf(target);

        // R2: no deep import into a feature — whoever the importer is.
        // The one exemption is the feature's own index.ts: assembling
        // the public API from its own internals is its job.
        const ownIndex = importerFeature === targetFeature && isFeatureIndex(rel);
        if (targetFeature && !isFeatureIndex(target) && !ownIndex) {
          add(
            "R2",
            rel,
            line,
            `deep import into feature '${targetFeature}' (${spec} -> ${target}); import only the public API 'src/features/${targetFeature}/index.ts'`,
          );
        }

        // R3: a feature never imports another feature, even via its index.
        if (importerFeature && targetFeature && targetFeature !== importerFeature) {
          add(
            "R3",
            rel,
            line,
            `feature '${importerFeature}' imports feature '${targetFeature}' (${spec}); features never import each other — compose at the app level or promote the shared piece to src/lib`,
          );
        }

        // R4: a feature never imports the app layer.
        if (importerFeature && target.startsWith("src/app/")) {
          add("R4", rel, line, `feature '${importerFeature}' imports app code (${spec}); the dependency runs app -> feature, never the reverse`);
        }

        // R5: shared code never imports from features, except a registered shim.
        if (importerKind === "shared" && targetFeature) {
          if (shim.shim) {
            // Validated below (once per file); the import itself is allowed.
          } else if (shim.reason) {
            add("R5", rel, line, `invalid legacy shim: ${shim.reason}`);
          } else {
            add(
              "R5",
              rel,
              line,
              `shared code imports feature '${targetFeature}' (${spec}); shared sits below features — move the shared piece into the feature, or register a legacy re-export shim in LEGACY_SHIMS`,
            );
          }
        }

        // R6 graph: value imports between files inside src/features.
        if (importerFeature && targetFeature && !isType) {
          if (!featureValueEdges.has(rel)) featureValueEdges.set(rel, new Set());
          featureValueEdges.get(rel).add(target);
        }
      }
    }

    // A registered shim that imports nothing from its feature is a dead shim.
    if (shim.shim) {
      const hasFeatureImport = (() => {
        const t = maskComments(fs.readFileSync(abs, "utf8"));
        for (const re of IMPORT_RES) {
          let m;
          while ((m = re.exec(t))) {
            const target = resolveSpecifier(root, abs, m[1]);
            if (target && featureOf(target)) return true;
          }
        }
        return false;
      })();
      if (!hasFeatureImport) {
        add("R5", rel, 0, `registered legacy shim for feature '${shim.feature}' no longer re-exports it — remove the LEGACY_SHIMS entry and the file`);
      }
    } else if (LEGACY_SHIMS[rel] && shim.reason) {
      add("R5", rel, 0, `invalid legacy shim for feature '${LEGACY_SHIMS[rel]}': ${shim.reason}`);
    }
  }

  // R6: value cycles wholly inside src/features.
  const seenCycles = new Set();
  const visit = (node, stack) => {
    if (stack.includes(node)) {
      const cycle = stack.slice(stack.indexOf(node));
      cycle.push(node);
      const key = [...cycle].sort().join("|");
      if (!seenCycles.has(key)) {
        seenCycles.add(key);
        add("R6", cycle[0], 0, `value import cycle inside src/features: ${cycle.join(" -> ")}`);
      }
      return;
    }
    const next = featureValueEdges.get(node);
    if (!next) return;
    for (const m of next) visit(m, [...stack, node]);
  };
  for (const node of featureValueEdges.keys()) visit(node, []);

  return violations;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args) {
    console.error("usage: node scripts/check-feature-boundaries.mjs [--root <dir>] [--json]");
    process.exit(2);
  }
  const violations = checkBoundaries(args.root);
  if (args.json) {
    console.log(JSON.stringify({ root: args.root, violations }, null, 2));
  } else if (violations.length === 0) {
    console.log("PASS: feature boundaries clean — every feature exposes only its public index.ts, no deep imports, no feature-to-feature imports, no shared-to-feature imports.");
  } else {
    for (const v of violations) {
      console.log(`VIOLATION [${v.rule}] ${v.file}${v.line ? ":" + v.line : ""} — ${v.message}`);
    }
    console.log(`FAIL: ${violations.length} feature-boundary violation(s). See docs/feature-boundary-audit.md for the rules and the migration plan.`);
  }
  process.exit(violations.length === 0 ? 0 : 1);
}

// ESM main-module check: run as a CLI, stay importable for tests.
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
