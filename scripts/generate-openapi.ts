/**
 * Generate docs/openapi.json from the Zod schemas (npm run openapi:generate).
 * Deterministic: sorted keys + trailing newline, so regenerating is
 * byte-identical and CI can diff the committed file (stale spec fails).
 * Build-time only — the spec is never generated per request.
 */
import fs from "node:fs";
import path from "node:path";
import { buildDocument } from "./openapi/document";

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, sortKeys(v)]),
    );
  }
  return value;
}

const doc = buildDocument();
const out = path.join(process.cwd(), "docs", "openapi.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(sortKeys(doc), null, 2) + "\n");
const paths = Object.keys(doc.paths ?? {}).length;
console.log(`docs/openapi.json written (${paths} paths, OpenAPI ${doc.openapi})`);
