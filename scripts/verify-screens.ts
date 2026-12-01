/**
 * Visual verification harness: `npm run verify:screens`.
 *
 * Screenshots every main screen at desktop (1280px) and phone (390px)
 * widths, measures real first-load performance, and — the part that
 * matters most — checks the hall map IN THE BROWSER: it reads every
 * table's bounding rectangle on the dashboard and on the guest seat map
 * and fails if any two tables overlap or a table hangs off the map.
 * (v1 passed 64/64 click checks while the map was visibly broken; clicks
 * cannot see layout. This harness exists so that never happens again.)
 *
 * Usage:
 *   npm run build && npm run start            # production server on :3000
 *   npm run verify:screens                    # host screens only, no writes
 *   npm run verify:screens -- --guest         # also walk the guest flow
 *
 * Env: BASE_URL (default http://localhost:3000), EVENT_ID (default: the
 * first event from /api/events), OUT_DIR (default ./verify), CHROME_PATH
 * (default: the Playwright Chromium cache).
 *
 * WARNING — the --guest walk registers a test guest, holds a seat and
 * confirms a booking. Run it ONLY against a scratch server, e.g.:
 *   DATABASE_PATH=/tmp/scratch.db npm run start   # in one terminal
 *   BASE_URL=http://localhost:3000 npm run verify:screens -- --guest
 * Never run --guest against the demo database.
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT_DIR ?? path.join(process.cwd(), "verify");
const CHROME =
  process.env.CHROME_PATH ??
  path.join(
    process.env.HOME ?? "~",
    ".cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
  );
const WITH_GUEST = process.argv.includes("--guest");

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

type PerfRow = {
  page: string;
  width: number;
  dclMs: number;
  loadMs: number;
  totalKb: number;
};

const perf: PerfRow[] = [];
const failures: string[] = [];

async function measure(page: import("playwright-core").Page, url: string, name: string) {
  await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const total = resources.reduce((n, r) => n + (r.transferSize || 0), 0) + (nav.transferSize || 0);
    return {
      dclMs: Math.round(nav.domContentLoadedEventEnd),
      loadMs: Math.round(nav.loadEventEnd),
      totalKb: Math.round(total / 1024),
    };
  });
  perf.push({ page: name, width: page.viewportSize()!.width, ...m });
}

async function shot(page: import("playwright-core").Page, name: string) {
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
}

/** Fail if any two table boxes overlap or a table hangs off the map. */
async function checkMapGeometry(page: import("playwright-core").Page, where: string) {
  const problems = await page.evaluate(() => {
    const map = document.querySelector("[data-table]")?.closest("div[class*='relative']");
    const boxes = [...document.querySelectorAll("[data-table]")].map((el) => {
      const r = el.getBoundingClientRect();
      return { label: el.getAttribute("data-table")!, x0: r.left, x1: r.right, y0: r.top, y1: r.bottom };
    });
    const out: string[] = [];
    if (!map) return ["no map container found"];
    const mr = map.getBoundingClientRect();
    for (const b of boxes) {
      if (b.x0 < mr.left - 1 || b.x1 > mr.right + 1 || b.y0 < mr.top - 1 || b.y1 > mr.bottom + 1) {
        out.push(`${b.label} hangs off the map`);
      }
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
        const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
        if (ox > 1 && oy > 1) out.push(`${a.label} overlaps ${b.label} by ${Math.round(ox)}×${Math.round(oy)}px`);
      }
    }
    return out;
  });
  for (const p of problems) failures.push(`${where}: ${p}`);
  return problems.length === 0;
}

async function checkNoHorizontalOverflow(page: import("playwright-core").Page, where: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) failures.push(`${where}: horizontal overflow of ${overflow}px`);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });

  // The demo event (or EVENT_ID).
  let eventId = process.env.EVENT_ID ?? "";
  if (!eventId) {
    const res = await fetch(`${BASE}/api/events`);
    const data = (await res.json()) as { events?: Array<{ id: string }> };
    eventId = data.events?.[0]?.id ?? "";
  }
  if (!eventId) throw new Error("No event found — is the server running with a seeded database?");

  const pages: Array<{ name: string; url: string }> = [
    { name: "home", url: `${BASE}/` },
    { name: "new-event", url: `${BASE}/events/new` },
    { name: "dashboard", url: `${BASE}/events/${eventId}` },
    { name: "guests", url: `${BASE}/events/${eventId}/guests` },
    { name: "checkin", url: `${BASE}/checkin` },
    // The general-link page on a private-mode event shows the closed-link
    // message (correct behaviour) — screenshot it as proof.
    { name: "general-link", url: `${BASE}/invite/general/${eventId}` },
  ];

  for (const viewport of [DESKTOP, PHONE]) {
    const tag = viewport.width === 390 ? "390" : "1280";
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    for (const p of pages) {
      await measure(page, p.url, p.name);
      await shot(page, `${p.name}-${tag}`);
      await checkNoHorizontalOverflow(page, `${p.name} @${tag}`);
      if (errors.length > 0) {
        failures.push(`${p.name} @${tag}: console/page errors: ${errors.join(" | ")}`);
        errors.length = 0;
      }
    }
    // The map geometry, in the real browser, at both widths.
    await page.goto(`${BASE}/events/${eventId}`, { waitUntil: "networkidle" });
    await checkMapGeometry(page, `dashboard @${tag}`);
    await ctx.close();
  }

  if (WITH_GUEST) {
    console.log("Guest walk: registers a test guest and books a seat — scratch DB only.");
    // The demo event is in private-link mode, so the walk uses a private
    // link: create a test guest through the API, then open their invitation.
    const created = await fetch(`${BASE}/api/events/${eventId}/guests`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows: [{ name: "Screenshot Test", partySize: 1 }] }),
    });
    if (!created.ok) throw new Error(`could not create test guest: ${created.status}`);
    const { guests } = (await created.json()) as {
      guests: Array<{ token: string }>;
    };
    const token = guests[0]?.token;
    if (!token) throw new Error("test guest has no token");
    const ctx = await browser.newContext({ viewport: PHONE });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/invite/${token}`, { waitUntil: "networkidle" });
    await shot(page, "guest-invitation-390");
    await page.getByRole("button", { name: /choose your seat/i }).click();
    await page.waitForTimeout(800);
    await shot(page, "guest-map-390");
    await checkMapGeometry(page, "guest map @390");
    // Hold the first free seat — the confirm screen appears directly.
    const free = page.locator("[data-table] button").first();
    await free.click();
    await page.waitForTimeout(500);
    await shot(page, "guest-held-390");
    // Pick a meal (required), then confirm the booking.
    await page.getByRole("button", { name: /^meat$/i }).click();
    await page.getByRole("button", { name: /confirm booking/i }).click();
    await page.waitForTimeout(800);
    await shot(page, "guest-entry-card-390");
    await ctx.close();
  }

  await browser.close();

  console.log("\n== Performance (production, fresh browser) ==");
  for (const r of perf) {
    console.log(
      `${r.page.padEnd(12)} @${r.width}  DCL ${String(r.dclMs).padStart(5)}ms  load ${String(r.loadMs).padStart(5)}ms  total ${r.totalKb}KB`,
    );
  }
  console.log(`\nScreenshots: ${OUT}/`);
  if (failures.length === 0) {
    console.log("MAP + LAYOUT CHECKS: PASS — no overlapping tables, no overflow, no console errors.");
  } else {
    console.log(`CHECKS FAILED (${failures.length}):`);
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
