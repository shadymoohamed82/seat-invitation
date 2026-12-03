/**
 * Floating-promise guard — `npm run check:floating-promises`.
 *
 * The async data layer returns promises from every statement call
 * (`Statement.run/get/all`, `DbAdapter.exec`) and every service
 * function. A call left un-awaited inside a transaction fires its
 * query on the transaction's single pg client CONCURRENTLY with the
 * next query (pg deprecates this, pg 9 will throw), swallows its own
 * error (a failed write inside a "transaction" would not roll back),
 * and lets the transaction commit race it. On SQLite the same code
 * looks correct — statements execute synchronously — so the suite
 * cannot catch it; only this AST scan (or real Postgres) can.
 *
 * Found in the Phase 2 rewrite (2026-12-03): 21 floating `.run()`
 * calls in createEvent / changeEventVenue / deleteEvent /
 * confirmBooking / changeSeatAndMeal / swapSeats / saveGuests.
 * This script exists so the class never comes back.
 *
 * Usage: npx tsx scripts/check-floating-promises.ts (exit 1 on any hit).
 * It scans src/ + scripts/ only — tests have their own await discipline
 * (tsc + the suite) and legitimate fire-and-forget patterns.
 */
import ts from "typescript";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const ROOTS = ["src/lib", "src/app", "scripts"];
// Async statement methods (Statement.run/get/all, DbAdapter.exec).
// Sync lookalikes (DatabaseSync.exec) are excluded by only flagging
// calls on objects typed as Statement/DbAdapter — approximated here by
// requiring the call to be a `.run/.get/.all/.exec` on ANY receiver
// except the known-sync `DatabaseSync` receivers (`this.conn`,
// `instance`, `conn`).
const ASYNC_METHODS = new Set(["run", "get", "all", "exec"]);
const SYNC_RECEIVERS = new Set(["this.conn", "instance", "conn"]);

// Async service functions: every exported async function in src/lib,
// plus withTransaction.
const serviceNames = new Set<string>(["withTransaction"]);
for (const file of fs.readdirSync(path.join(ROOT, "src/lib"))) {
  if (!file.endsWith(".ts")) continue;
  const text = fs.readFileSync(path.join(ROOT, "src/lib", file), "utf8");
  for (const m of text.matchAll(/export async function ([A-Za-z_][A-Za-z0-9_]*)/g)) {
    serviceNames.add(m[1]);
  }
}

function* walk(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (/\.(ts|tsx)$/.test(e.name)) yield p;
  }
}

const hits: string[] = [];
for (const root of ROOTS) {
  for (const file of walk(path.join(ROOT, root))) {
    const src = fs.readFileSync(file, "utf8");
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
        const callee = node.expression.expression;
        const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
        const snippet = src.slice(node.getStart(), node.getEnd()).split("\n")[0].slice(0, 100);
        if (ts.isPropertyAccessExpression(callee)) {
          const name = callee.name.text;
          const receiver = callee.expression.getText(sf);
          if (ASYNC_METHODS.has(name) && !SYNC_RECEIVERS.has(receiver)) {
            hits.push(`${path.relative(ROOT, file)}:${line + 1}: floating .${name}(...) -> ${snippet}`);
          }
        } else if (ts.isIdentifier(callee) && serviceNames.has(callee.text)) {
          hits.push(`${path.relative(ROOT, file)}:${line + 1}: floating ${callee.text}(...) -> ${snippet}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
}

if (hits.length > 0) {
  console.error(`Floating promises: ${hits.length} un-awaited async call(s) — every one is a bug on the pg path:\n${hits.join("\n")}`);
  process.exit(1);
}
console.log("No floating promises in src/ + scripts/.");
