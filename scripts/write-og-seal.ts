// write-og-seal.ts — decode the checked-in base64 seal into public/og-seal.png.
//
// Why: the PNG is binary and cannot travel through the snapshot-push
// route (UTF-8 text only). The bytes live as text in
// src/lib/og-seal-b64.ts; this script materialises them. It runs
// automatically via `prebuild` / `predev` in package.json, so both
// `npm run build` (incl. Vercel) and `npm run dev` serve /og-seal.png.
// Idempotent: if the file already exists with the same bytes, it is
// left untouched. Safe to run anywhere; writes only public/og-seal.png.
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { OG_SEAL_PNG_BASE64 } from "../src/lib/og-seal-b64";

const out = join(process.cwd(), "public", "og-seal.png");
const bytes = Buffer.from(OG_SEAL_PNG_BASE64, "base64");
if (existsSync(out) && readFileSync(out).equals(bytes)) {
  console.log("og-seal.png already up to date, skipping.");
} else {
  writeFileSync(out, bytes);
  console.log(`Wrote public/og-seal.png (${bytes.length} bytes).`);
}
