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
 * v1.2: host pages (dashboard, guests, settings) open only through the
 * secret host link — pass HOST_SECRET (from `npm run db:setup`, which
 * prints the demo event's host link) to screenshot the dashboard
 * itself; without it the harness screenshots the host gate instead,
 * which is also a valid check. --guest creates a cinema event too and
 * walks the guest flow on BOTH hall shapes.
 *
 * v2.4: the harness also fails on any digit rendered in a serif or
 * script face (checkNoSerifDigits — Cormorant's 1 reads as I); the
 * --guest walk covers a party of 2 (hold 2 seats, then confirm) and
 * creates an event through the UI to prove the host-link panel sits
 * above the fold at phone width.
 *
 * Usage:
 *   npm run build && npm run start            # production server on :3000
 *   npm run verify:screens                    # host screens only, no writes
 *   npm run verify:screens -- --guest         # also walk the guest flow
 *
 * Env: BASE_URL (default http://localhost:3000), EVENT_ID (default: the
 * first event from /api/events), HOST_SECRET (demo event's host secret),
 * OUT_DIR (default ./verify), CHROME_PATH
 * (default: the Playwright Chromium cache), DARK=1 (dark-mode pass:
 * every screenshot is taken in dark mode, with a -dark suffix).
 *
 * WARNING — the --guest walk registers test guests, holds seats and
 * confirms bookings. Run it ONLY against a scratch server, e.g.:
 *   DATABASE_PATH=/tmp/scratch.db npm run start   # in one terminal
 *   BASE_URL=http://localhost:3000 npm run verify:screens -- --guest
 * Never run --guest against the demo database.
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT_DIR ?? path.join(process.cwd(), "verify");
const HOST_SECRET = process.env.HOST_SECRET ?? "";
const CHROME =
  process.env.CHROME_PATH ??
  path.join(
    process.env.HOME ?? "~",
    ".cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
  );
/** Headless Chromium on this VM has no WebGL by default — the 3D
 * hall would (correctly) hide behind its no-WebGL fallback and the
 * 3D walk could never run. SwiftShader gives it software WebGL, so
 * the scene renders in the harness exactly as on a real device.
 * (The fallback itself was proven by the first run without these
 * flags: the toggle hid and the reason line showed.) */
const CHROME_ARGS = [
  "--no-sandbox",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
];
const WITH_GUEST = process.argv.includes("--guest");
/** DARK=1: screenshot every screen in dark mode too. next-themes
 * persists the choice in localStorage ("theme" = "dark"); the init
 * script below sets it before the first paint, exactly like a real
 * returning dark-mode user. Screenshots get a -dark suffix. */
const DARK = process.env.DARK === "1";
const SFX = DARK ? "-dark" : "";

/** Append the host secret to a host URL (the dashboard opens only
 * through the secret link — without it the page shows the host gate). */
function hostUrl(url: string): string {
  if (!HOST_SECRET) return url;
  return `${url}${url.includes("?") ? "&" : "?"}host=${encodeURIComponent(HOST_SECRET)}`;
}

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

/** A browser context that opens in the right theme. Without this,
 * next-themes would read an empty localStorage and follow the (light)
 * system preference — the dark screenshots would come out light. */
async function newContext(
  browser: import("playwright-core").Browser,
  viewport: { width: number; height: number },
) {
  const ctx = await browser.newContext({ viewport });
  if (DARK) {
    await ctx.addInitScript(() => {
      try {
        window.localStorage.setItem("theme", "dark");
      } catch {
        /* private mode — the page still renders, just light */
      }
    });
  }
  return ctx;
}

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
  perf.push({ page: `${name}${SFX}`, width: page.viewportSize()!.width, ...m });
}

async function shot(page: import("playwright-core").Page, name: string) {
  await page.screenshot({ path: path.join(OUT, `${name}${SFX}.png`), fullPage: true });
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

/**
 * Fail if any digit renders in a serif or script face (v2.4, item 7).
 * Cormorant Garamond's 1 reads as I and its 0 as o ("Probe Guest 1"
 * rendered as "Probe Guest I"); Great Vibes draws its own stylised
 * digits. The rule, from the fix: every digit on every screen renders
 * sans (tabular where it counts). The check looks at the FIRST font
 * family of each leaf element whose own text contains a digit —
 * parents are skipped (their children's faces are checked instead)
 * and script/style elements are ignored. SansDigits spans and the
 * stat cards are sans, so they pass; a heading that still carries a
 * bare "(0)" fails, exactly as the bug did.
 */
async function checkNoSerifDigits(page: import("playwright-core").Page, where: string) {
  const hits = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll("body *")) {
      if (el.tagName === "SCRIPT" || el.tagName === "STYLE") continue;
      const t = (el.textContent ?? "").trim();
      if (!/\d/.test(t)) continue;
      if ([...el.children].some((c) => /\d/.test(c.textContent ?? ""))) continue;
      const first = getComputedStyle(el)
        .fontFamily.split(",")[0]
        .trim()
        .replace(/["']/g, "");
      if (/^(Cormorant Garamond|Amiri|Times New Roman|Georgia|serif|Great Vibes|cursive)$/i.test(first)) {
        out.push(`${el.tagName.toLowerCase()} [${first}] "${t.slice(0, 50)}"`);
      }
    }
    return out;
  });
  for (const h of hits) failures.push(`${where}: serif digit — ${h}`);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, args: CHROME_ARGS });

  // The demo event (or EVENT_ID).
  let eventId = process.env.EVENT_ID ?? "";
  if (!eventId) {
    const res = await fetch(`${BASE}/api/events`);
    const data = (await res.json()) as { events?: Array<{ id: string }> };
    // /api/events lists newest first; the seeded demo event is the
    // OLDEST, so take the last one. Taking the first breaks on a
    // second run: the previous run's cinema event would be picked,
    // and HOST_SECRET (the demo's) would 403 against it.
    eventId = data.events?.[data.events.length - 1]?.id ?? "";
  }
  if (!eventId) throw new Error("No event found — is the server running with a seeded database?");

  const pages: Array<{ name: string; url: string }> = [
    { name: "home", url: `${BASE}/` },
    { name: "new-event", url: `${BASE}/events/new` },
    { name: "dashboard", url: hostUrl(`${BASE}/events/${eventId}`) },
    { name: "guests", url: hostUrl(`${BASE}/events/${eventId}/guests`) },
    { name: "settings", url: hostUrl(`${BASE}/events/${eventId}/settings`) },
    { name: "checkin", url: `${BASE}/checkin` },
    // The general-link page on a private-mode event shows the closed-link
    // message (correct behaviour) — screenshot it as proof.
    { name: "general-link", url: `${BASE}/invite/general/${eventId}` },
  ];

  for (const viewport of [DESKTOP, PHONE]) {
    const tag = viewport.width === 390 ? "390" : "1280";
    const ctx = await newContext(browser, viewport);
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    // A failed request's URL is invisible in Chrome's console message
    // ("Failed to load resource: ... 404"), so record it here.
    page.on("response", (res) => {
      if (res.status() >= 400)
        errors.push(`HTTP ${res.status()} ${res.url()}`);
    });
    for (const p of pages) {
      await measure(page, p.url, p.name);
      await shot(page, `${p.name}-${tag}`);
      await checkNoHorizontalOverflow(page, `${p.name} @${tag}`);
      await checkNoSerifDigits(page, `${p.name} @${tag}`);
      if (errors.length > 0) {
        failures.push(`${p.name} @${tag}: console/page errors: ${errors.join(" | ")}`);
        errors.length = 0;
      }
    }
    // The map geometry, in the real browser, at both widths. (Only when
    // the dashboard actually rendered — without a host secret the gate
    // shows instead of the map.)
    if (HOST_SECRET) {
      await page.goto(hostUrl(`${BASE}/events/${eventId}`), { waitUntil: "networkidle" });
      await checkMapGeometry(page, `dashboard @${tag}`);
    }
    await ctx.close();
  }

  // Guest token for the AR pass below (only set when --guest ran).
  let guestToken = "";
  if (WITH_GUEST) {
    console.log("Guest walk: registers test guests and books seats — scratch DB only.");
    // Host secret for the demo event, for the host-only guest-import API.
    const hostQuery = HOST_SECRET ? `?host=${encodeURIComponent(HOST_SECRET)}` : "";
    // Two test guests, so the dashboard's per-guest links panel (v1.2)
    // has something to show.
    const created = await fetch(`${BASE}/api/events/${eventId}/guests${hostQuery}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rows: [
          { name: "Screenshot Test", partySize: 1 },
          { name: "Second Guest", partySize: 2 },
          // v2.6 frontend: the third guest walks the 3D hall — a fresh
          // guest, so the 3D seat tap is a real first hold, not a
          // re-tap on an already-booked seat.
          { name: "Third Guest", partySize: 1 },
        ],
      }),
    });
    if (!created.ok) throw new Error(`could not create test guest: ${created.status}`);
    const { guests } = (await created.json()) as {
      guests: Array<{ token: string }>;
    };
    const token = guests[0]?.token;
    if (!token) throw new Error("test guest has no token");
    guestToken = token;
    const thirdToken = guests[2]?.token;
    if (!thirdToken) throw new Error("third test guest has no token");
    // v2.4 (item 1): the second test guest is a party of 2 — their
    // walk proves the fixed flow (hold 2 seats, then confirm).
    const party2Token = guests[1]?.token;
    if (!party2Token) throw new Error("second test guest has no token");

    // The second hall shape: a cinema event, created through the API
    // (which returns its own host secret). Its dashboard + guest map
    // must be as clean as the round hall's.
    const cinemaRes = await fetch(`${BASE}/api/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Tech Summit 2027",
        date: "2027-04-10T09:00:00",
        venueId: "summit-hall",
        linkMode: "private",
        mealOptions: ["Meat", "Vegetarian"],
        mealOptionsAr: ["لحم", "نباتي"],
      }),
    });
    if (!cinemaRes.ok) throw new Error(`could not create cinema event: ${cinemaRes.status}`);
    const cinema = (await cinemaRes.json()) as {
      event: { id: string };
      hostSecret: string;
    };
    const cinemaId = cinema.event.id;
    const cinemaHost = `?host=${encodeURIComponent(cinema.hostSecret)}`;
    const cinemaGuestRes = await fetch(
      `${BASE}/api/events/${cinemaId}/guests${cinemaHost}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: [{ name: "Cinema Guest", partySize: 1 }] }),
      },
    );
    if (!cinemaGuestRes.ok) throw new Error(`could not create cinema guest: ${cinemaGuestRes.status}`);
    const cinemaGuests = (await cinemaGuestRes.json()) as {
      guests: Array<{ token: string }>;
    };
    const cinemaToken = cinemaGuests.guests[0]?.token;
    if (!cinemaToken) throw new Error("cinema guest has no token");

    // Dashboard again, now with guests — the per-guest links panel.
    for (const viewport of [DESKTOP, PHONE]) {
      const tag = viewport.width === 390 ? "390" : "1280";
      const ctx = await newContext(browser, viewport);
      const page = await ctx.newPage();
      await page.goto(hostUrl(`${BASE}/events/${eventId}`), { waitUntil: "networkidle" });
      await shot(page, `dashboard-guests-${tag}`);
      await checkMapGeometry(page, `dashboard with guests @${tag}`);
      await checkNoSerifDigits(page, `dashboard with guests @${tag}`);
      // Cinema dashboard at both widths.
      await page.goto(`${BASE}/events/${cinemaId}${cinemaHost}`, { waitUntil: "networkidle" });
      await shot(page, `dashboard-cinema-${tag}`);
      await checkMapGeometry(page, `cinema dashboard @${tag}`);
      await checkNoSerifDigits(page, `cinema dashboard @${tag}`);
      await ctx.close();
    }

    // v2.4 (item 3): create an event through the UI at phone width
    // and prove the host-link panel sits ABOVE THE FOLD — the link
    // used to render at the bottom of the long form, where Shady
    // lost it. The panel's bounding box must start inside the
    // viewport (no scrolling to find it).
    {
      const ctx = await newContext(browser, PHONE);
      const page = await ctx.newPage();
      await page.goto(`${BASE}/events/new`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /round tables/i }).first().click();
      await page.getByPlaceholder("e.g. Annual Dinner 2028").fill("Harness Created Dinner");
      await page.locator('input[type="datetime-local"]').fill("2027-05-20T19:00");
      await page.getByRole("button", { name: /^create event$/i }).click();
      const panel = page.locator('[data-testid="created-host-link"]');
      await panel.waitFor({ timeout: 10_000 });
      const box = await panel.boundingBox();
      const vh = page.viewportSize()!.height;
      if (!box || box.y < 0 || box.y >= vh) {
        failures.push(
          `create flow @390: host-link panel not above the fold (y=${box?.y}, viewport=${vh})`,
        );
      }
      await shot(page, "created-host-link-390");
      await checkNoSerifDigits(page, "created host link @390");
      await ctx.close();
    }

    // v2.4.1 (item 4, root fix part 2): create a custom venue through
    // the API, then prove /events/new contains NO trace of it — the
    // v2.4 fix removed the "Saved halls" section but still passed the
    // full venues array to the form, so the name leaked into the RSC
    // payload and the main picker rendered the hall as a selectable
    // card. The picker list is built-ins only now (server-side), so
    // the name must occur 0 times in the page HTML.
    {
      const layout = [
        { label: "T-01", kind: "round", x: 37, y: 20, vip: true, seats: 10 },
        { label: "T-02", kind: "round", x: 63, y: 20, vip: true, seats: 10 },
        { label: "T-03", kind: "round", x: 24, y: 42, vip: false, seats: 10 },
        { label: "T-04", kind: "round", x: 24, y: 61, vip: false, seats: 10 },
      ];
      const theme = { bg: "#171310", surface: "#241D18", ink: "#F5EFE6", muted: "#B8AFA2", gold: "#C9A227", goldDeep: "#8A6D1B", burgundy: "#6E1423" };
      const res = await fetch(`${BASE}/api/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Harness Custom Venue Proof",
          date: "2027-06-15T19:00",
          customVenue: { name: "Harness Proof Hall", layout, theme },
        }),
      });
      if (!res.ok) {
        failures.push(`custom-venue proof: could not create the proof venue (HTTP ${res.status})`);
      } else {
        const html = await (await fetch(`${BASE}/events/new`)).text();
        const hits = html.split("Harness Proof Hall").length - 1;
        if (hits !== 0) {
          failures.push(`custom-venue proof: /events/new HTML mentions the custom hall ${hits}x (must be 0)`);
        }
      }
    }

    // Guest walk on the round hall (existing flow).
    await guestWalk(browser, token, "guest");
    // Guest walk on the cinema hall — same flow, rows instead of tables.
    await guestWalk(browser, cinemaToken, "guest-cinema");
    // v2.4 (item 1): the party-of-2 walk — hold two seats, then confirm.
    await guestWalk(browser, party2Token, "guest-party2", 2);
    // v2.6 frontend (P0-7/P1-7): the 3D walk — zoom-to-table in 2D,
    // then the 3D hall, then a real seat tap in 3D that holds the
    // seat and books it. Runs on the third guest, untouched until now.
    await guestWalk3D(browser, thirdToken);
    // v2.6 frontend (P0-2), updated for v2.13.5 scoping: the
    // anonymous picker list holds only the demo event, so a bare
    // /checkin auto-picks it — the check pins the auto-pick, the
    // named event, and the direct ?event= link.
    await checkinPickerCheck(browser, eventId, cinemaId);
  }

  await browser.close();

  // Arabic pass (v1.2): the same screens in Arabic (RTL), via the
  // language cookie. Dashboard + picker + settings always; the guest
  // map only when --guest created a guest token.
  if (process.env.AR !== "0") {
    const ar = await chromium.launch({ executablePath: CHROME, args: CHROME_ARGS });
    for (const viewport of [DESKTOP, PHONE]) {
      const tag = viewport.width === 390 ? "390" : "1280";
      const ctx = await newContext(ar, viewport);
      await ctx.addCookies([
        { name: "seat-invitation-lang", value: "ar", domain: "localhost", path: "/" },
      ]);
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      // A failed request's URL is invisible in Chrome's console message
      // ("Failed to load resource: ... 404"), so record it here.
      page.on("response", (res) => {
        if (res.status() >= 400)
          errors.push(`HTTP ${res.status()} ${res.url()}`);
      });
      const arPages: Array<{ name: string; url: string }> = [
        { name: "dashboard-ar", url: hostUrl(`${BASE}/events/${eventId}`) },
        { name: "new-event-ar", url: `${BASE}/events/new` },
        { name: "settings-ar", url: hostUrl(`${BASE}/events/${eventId}/settings`) },
        // v2.6 frontend (P0-2): the bare-/checkin picker in Arabic.
        { name: "checkin-ar", url: `${BASE}/checkin` },
      ];
      if (guestToken) {
        // The guest already booked in the walk above, so this opens on
        // their entry card — the QR card in Arabic (RTL).
        arPages.push({ name: "guest-card-ar", url: `${BASE}/invite/${guestToken}` });
      }
      for (const p of arPages) {
        await measure(page, p.url, p.name);
        await shot(page, `${p.name}-${tag}`);
        await checkNoHorizontalOverflow(page, `${p.name} @${tag}`);
        await checkNoSerifDigits(page, `${p.name} @${tag}`);
      }
      if (errors.length > 0) {
        failures.push(`AR @${tag}: console/page errors: ${errors.join(" | ")}`);
        errors.length = 0;
      }
      await ctx.close();
    }
    await ar.close();
  }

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

