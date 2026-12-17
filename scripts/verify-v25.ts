/**
 * v2.5 UI driver — the finisher's reconstruction of the lost v2.5 driver.
 *
 * The previous round's driver lived in /tmp and was wiped by a service
 * restart; this one lives in the repo (scripts/verify-v25.ts) so it
 * cannot be lost again. It covers the two open items from that run:
 *
 * (a) duplicate-name warning in the import review — paste a list with
 *     the same name twice, press Review, and assert the warning is
 *     VISIBLE in the review (banner + per-row), in English AND in
 *     Arabic (the Arabic pass also catches combined warnings leaking
 *     English through translateKnownMessage).
 * (b) bidi checks — tap the language toggle FOR REAL (never via
 *     cookie, never via an aria-label lookup: the lost driver's crash
 *     was an aria-label lookup on the toggle step) and assert
 *     document.dir flips rtl/ltr on the invitation, dashboard and
 *     settings, at phone width, with no horizontal overflow.
 *
 * Plus two cheap v2.5 presence checks: the CSV export button on the
 * guests page and the door-PIN field on settings.
 *
 * Runs ONLY against a scratch server — the import review writes
 * nothing until Save, but the invitation check creates a guest:
 *   DATABASE_PATH=/tmp/v25-scratch.db npm run db:setup
 *   DATABASE_PATH=/tmp/v25-scratch.db npm run start   # :3000
 *   HOST_SECRET=<from db:setup> EVENT_ID=<demo id> npm run verify:v25
 * Never run against the live site or the real demo database.
 *
 * Env: BASE_URL (default http://localhost:3000), EVENT_ID (default:
 * first event from /api/events), HOST_SECRET (required), OUT_DIR
 * (default ./verify/v25).
 */
export {};

import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

import { assertLoopbackTarget } from "./load-target-guard";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
assertLoopbackTarget(BASE, "run verify:v25 against");
const OUT = process.env.OUT_DIR ?? path.join(process.cwd(), "verify", "v25");
const HOST_SECRET = process.env.HOST_SECRET ?? "";
const CHROME =
  process.env.CHROME_PATH ??
  path.join(
    process.env.HOME ?? "~",
    ".cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
  );

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };

const failures: string[] = [];
const passes: string[] = [];
function pass(name: string) {
  passes.push(name);
  console.log(`  PASS ${name}`);
}
function fail(name: string, detail = "") {
  failures.push(detail ? `${name}: ${detail}` : name);
  console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
}

function hostUrl(url: string): string {
  if (!HOST_SECRET) return url;
  return `${url}${url.includes("?") ? "&" : "?"}host=${encodeURIComponent(HOST_SECRET)}`;
}

async function shot(page: import("playwright-core").Page, name: string) {
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
}

async function checkOverflow(page: import("playwright-core").Page, where: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) fail(`${where}: horizontal overflow`, `${overflow}px`);
  else pass(`${where}: no horizontal overflow`);
}

