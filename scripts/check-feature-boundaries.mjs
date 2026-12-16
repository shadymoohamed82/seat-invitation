/**
 * Feature-boundary check — AST-based (TypeScript compiler API).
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
 *   - NOBODY OUTSIDE a feature imports its internals: any import
 *     resolving to src/features/<name>/<anything-but-index> is a
 *     violation when the importer is app, tests, scripts, another
 *     feature, or shared. Inside the feature, sibling modules are
 *     internal wiring (the internal-module concept): a feature's own
 *     files may import each other — encapsulation is about the
 *     boundary, and R6 still forbids value cycles among them.
 *   - Shared code (src/lib, src/components, src/hooks) may NOT import
 *     from src/features/ at all — not even the public index — because
 *     shared sits BELOW features in the layering. The single exception
 *     is a registered legacy shim (LEGACY_SHIMS below): a file whose
 *     whole content is re-exports from one feature's public index,
 *     kept only so old import paths keep working while callers move.
 *     Each shim is named future work: delete it once its callers
 *     import @/features/<name> directly. A registered shim whose file
 *     is gone is itself a violation (dead registry entry).
 *   - No value import cycle may exist wholly inside src/features/.
 *     (Type-only cycles are erased at compile time and are not flagged;
 *     inline `import { type X }` counts as type-only when every named
 *     binding is type-only and there is no default/namespace binding.)
 *   - R7: inside src/, a dynamic import()/require() whose specifier is
 *     not a string literal is a violation — its target cannot be
 *     boundary-checked, so it must not exist there. (tests/ and
 *     scripts/ are exempt: they load fixtures/jsdom by computed path;
 *     that exemption is a named limit, see below.)
 *
 * HOW IT PARSES: every .ts/.tsx file is parsed with the TypeScript
 * compiler API (`typescript`, already a devDependency — ^5.8.2 in
 * package.json, Apache-2.0; no new dependency, no external code
 * copied). Import declarations, export-from declarations, dynamic
 * import() with a literal specifier, require() with a literal
 * specifier, and import-type nodes (`type X = import("...")`, counted
 * type-only) are all read from the AST, so comments and string
 * literals can neither hide a real import nor fake one — the two
 * failure modes of the previous regex parser. A file that does not
 * parse is a violation (R0), never silently skipped. If the
 * `typescript` package is missing the checker fails to start
 * (non-zero exit) rather than falling back to a weaker check: run
 * `npm ci` first, as CI does.
 *
 * The vitest test tests/feature-boundaries.test.ts runs this script,
 * so CI fails on a violation through the existing suite.
 *
 * Limitations (named, not hidden):
 *   - Specifier RESOLUTION is still path arithmetic (@/ -> src/,
 *     relative -> file dir, .ts/.tsx/index probing), not the TS
 *     module resolver: tsconfig `paths` aliases other than @/ are
 *     invisible, and a specifier resolving to a non-TS asset
 *     (css/json) is out of scope. An unresolved specifier that still
 *     points INTO src/features/<name>/<deep> is flagged R2 (deep
 *     intent) even when the target file is missing.
 *   - R7 covers src/ only; computed dynamic imports in tests/ and
 *     scripts/ are not boundary-checked.
 *   - Re-export chains through a feature index are the public API by
 *     definition; what the index chooses to expose is a review
 *     decision, not something this checker judges.
 *   - Barrel re-exports (`export ... from`) count as imports, because
 *     they create the same dependency.
 */

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

