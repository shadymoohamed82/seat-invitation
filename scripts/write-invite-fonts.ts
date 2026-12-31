// write-invite-fonts.ts — decode the checked-in base64 Invite35
// invitation fonts into public/fonts/.
//
// Why: the WOFF2 files are binary and cannot travel through the
// snapshot-push route (UTF-8 text only). The bytes live as text
// in src/lib/fonts/*-b64.ts (one module per font, indexed by
// src/lib/fonts/index.ts); this script materialises them — the
// OG-image precedent (scripts/write-og-seal.ts). It runs
// automatically via `prebuild` / `predev` / `pretest` in
// package.json, so `npm run build` (incl. Vercel), `npm run dev`
// and the test suite all serve / see every /fonts/*.woff2.
// Idempotent: a file that already exists with the same bytes is
// left untouched. Safe to run anywhere; writes only
// public/fonts/*.woff2 (gitignored, generated). Licences:
// public/fonts/LICENSES.md + public/fonts/OFL.txt (OFL-1.1).
import { writeFileSync, existsSync, readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { INVITE_FONT_BASE64 } from "../src/lib/fonts";

const dir = join(process.cwd(), "public", "fonts");
mkdirSync(dir, { recursive: true });
for (const [name, base64] of Object.entries(INVITE_FONT_BASE64)) {
  const out = join(dir, name);
  const bytes = Buffer.from(base64, "base64");
  if (existsSync(out) && readFileSync(out).equals(bytes)) {
    console.log(`${name} already up to date, skipping.`);
  } else {
    writeFileSync(out, bytes);
    console.log(`Wrote public/fonts/${name} (${bytes.length} bytes).`);
  }
}