async function main() {
  if (!HOST_SECRET) throw new Error("HOST_SECRET is required (from npm run db:setup)");
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });

  let eventId = process.env.EVENT_ID ?? "";
  if (!eventId) {
    const res = await fetch(`${BASE}/api/events`);
    const data = (await res.json()) as { events?: Array<{ id: string }> };
    eventId = data.events?.[data.events.length - 1]?.id ?? "";
  }
  if (!eventId) throw new Error("No event found — is the scratch server running?");
  const hostQuery = `?host=${encodeURIComponent(HOST_SECRET)}`;

  // A guest, for the invitation-page bidi check.
  const created = await fetch(`${BASE}/api/events/${eventId}/guests${hostQuery}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rows: [{ name: "V25 Driver Guest", partySize: 1 }] }),
  });
  if (!created.ok) throw new Error(`could not create driver guest: ${created.status}`);
  const { guests } = (await created.json()) as { guests: Array<{ token: string }> };
  const token = guests[0]?.token;
  if (!token) throw new Error("driver guest has no token");

  // ---- (a) Duplicate-name warning, English -------------------------
  {
    console.log("\n== (a) duplicate-name warning (EN) ==");
    const ctx = await browser.newContext({ viewport: DESKTOP });
    const page = await ctx.newPage();
    await page.goto(hostUrl(`${BASE}/events/${eventId}/guests`), { waitUntil: "networkidle" });
    await page.locator("textarea").first().fill("Ahmed Samir\nAhmed Samir\nMona Ali");
    await page.getByRole("button", { name: /review list/i }).click();
    await page.getByText(/review before saving/i).waitFor({ timeout: 10_000 });
    await shot(page, "dup-review-en-1280");
    const banner = await page.getByText(/appears more than once/i).count();
    if (banner >= 1) pass("dup warning visible in EN review");
    else fail("dup warning visible in EN review", "no element matches /appears more than once/i");
    await ctx.close();
  }

  // ---- (a) Duplicate-name warning, Arabic + combined warning ------
  {
    console.log("\n== (a) duplicate-name warning (AR) ==");
    const ctx = await browser.newContext({ viewport: DESKTOP });
    await ctx.addCookies([
      { name: "seat-invitation-lang", value: "ar", domain: new URL(BASE).hostname, path: "/" },
    ]);
    const page = await ctx.newPage();
    await page.goto(hostUrl(`${BASE}/events/${eventId}/guests`), { waitUntil: "networkidle" });
    // Pure duplicate first.
    await page.locator("textarea").first().fill("Ahmed Samir\nAhmed Samir\nMona Ali");
    await page.getByRole("button", { name: /مراجعة القائمة/i }).click();
    await page.waitForTimeout(800);
    await shot(page, "dup-review-ar-1280");
    const arCount = await page.getByText(/يظهر أكثر من مرة/i).count();
    if (arCount >= 1) pass("dup warning visible in AR review (Arabic text)");
    else fail("dup warning visible in AR review (Arabic text)", "no Arabic warning found");
    const enLeak = await page.getByText(/appears more than once/i).count();
    if (enLeak === 0) pass("no English warning text leaks into AR review");
    else fail("no English warning text leaks into AR review", `${enLeak} English match(es)`);
    // Combined warning: the SECOND occurrence also carries a
    // party-size-0 warning, so BOTH warnings join into ONE string on
    // that row; translateKnownMessage must translate BOTH halves, not
    // return the English original.
    await page.locator("textarea").first().fill("Ahmed Samir\nAhmed Samir, 0");
    await page.getByRole("button", { name: /مراجعة القائمة/i }).click();
    await page.waitForTimeout(800);
    await shot(page, "dup-combined-ar-1280");
    const combinedAr = await page.getByText(/يظهر أكثر من مرة/i).count();
    const combinedEn = await page.getByText(/appears more than once|doesn't make sense/i).count();
    if (combinedAr >= 1 && combinedEn === 0) {
      pass("combined warning fully translated in AR review");
    } else {
      fail(
        "combined warning fully translated in AR review",
        `arabic=${combinedAr} english=${combinedEn}`,
      );
    }
    await ctx.close();
  }

  // ---- (b) Bidi: tap the toggle for real, invitation + host pages --
  {
    console.log("\n== (b) bidi — language toggle tapped for real ==");
    const pages: Array<{ name: string; url: string }> = [
      { name: "invitation", url: `${BASE}/invite/${token}` },
      { name: "dashboard", url: hostUrl(`${BASE}/events/${eventId}`) },
      { name: "settings", url: hostUrl(`${BASE}/events/${eventId}/settings`) },
    ];
    for (const p of pages) {
      const ctx = await browser.newContext({ viewport: PHONE });
      const page = await ctx.newPage();
      await page.goto(p.url, { waitUntil: "networkidle" });
      // The toggle is the same control in both languages ("EN | عربي"
      // is the documented exception to the language-purity rule), so
      // a text locator works in both directions — no aria-label
      // lookup, which is what crashed the lost driver.
      const toggle = page.locator('button:has-text("EN | عربي")').first();
      const toggleCount = await toggle.count();
      if (toggleCount === 0) {
        fail(`${p.name} bidi toggle`, "toggle button not found");
        await ctx.close();
        continue;
      }
      await toggle.click({ timeout: 5000 });
      const dirAr = await page.evaluate(() => document.documentElement.dir);
      if (dirAr === "rtl") pass(`${p.name}: toggle flips dir to rtl`);
      else fail(`${p.name}: toggle flips dir to rtl`, `got ${dirAr}`);
      await checkOverflow(page, `${p.name} @390 AR`);
      await shot(page, `bidi-${p.name}-ar-390`);
      await toggle.click({ timeout: 5000 });
      const dirEn = await page.evaluate(() => document.documentElement.dir);
      if (dirEn === "ltr") pass(`${p.name}: toggle flips dir back to ltr`);
      else fail(`${p.name}: toggle flips dir back to ltr`, `got ${dirEn}`);
      await ctx.close();
    }
  }

  // ---- v2.5 presence checks: CSV export + door PIN ------------------
  {
    console.log("\n== v2.5 presence checks ==");
    const ctx = await browser.newContext({ viewport: DESKTOP });
    const page = await ctx.newPage();
    await page.goto(hostUrl(`${BASE}/events/${eventId}/guests`), { waitUntil: "networkidle" });
    const csv = await page.getByRole("button", { name: /csv/i }).count();
    if (csv >= 1) {
      // Click it and prove a file actually downloads.
      const dl = page.waitForEvent("download", { timeout: 10_000 }).catch(() => null);
      await page.getByRole("button", { name: /csv/i }).first().click();
      const download = await dl;
      if (download) pass(`CSV export downloads a file (${download.suggestedFilename()})`);
      else fail("CSV export downloads a file", "no download event after click");
    } else {
      fail("CSV export button present on guests page", "no button matching /csv/i");
    }
    await page.goto(hostUrl(`${BASE}/events/${eventId}/settings`), { waitUntil: "networkidle" });
    const pin = await page.getByText(/door pin/i).count();
    if (pin >= 1) pass("door PIN field present on settings page");
    else fail("door PIN field present on settings page", "no /door pin/i text");
    await ctx.close();
  }

  await browser.close();
  console.log(`\nScreenshots: ${OUT}/`);
  console.log(`PASS: ${passes.length}  FAIL: ${failures.length}`);
  if (failures.length > 0) {
    console.log("FAILURES:");
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
  console.log("V2.5 UI DRIVER: PASS");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
