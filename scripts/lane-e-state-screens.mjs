/** Lane E state-grammar screenshots: renders the shared CSS layers
 * (tokens+globals+identity) with state notices incl. a long
 * host-typed word, EN/AR, light/dark, 390/1280. Proof for the
 * safeguards only — not a product PASS. */
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const root = process.cwd();
const css = ["src/app/tokens.css", "src/app/globals.css", "src/app/identity.css"]
  .map((p) => readFileSync(join(root, p), "utf8")).join("\n");
const body = (ar) => `
 <main style="max-width:720px;margin:24px auto;padding:16px;display:grid;gap:16px">
  <h1>${ar ? "حالات النظام" : "System states"}</h1>
  <div class="state-notice state-notice-error" role="alert"><span class="state-notice-mark">!</span>
    <div><p><strong>${ar ? "لم يتم الحفظ" : "Not saved"}</strong></p>
    <p>${ar ? "انقطع الاتصال. كلامك محفوظ هنا — جرّب تاني." : "Connection dropped. Your words are kept here — try again."}</p>
    <p>SupercalifragilisticexpialidociousLongHostTypedWordWithoutSpaces1234567890</p></div></div>
  <div class="state-notice state-notice-success"><span class="state-notice-mark">✓</span>
    <div><p><strong>${ar ? "اتحفظ" : "Saved"}</strong></p></div></div>
  <div class="state-notice state-notice-empty"><span class="state-notice-mark">–</span>
    <div><p>${ar ? "لسه مفيش حاجة هنا" : "Nothing here yet"}</p></div></div>
  <button class="btn-secondary" type="button">${ar ? "جرّب تاني" : "Try again"}</button>
 </main>`;
const out = join(root, "docs/rebuild38-lane-e-screens");
mkdirSync(out, { recursive: true });
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1148/chrome-linux/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
for (const [name, ar, dark, width] of [
  ["en-light-390", false, false, 390], ["ar-light-390", true, false, 390],
  ["en-dark-390", false, true, 390], ["ar-dark-1280", true, true, 1280],
]) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  await page.setContent(`<!doctype html><html lang="${ar ? "ar" : "en"}" dir="${ar ? "rtl" : "ltr"}" class="${dark ? "dark" : ""}">
    <head><meta charset="utf-8"><style>${css}</style></head><body>${body(ar)}</body></html>`);
  const overflow = await page.evaluate(() =>
    Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
  await page.screenshot({ path: join(out, `${name}.png`), fullPage: true });
  console.log(name, "overflowPx", overflow);
  await page.close();
}
await browser.close();
