// write-og-seal.ts — decode the checked-in base64 OG images into public/.
//
// Why: the PNGs are binary and cannot travel through the snapshot-push
// route (UTF-8 text only). The bytes live as text in
// src/lib/og-seal-b64.ts (brand seal) and src/lib/og-occasion-b64.ts
// (wedding/engagement/birthday/graduation, Design44 lane B); this
// script materialises them. It runs automatically via `prebuild` /
// `predev` in package.json, so both `npm run build` (incl. Vercel)
// and `npm run dev` serve every /og-*.png. Idempotent: a file that
// already exists with the same bytes is left untouched. Safe to run
// anywhere; writes only public/og-*.png.
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { OG_SEAL_PNG_BASE64 } from "../src/lib/og-seal-b64";
import { OG_OCCASION_PNG_BASE64 } from "../src/lib/og-occasion-b64";

const images: Record<string, string> = {
  "og-seal.png": OG_SEAL_PNG_BASE64,
  ...OG_OCCASION_PNG_BASE64,
};
for (const [name, base64] of Object.entries(images)) {
  const out = join(process.cwd(), "public", name);
  const bytes = Buffer.from(base64, "base64");
  if (existsSync(out) && readFileSync(out).equals(bytes)) {
    console.log(`${name} already up to date, skipping.`);
  } else {
    writeFileSync(out, bytes);
    console.log(`Wrote public/${name} (${bytes.length} bytes).`);
  }
}