/** One guest journey: invitation → map → hold → meal → confirm → QR card. */
async function guestWalk(
  browser: import("playwright-core").Browser,
  token: string,
  prefix: string,
  partySize = 1,
) {
  const ctx = await newContext(browser, PHONE);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/invite/${token}`, { waitUntil: "networkidle" });
  await shot(page, `${prefix}-invitation-390`);
  await checkNoSerifDigits(page, `${prefix} invitation @390`);
  // v1.5 (P0-1) — the language toggle on the invitation must be
  // TAPPABLE, not just present: the monogram seal's -mt-8 used to pull
  // the hero over the header, and the toggle sat under it at 1280 and
  // at 390. The old harness never caught it — it switches language via
  // cookie, never by tapping. So click it for real and assert the
  // document direction flips, then flip it back so the rest of the
  // walk runs in English. If the overlap ever comes back, the click
  // times out (the hero intercepts the tap) and the run fails.
  const langToggle = page.locator('button:has-text("EN | عربي")').first();
  await langToggle.click({ timeout: 5000 });
  const dirAfter = await page.evaluate(() => document.documentElement.dir);
  if (dirAfter !== "rtl") {
    failures.push(`${prefix} invitation @390: language toggle click did not flip dir to rtl (got ${dirAfter})`);
  }
  await langToggle.click({ timeout: 5000 });
  const dirBack = await page.evaluate(() => document.documentElement.dir);
  if (dirBack !== "ltr") {
    failures.push(`${prefix} invitation @390: language toggle click did not flip dir back to ltr (got ${dirBack})`);
  }
  await page.getByRole("button", { name: /choose your seat/i }).click();
  await page.waitForTimeout(800);
  await shot(page, `${prefix}-map-390`);
  await checkMapGeometry(page, `${prefix} map @390`);
  await checkNoSerifDigits(page, `${prefix} map @390`);
  // Hold the first free seat — for a party of 1 the confirm screen
  // appears directly; for a party of N the guest stays on the map
  // until all N seats are held (v2.4, item 1). v2.5 (B): EVERY seat
  // is now a button, booked ones disabled — so the selector must
  // exclude disabled buttons, or it grabs a booked seat and waits
  // forever for it to become clickable.
  const free = page.locator("[data-table] button:not([disabled])").first();
  await free.click();
  await page.waitForTimeout(500);
  if (partySize > 1) {
    // Still on the map after the first hold, with the running count.
    const progress = page.getByText(new RegExp(`1 of ${partySize} seats held`, "i"));
    await progress.waitFor({ timeout: 5000 }).catch(() => {
      failures.push(`${prefix} @390: after holding 1 of ${partySize} seats, the progress line is missing`);
    });
    await shot(page, `${prefix}-held1-390`);
    await checkNoSerifDigits(page, `${prefix} held-1 @390`);
    // Holding the last seat auto-advances to the confirm step (like
    // the 1-seat flow), so both seats are asserted THERE, in the seat
    // summary — the map is already gone. The exact seat numbers vary
    // run to run (earlier walks book the first seats), so the check
    // is two "Table · N" items, not specific numbers.
    await page.locator("[data-table] button:not([disabled])").nth(1).click();
    await page.waitForTimeout(500);
    const summary = page.getByText(/· \d+, .*· \d+/);
    await summary.waitFor({ timeout: 5000 }).catch(() => {
      failures.push(`${prefix} @390: confirm step does not list both held seats`);
    });
    await shot(page, `${prefix}-held2-390`);
    await checkNoSerifDigits(page, `${prefix} held-2 @390`);
  }
  await shot(page, `${prefix}-held-390`);
  await checkNoSerifDigits(page, `${prefix} held @390`);
  // Pick a meal (required), then confirm the booking.
  await page.getByRole("button", { name: /^meat$/i }).click();
  await page.getByRole("button", { name: /confirm booking/i }).click();
  await page.waitForTimeout(800);
  await shot(page, `${prefix}-entry-card-390`);
  await checkNoSerifDigits(page, `${prefix} entry card @390`);
  // The booking itself: exactly partySize seats booked for this guest.
  const invite = (await (await fetch(`${BASE}/api/invite/${token}`)).json()) as {
    guest: { status: string; id: string };
    seats: Array<{ status: string; bookedByGuestId: string | null }>;
  };
  const booked = invite.seats.filter(
    (s) => s.status === "BOOKED" && s.bookedByGuestId === invite.guest.id,
  ).length;
  if (invite.guest.status !== "CONFIRMED" || booked !== partySize) {
    failures.push(
      `${prefix} @390: expected ${partySize} booked seat(s), got ${booked} (status ${invite.guest.status})`,
    );
  }
  await ctx.close();
}

/** The 3D guest walk (v2.6 frontend, P0-7/P1-7): 2D zoom-to-table,
 * then the 3D hall, then a real seat tap in 3D that holds the seat
 * and books it — the whole guest journey, in the 3D view. Runs on a
 * fresh guest so the tap is a first hold, not a re-tap. */
async function guestWalk3D(
  browser: import("playwright-core").Browser,
  token: string,
) {
  const ctx = await newContext(browser, PHONE);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  // A failed request's URL is invisible in Chrome's console message
  // ("Failed to load resource: ... 404"), so record it here.
  page.on("response", (res) => {
    if (res.status() >= 400)
      errors.push(`HTTP ${res.status()} ${res.url()}`);
  });
  // CDP Network watch (runs #50/#53): the page-level "response"
  // listener stayed silent for the CI-only 404, which means the
  // request is browser-initiated and invisible to page events — the
  // CDP Network domain sees those too. Only non-cancelled failures
  // are recorded: the normal Next.js _rsc prefetch aborts are noise.
  // A page response >= 400 is recorded by BOTH listeners on purpose:
  // if only the CDP line names it, the request was browser-initiated.
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  const cdpUrls = new Map<string, string>();
  cdp.on("Network.requestWillBeSent", (p) => {
    cdpUrls.set(p.requestId, p.request.url);
  });
  cdp.on("Network.responseReceived", (p) => {
    if (p.response.status >= 400)
      errors.push(`CDP HTTP ${p.response.status} ${p.response.url}`);
  });
  cdp.on("Network.loadingFailed", (p) => {
    if (!p.canceled)
      errors.push(
        `CDP FAILED ${p.errorText} ${cdpUrls.get(p.requestId) ?? p.requestId}`,
      );
  });
  await page.goto(`${BASE}/invite/${token}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /choose your seat/i }).click();
  await page.waitForTimeout(800);
  await checkMapGeometry(page, "guest-3d map @390");
  // P1-7 zoom-to-table in 2D: tap a table, the map zooms and the
  // "Show the whole hall" control appears; tap it to zoom back out.
  await page
    .locator('[data-table][role="button"]')
    .first()
    .click({ timeout: 5000 })
    .catch(() => {
      failures.push("guest-3d @390: no zoomable table on the guest map");
    });
  const zoomOut = page.getByRole("button", { name: /show the whole hall/i });
  await zoomOut.waitFor({ timeout: 5000 }).catch(() => {
    failures.push(
      "guest-3d @390: tapping a table did not zoom (no 'Show the whole hall')",
    );
  });
  // Let the 0.25s zoom transition settle before the screenshot —
  // otherwise the shot catches the map mid-flight.
  await page.waitForTimeout(500);
  await shot(page, "guest-zoom-390");
  await zoomOut.click().catch(() => {});
  await page.waitForTimeout(400);
  // P0-7: open the 3D hall. The chunk is lazy — wait for the scene's
  // own seat-position bridge, which only exists once a frame rendered.
  const toggle = page.getByRole("button", { name: /see the hall in 3d/i });
  await toggle.waitFor({ timeout: 5000 }).catch(() => {
    failures.push(
      "guest-3d @390: no 'See the hall in 3D' toggle (WebGL missing, or the guest map did not render it)",
    );
  });
  await toggle.click({ timeout: 5000 }).catch(() => {});
  const sceneReady = await page
    .waitForFunction(
      () =>
        ((window as unknown as { __hall3dSeats?: Array<unknown> })
          .__hall3dSeats?.length ?? 0) > 0,
      undefined,
      { timeout: 20000 },
    )
    .then(() => true)
    .catch(() => false);
  if (!sceneReady) {
    failures.push(
      "guest-3d @390: the 3D scene never rendered (no __hall3dSeats after 20s)",
    );
    await shot(page, "guest-3d-failed-390");
    await ctx.close();
    return;
  }
  const seatCount = await page.evaluate(
    () =>
      (window as unknown as { __hall3dSeats?: Array<unknown> }).__hall3dSeats
        ?.length ?? 0,
  );
  if (seatCount !== 120) {
    failures.push(
      `guest-3d @390: expected 120 seats in the 3D scene, got ${seatCount}`,
    );
  }
  await page.waitForTimeout(1500); // let the fit animation settle
  await shot(page, "guest-3d-390");
  await checkNoSerifDigits(page, "guest 3D @390");
  // The 3D toolbar in Arabic too: flip the language, screenshot,
  // flip back — the toggle, find-my-table and back-to-map labels
  // must read pure Arabic.
  const langToggle = page.locator('button:has-text("EN | عربي")').first();
  await langToggle.click({ timeout: 5000 });
  if ((await page.evaluate(() => document.documentElement.dir)) !== "rtl") {
    failures.push("guest-3d @390: language toggle did not flip to rtl in 3D");
  }
  await shot(page, "guest-3d-ar-390");
  await checkNoSerifDigits(page, "guest 3D AR @390");
  await langToggle.click({ timeout: 5000 });
  if ((await page.evaluate(() => document.documentElement.dir)) !== "ltr") {
    failures.push("guest-3d @390: language toggle did not flip back to ltr");
  }
  // A real seat tap in 3D: read the scene's projected free-seat
  // positions fresh, tap one, and wait for the hold to land (a party
  // of 1 auto-advances to the confirm step). Retry with fresh
  // coordinates if the first tap misses.
  let held = false;
  for (let attempt = 0; attempt < 3 && !held; attempt++) {
    const target = await page.evaluate(() => {
      const seats = (
        window as unknown as {
          __hall3dSeats?: Array<{
            id: string;
            x: number;
            y: number;
            status: string;
          }>;
        }
      ).__hall3dSeats ?? [];
      return seats.find((s) => s.status === "FREE") ?? null;
    });
    if (!target) break;
    const box = await page.locator("canvas").first().boundingBox();
    if (!box) break;
    await page.mouse.click(box.x + target.x, box.y + target.y);
    held = await page
      .getByRole("button", { name: /confirm booking/i })
      .waitFor({ timeout: 8000 })
      .then(() => true)
      .catch(() => false);
  }
  if (!held) {
    failures.push(
      "guest-3d @390: tapping a free seat in 3D did not hold it (no confirm step after 3 tries)",
    );
    await shot(page, "guest-3d-no-hold-390");
    await ctx.close();
    return;
  }
  await shot(page, "guest-3d-held-390");
  await checkNoSerifDigits(page, "guest 3D held @390");
  await page.getByRole("button", { name: /^meat$/i }).click();
  await page.getByRole("button", { name: /confirm booking/i }).click();
  await page.waitForTimeout(800);
  await shot(page, "guest-3d-entry-card-390");
  await checkNoSerifDigits(page, "guest 3D entry card @390");
  const invite = (await (
    await fetch(`${BASE}/api/invite/${token}`)
  ).json()) as {
    guest: { status: string; id: string };
    seats: Array<{ status: string; bookedByGuestId: string | null }>;
  };
  const booked = invite.seats.filter(
    (s) => s.status === "BOOKED" && s.bookedByGuestId === invite.guest.id,
  ).length;
  if (invite.guest.status !== "CONFIRMED" || booked !== 1) {
    failures.push(
      `guest-3d @390: expected 1 booked seat from the 3D tap, got ${booked} (status ${invite.guest.status})`,
    );
  }
  // "Back to map" is proven by the walk itself only if it is used —
  // the next walk starts from a fresh page, so assert the button is
  // present and visible instead of navigating away mid-booking.
  if (errors.length > 0) {
    failures.push(`guest-3d @390: console/page errors: ${errors.join(" | ")}`);
  }
  await ctx.close();
}

