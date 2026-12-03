/**
 * Render the og preview image (Wave 3, Worker C).
 *
 * The invitation's og image used to be the monogram seal as an SVG
 * (/favicon.svg), and some chat previews — WhatsApp included — do
 * not render SVG images, so the preview showed no image at all.
 * This script renders the SAME seal to a static PNG once, with the
 * headless Chromium the verification harness already uses
 * (playwright-core, a devDependency — no new dependency, and no
 * runtime dependency at all: the PNG is committed and served as a
 * static asset).
 *
 * Output: public/og-seal.png, 1200x630 (the og image size), dark
 * ink background with the gold-ring seal centred. Re-run after any
 * change to public/favicon.svg:
 *
 *   npx tsx scripts/render-og-seal.ts
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const CHROME =
  process.env.CHROME_PATH ??
  path.join(
    process.env.HOME ?? "~",
    ".cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
  );

async function main(): Promise<void> {
  const svgPath = path.join(process.cwd(), "public", "favicon.svg");
  const outPath = path.join(process.cwd(), "public", "og-seal.png");
  const svg = fs.readFileSync(svgPath, "utf8");
  // The seal scales: the SVG has a 64x64 viewBox and no fixed size,
  // so width/height here set its rendered size on the 1200x630 canvas.
  const scaled = svg.replace("<svg ", '<svg width="360" height="360" ');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    * { margin: 0; padding: 0; }
    body { width: 1200px; height: 630px; background: #14100D;
      display: flex; align-items: center; justify-content: center; }
  </style></head><body>${scaled}</body></html>`;
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.setContent(html);
    await page.waitForTimeout(300);
    await page.screenshot({ path: outPath });
  } finally {
    await browser.close();
  }
  const stat = fs.statSync(outPath);
  // eslint-disable-next-line no-console
  console.log(`wrote ${outPath} (${stat.size} bytes)`);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