// ---------------------------------------------------------------------------
// Legacy shims: old path -> the ONE feature it may re-export from.
// A shim file must contain ONLY re-export statements from that
// feature's public index.ts. Anything else in the file fails the check.
// Inventory + owners/next step: docs/feature-boundary-audit.md is the
// historical audit; the live inventory is this registry plus the
// per-shim comments below (each names why it is retained and what
// deletes it). Count at this revision: 8 shims — organizer x2
// (event-identity-overrides, organizer-profiles),
// seating x4 (keep-apart, seating-rules, venues,
// booking), guests x1, events x1. Check8 slice B (composition
// drain): the templates + wedding-film-store shims are DELETED —
// the AI creation loaders/chip wiring that read seating +
// organizer + templates together moved to app composition
// (src/app/api/ai/create-composition.ts, importing the feature
// indexes directly), assembly reads venues from its loaded
// context, the confirm gate takes the live venue predicate
// injected, venue-access moved beside its routes, and duplicate's
// film copy moved to app composition
// (duplicate-composition.ts). No checker rule was weakened.
// Check7 slice B
// (shared type surfaces): the event-identity shim is DELETED — its
// only importer took the EffectiveOrganizerIdentity TYPE, which
// already lives in shared/organizer-identity-resolution; template
// types + snapshot schema moved to shared/template-types and
// seating-rule types to shared/seating-rule-types, draining every
// shared type-only importer of the templates/seating-rules shims
// (and DuplicateForm's PublicEvent type to shared/event-row).
// Every shim below now survives ONLY for VALUE importers in another
// feature (R3) or shared code (R5). Check6 slice B
// (internal-module concept): seat-pick-requests + account-data-
// erasure shims DELETED (their only importers were same-feature
// siblings, now importing the sibling module directly), and every
// same-feature sibling importer of the keep-apart / seating-rules /
// venues / guests / events shims re-pointed the same way. Every
// shim below survives ONLY for boundary-blocked importers: another
// feature (R3) or shared code (R5) — neither may import a feature
// index, and no checker rule was weakened to delete them.
// Check11 slice B: ai scope-context drained from both organizer
// shims to app-composition injection (writing-branch passes the
// organizer resolvers into buildWritingContext); shim importers
// 38 -> 36, 8 shims remain, each retained for core cross-feature
// wiring named in docs/feature-boundary-audit.md.
// ---------------------------------------------------------------------------
const LEGACY_SHIMS = {
  // Step 1 (feature boundaries): the organizer-rest moves below land
  // behind the feature index; each shim serves only the callers that
  // cannot import the feature yet (shared lib/components, or another
  // feature — R5/R3). Delete a shim once its last caller re-points.
  // Step 1 (1f): the pilot shims (organizer-identity.ts,
  // organizer-logo.ts) are DELETED — their 12 + 1 callers re-pointed
  // to @/features/organizer (app/tests) or @/lib/shared (shared code).
  // Check7: event-identity shim DELETED (type-only importer -> shared).
  "src/lib/event-identity-overrides.ts": "organizer",
  // Step 1 (1c): the logo-server shim is gone — its last caller
  // (profiles.ts) now imports the gates from shared, and the tests
  // import them from the feature index.
  "src/lib/organizer-profiles.ts": "organizer",
  // Step 3 (feature boundaries, row 3): the seating moves land behind
  // the feature index. At step (l) the webgl, place-cards, vision,
  // retired-venues, demo-layout, custom-venue and parse-venue shims
  // were DELETED (callers re-pointed to the index or to shared).
  // Four shims remain, each a recorded exception:
  // - keep-apart + seating-rules: the seating siblings moved
  //   inside at check6 (booking-* import ./seating-rules directly);
  //   retained for guests + templates feature VALUE callers (R3).
  //   Check7: rule types moved to shared, draining the panel (R5).
  // - venues + booking: implementations feature-resident and
  //   server-only; seating siblings moved inside at check6, but
  //   other features (events, guests, templates, ai, organizer,
  //   halls — R3) and shared lib (ai-create-merge, venue-access —
  //   R5) cannot import the seating index.
  "src/lib/keep-apart.ts": "seating",
  "src/lib/seating-rules.ts": "seating",
  "src/lib/venues.ts": "seating",
  "src/lib/booking.ts": "seating",
  // Row 4 (feature boundaries, 4B): the guests server modules land
  // behind the feature index. Check6: the seat-pick-requests shim
  // is DELETED (sibling-only importer moved inside) and the guests
  // siblings import ./guests directly; the guests shim remains for
  // checkin / events-duplicate / seating feature callers (R3).
  "src/lib/guests.ts": "guests",
  // Row 5 (feature boundaries, 5B): the events hub lands behind the
  // feature index; the shim is PERMANENT wiring (D-5-3, row-3/4
  // mechanism): seating/guests/templates/ai/halls feature VALUE
  // callers (R3) cannot import the events index (events siblings
  // moved inside at check6; DuplicateForm's PublicEvent type moved
  // to shared/event-row at check7).
  // Tests/scripts migrated in 5H (E11 as amended); the one remaining
  // test import is the shim-equivalence pin. The unscoped
  // listing was deleted outright (ATLAS W2-04; D-FB4 had kept it
  // off the index and the shim) — listVisibleEvents is the only
  // listing that exists.
  "src/lib/events.ts": "events",
  // Market-gaps2 slice B account-data-erasure shim: DELETED at
  // check6 — erasure-execution imports ./erasure directly.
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

// Resolve an internal specifier to a repo-relative .ts/.tsx path.
// Returns { target } when a file exists, { unresolvedFeatureDeep }
// when it points into a feature's internals but no file exists, or
// {} for external packages and non-TS assets (out of scope).
function resolveSpecifier(root, fromFile, spec) {
  const srcDir = path.join(root, "src");
  let base = null;
  if (spec.startsWith("@/")) base = path.join(srcDir, spec.slice(2));
  else if (spec.startsWith("./") || spec.startsWith("../")) {
    base = path.resolve(path.dirname(fromFile), spec);
  } else {
    return {}; // external package / node builtin / next/* — out of scope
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
      if (fs.statSync(c).isFile()) return { target: toPosix(path.relative(root, c)) };
    } catch {
      // not this candidate
    }
  }
  const rel = toPosix(path.relative(root, base));
  if (/^src\/features\/[^/]+\/.+/.test(rel) && !/^src\/features\/[^/]+\/index$/.test(rel)) {
    return { unresolvedFeatureDeep: rel };
  }
  return {}; // non-TS target (css, asset, json) or tsc's problem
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

function parseFile(abs, rel) {
  const text = fs.readFileSync(abs, "utf8");
  const kind = rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, kind);
}