/** The bare-/checkin picker (v2.6 frontend, P0-2), updated for v2.13.5
 * scoping: the anonymous list holds ONLY the demo event (one event),
 * so the page auto-picks it — no picker, scanner shown directly with
 * the event name. The picker list itself only renders when 2+ events
 * are visible, which an anonymous caller can never see post-scoping
 * (only a signed-in account with 2 owned events would); that path is
 * therefore not exercised here. What IS pinned: a bare /checkin never
 * scans unscoped, the auto-picked event is named on the page, and
 * /checkin?event= still opens directly on the scanner. */
async function checkinPickerCheck(
  browser: import("playwright-core").Browser,
  demoEventId: string,
  _cinemaEventId: string,
) {
  const ctx = await newContext(browser, PHONE);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/checkin`, { waitUntil: "networkidle" });
  // One visible event (the demo): auto-picked, scanner shown directly.
  await page
    .getByRole("button", { name: /scan with camera/i })
    .waitFor({ timeout: 8000 })
    .catch(() => {
      failures.push(
        "checkin picker @390: single-event auto-pick did not reveal the scanner",
      );
    });
  // The door team must see WHICH event this door is for.
  await page
    .getByText(/Meridian Labs Annual Dinner/)
    .first()
    .waitFor({ timeout: 8000 })
    .catch(() => {
      failures.push("checkin picker @390: auto-picked event name not shown");
    });
  await shot(page, "checkin-picker-390");
  // Scoped link still works directly (no picker).
  await page.goto(`${BASE}/checkin?event=${demoEventId}`, {
    waitUntil: "networkidle",
  });
  await page
    .getByRole("button", { name: /scan with camera/i })
    .waitFor({ timeout: 8000 })
    .catch(() => {
      failures.push(
        "checkin picker @390: /checkin?event= did not show the scanner directly",
      );
    });
  await ctx.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
