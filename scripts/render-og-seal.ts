/**
 * Render the og preview images (Wave 3, Worker C; Design44 lane B).
 *
 * The invitation's og image used to be the monogram seal as an SVG
 * (/favicon.svg), and some chat previews — WhatsApp included — do
 * not render SVG images, so the preview showed no image at all.
 * This script renders static PNGs once, with the headless Chromium
 * the verification harness already uses (playwright-core, a
 * devDependency — no new dependency, no runtime dependency, and no
 * image generation: the artwork is the SVG builder in
 * src/lib/shared/og-card.ts, the same source the tests pin).
 *
 * Output: public/og-seal.png (brand seal from /favicon.svg) plus
 * public/og-{wedding,engagement,birthday,graduation}.png — each
 * occasion's own world (gold arch/seal, plum ribbon, teal candles,
 * navy folio), 1200x630, no text and no names in the artwork.
 * Re-run after any change to public/favicon.svg or og-card.ts,
 * then re-encode the PNGs into src/lib/og-seal-b64.ts /
 * src/lib/og-occasion-b64.ts (snapshot-push carries text only):
 *
 *   npx tsx scripts/render-og-seal.ts
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { ogCardSvg, type OgOccasion } from "../src/lib/shared/og-card";

function chromePath(): string {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = path.join(process.env.HOME ?? "~", ".cache/ms-playwright");
  // Any installed chromium build serves; newest directory first.
  const builds = fs.existsSync(cache)
    ? fs.readdirSync(cache).filter((d) => d.startsWith("chromium-")).sort().reverse()
    : [];
  for (const build of builds) {
    for (const rel of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
      const candidate = path.join(cache, build, rel);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return path.join(cache, "chromium-1255/chrome-linux64/chrome");
}

const pageHtml = (body: string, background: string) =>
  `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    * { margin: 0; padding: 0; }
    body { width: 1200px; height: 630px; background: ${background};
      display: flex; align-items: center; justify-content: center; }
  </style></head><body>${body}</body></html>`;

async function main(): Promise<void> {
  const publicDir = path.join(process.cwd(), "public");
  const svg = fs.readFileSync(path.join(publicDir, "favicon.svg"), "utf8");
  // The seal scales: the SVG has a 64x64 viewBox and no fixed size,
  // so width/height here set its rendered size on the 1200x630 canvas.
  const scaled = svg.replace("<svg ", '<svg width="360" height="360" ');
  const jobs: { out: string; html: string }[] = [
    { out: "og-seal.png", html: pageHtml(scaled, "#14100D") },
    ...(["wedding", "engagement", "birthday", "graduation"] as OgOccasion[]).map(
      (occasion) => ({
        out: `og-${occasion}.png`,
        html: pageHtml(ogCardSvg(occasion), "#FFFFFF"),
      }),
    ),
  ];
  const browser = await chromium.launch({
    executablePath: chromePath(),
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    for (const job of jobs) {
      const outPath = path.join(publicDir, job.out);
      await page.setContent(job.html);
      await page.waitForTimeout(300);
      await page.screenshot({ path: outPath });
      // eslint-disable-next-line no-console
      console.log(`wrote ${outPath} (${fs.statSync(outPath).size} bytes)`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
