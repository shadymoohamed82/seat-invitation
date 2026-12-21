/**
 * Transform6 spike: print the inline-script hash manifest for
 * prerendered HTML under .next/server/app. Read-only; the live
 * CSP stays nonce-based until the spike verdict is taken with
 * an independent security review (docs/adr-public-pages-static-csp.md).
 *
 *   npm run build && npx tsx scripts/csp-hash-manifest.ts
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { hashManifestForHtml } from "../src/lib/shared/csp-hash";

const root = join(process.cwd(), ".next/server/app");
const pages: Record<string, string> = {};

function walk(dir: string): void {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full);
    else if (entry.endsWith(".html")) {
      pages[`/${relative(root, full).replace(/\.html$/, "")}`] =
        readFileSync(full, "utf8");
    }
  }
}

walk(root);
console.log(JSON.stringify(hashManifestForHtml(pages), null, 2));