function lineOf(sf, node) {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

// True when an import clause binds only types: `import type ...`, or
// every named binding is inline `type` and there is no default or
// namespace (value) binding. Side-effect imports are value imports.
function importIsTypeOnly(clause) {
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  if (clause.name) return false;
  const bindings = clause.namedBindings;
  if (!bindings || !ts.isNamedImports(bindings)) return false;
  return bindings.elements.length > 0 && bindings.elements.every((e) => e.isTypeOnly);
}

function literalSpecifier(node) {
  if (ts.isStringLiteral(node)) return node.text;
  if (ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return null;
}

// Every module reference in one file, from the AST:
// { spec, line, isType } for literal specifiers, plus
// { computed: true, line } for import()/require() we cannot read.
function moduleReferences(sf) {
  const refs = [];
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      refs.push({
        spec: node.moduleSpecifier.text,
        line: lineOf(sf, node),
        isType: importIsTypeOnly(node.importClause),
      });
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      refs.push({
        spec: node.moduleSpecifier.text,
        line: lineOf(sf, node),
        isType: node.isTypeOnly === true,
      });
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      const spec = literalSpecifier(node.argument.literal);
      if (spec !== null) refs.push({ spec, line: lineOf(sf, node), isType: true });
    } else if (ts.isCallExpression(node)) {
      const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire = ts.isIdentifier(node.expression) && node.expression.text === "require";
      if (isDynamicImport || isRequire) {
        const spec = node.arguments.length > 0 ? literalSpecifier(node.arguments[0]) : null;
        if (spec !== null) refs.push({ spec, line: lineOf(sf, node), isType: false });
        else refs.push({ computed: true, line: lineOf(sf, node), isType: false });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return refs;
}

// A registered shim is valid only when EVERY top-level statement is
// an import/export-from of its one feature's public index.
function shimVerdict(root, rel) {
  const feature = LEGACY_SHIMS[rel];
  if (!feature) return { shim: false };
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) {
    return { shim: false, reason: `registered legacy shim file is missing — remove the LEGACY_SHIMS entry` };
  }
  const sf = parseFile(abs, rel);
  let sawFeatureRef = false;
  for (const stmt of sf.statements) {
    const isRef =
      (ts.isImportDeclaration(stmt) || ts.isExportDeclaration(stmt)) &&
      stmt.moduleSpecifier &&
      ts.isStringLiteral(stmt.moduleSpecifier);
    if (!isRef) {
      return { shim: false, reason: "shim contains code beyond re-export statements" };
    }
    const { target } = resolveSpecifier(root, abs, stmt.moduleSpecifier.text);
    if (target !== `src/features/${feature}/index.ts` && target !== `src/features/${feature}/index.tsx`) {
      return {
        shim: false,
        reason: `shim imports non-index target(s): ${stmt.moduleSpecifier.text}`,
      };
    }
    sawFeatureRef = true;
  }
  if (!sawFeatureRef) {
    return {
      shim: false,
      reason: `registered legacy shim for feature '${feature}' no longer re-exports it — remove the LEGACY_SHIMS entry and the file`,
    };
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

  // Dead registry entries fail even though no file is visited for
  // them. The registry names files in THIS repo, so the dead-entry
  // check runs only on a root that is this repo (package.json name);
  // synthetic fixture roots exercise the rules without inheriting
  // the registry. A shim file present in a fixture is still judged.
  const isThisRepo = (() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).name === "seat-invitation";
    } catch {
      return false;
    }
  })();
  for (const rel of isThisRepo ? Object.keys(LEGACY_SHIMS) : []) {
    if (!fs.existsSync(path.join(root, rel))) {
      add("R5", rel, 0, `invalid legacy shim for feature '${LEGACY_SHIMS[rel]}': registered legacy shim file is missing — remove the LEGACY_SHIMS entry`);
    }
  }

  const files = [
    ...walk(srcDir),
    ...walk(path.join(root, "tests")),
    ...walk(path.join(root, "scripts")),
  ].map((f) => toPosix(path.relative(root, f)));

  // Value-import graph inside src/features, for R6 cycle detection.
  const featureValueEdges = new Map(); // file -> Set<file>

  for (const rel of files) {
    const abs = path.join(root, rel);
    const sf = parseFile(abs, rel);
    if (sf.parseDiagnostics.length > 0) {
      const d = sf.parseDiagnostics[0];
      add("R0", rel, 0, `file does not parse (${ts.flattenDiagnosticMessageText(d.messageText, " ")}); the boundary check cannot verify it`);
      continue;
    }
    const importerFeature = featureOf(rel);
    const importerKind = kindOf(rel);
    const shim = importerKind === "shared" ? shimVerdict(root, rel) : { shim: false };
    if (LEGACY_SHIMS[rel] && shim.reason) {
      add("R5", rel, 0, `invalid legacy shim for feature '${LEGACY_SHIMS[rel]}': ${shim.reason}`);
    }

    for (const ref of moduleReferences(sf)) {
      if (ref.computed) {
        // R7: unverifiable dynamic load inside src/.
        if (rel.startsWith("src/")) {
          add("R7", rel, ref.line, "dynamic import()/require() with a non-literal specifier inside src/ cannot be boundary-checked — use a string literal");
        }
        continue;
      }
      const { target, unresolvedFeatureDeep } = resolveSpecifier(root, abs, ref.spec);
      if (unresolvedFeatureDeep) {
        const deepFeature = featureOf(unresolvedFeatureDeep + "/x");
        const internal = importerFeature !== null && importerFeature === deepFeature;
        if (!internal) {
          add("R2", rel, ref.line, `deep import into feature '${deepFeature}' (${ref.spec} -> ${unresolvedFeatureDeep}, unresolved); import only the public API 'src/features/${deepFeature}/index.ts'`);
        }
        continue;
      }
      if (!target) continue;

      const targetFeature = featureOf(target);

      // R2: no deep import into a feature from OUTSIDE it. Inside
      // the feature, sibling imports are internal wiring (the
      // internal-module concept); R6 still forbids value cycles.
      const internal = importerFeature !== null && importerFeature === targetFeature;
      if (targetFeature && !isFeatureIndex(target) && !internal) {
        add(
          "R2",
          rel,
          ref.line,
          `deep import into feature '${targetFeature}' (${ref.spec} -> ${target}); import only the public API 'src/features/${targetFeature}/index.ts'`,
        );
      }

      // R3: a feature never imports another feature, even via its index.
      if (importerFeature && targetFeature && targetFeature !== importerFeature) {
        add(
          "R3",
          rel,
          ref.line,
          `feature '${importerFeature}' imports feature '${targetFeature}' (${ref.spec}); features never import each other — compose at the app level or promote the shared piece to src/lib`,
        );
      }

      // R4: a feature never imports the app layer.
      if (importerFeature && target.startsWith("src/app/")) {
        add("R4", rel, ref.line, `feature '${importerFeature}' imports app code (${ref.spec}); the dependency runs app -> feature, never the reverse`);
      }

      // R5: shared code never imports from features, except a registered shim.
      if (importerKind === "shared" && targetFeature && !shim.shim && !shim.reason) {
        add(
          "R5",
          rel,
          ref.line,
          `shared code imports feature '${targetFeature}' (${ref.spec}); shared sits below features — move the shared piece into the feature, or register a legacy re-export shim in LEGACY_SHIMS`,
        );
      }

      // R6 graph: value imports between files inside src/features.
      if (importerFeature && targetFeature && !ref.isType) {
        if (!featureValueEdges.has(rel)) featureValueEdges.set(rel, new Set());
        featureValueEdges.get(rel).add(target);
      }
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
