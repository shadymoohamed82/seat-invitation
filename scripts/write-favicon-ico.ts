// write-favicon-ico.ts — decode the checked-in base64 ICO into public/favicon.ico.
//
// Why: the ICO is binary and cannot travel through the snapshot-push
// route (UTF-8 text only). The bytes live as text in
// src/lib/favicon-ico-b64.ts; this script materialises them. It runs
// automatically via `prebuild` / `predev` / `pretest` in package.json,
// so `npm run build` (incl. Vercel), `npm run dev`, and `npm test`
// all serve /favicon.ico. Idempotent: if the file already exists
// with the same bytes, it is left untouched. Safe to run anywhere;
// writes only public/favicon.ico.
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FAVICON_ICO_BASE64 } from "../src/lib/favicon-ico-b64";

const out = join(process.cwd(), "public", "favicon.ico");
const bytes = Buffer.from(FAVICON_ICO_BASE64, "base64");
if (existsSync(out) && readFileSync(out).equals(bytes)) {
  console.log("favicon.ico already up to date, skipping.");
} else {
  writeFileSync(out, bytes);
  console.log(`Wrote public/favicon.ico (${bytes.length} bytes).`);
}
