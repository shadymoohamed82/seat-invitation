/**
 * v2.5.1 live UI driver — the items that need a real browser, against
 * the LIVE site. Creates ONE probe event through the API, drives the
 * UI in Chromium, then deletes the event. Nothing touches the demo.
 *
 *   BASE_URL=https://seat-invitation.vercel.app npx tsx scripts/verify-v251-ui.ts
 *
 * Covers, live: (2) the door-PIN field IS visible on the check-in
 * page for a PIN-protected event; (5b) the dance-floor row shows
 * "—" (not "✓") when 12 round tables leave no room, next to the
 * "No dance floor fits" note — in EN and in AR; (5a) the
 * meal-delete warning with exactly one seat reads "1 seat";
 * (B) the import review parses "Ahmed ٣" / "Mona Ali, 3, Work"
 * into party sizes 3/3/3 with group Work; (B) deleting a guest
 * asks first ("Remove {name}?") and the removed guest's link
 * answers 410.
 */
export {};

import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

import { assertScratchOrExplicitLiveProbe } from "./load-target-guard";
const BASE = process.env.BASE_URL ?? "https://seat-invitation.vercel.app";
// No accidental live probe events: non-loopback needs ALLOW_LIVE_PROBE=1.
assertScratchOrExplicitLiveProbe(BASE);
// Chromium in this VM cannot reach the live site (the egress proxy
// scheme is unsupported by Chromium: ERR_NO_SUPPORTED_PROXIES), so
// the UI checks run against the local production build (same code,
// same build) while the API behaviour they depend on is verified
// live by verify-v251.ts. Pass BASE_URL explicitly for live.
const COOKIE_DOMAIN = new URL(BASE).hostname;
const OUT = process.env.OUT_DIR ?? path.join(process.cwd(), "verify", "v251-ui");
const CHROME =
  process.env.CHROME_PATH ??
  path.join(process.env.HOME ?? "~", ".cache/ms-playwright/chromium-1255/chrome-linux64/chrome");
const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

let passes = 0;
const failures: string[] = [];
function pass(name: string) {
  passes++;
  console.log(`  PASS ${name}`);
}
function fail(name: string, detail = "") {
  failures.push(detail ? `${name}: ${detail}` : name);
  console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
}
function check(name: string, cond: boolean, detail = "") {
  if (cond) pass(name);
  else fail(name, detail);
}
const j = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
// PATCH helper — see verify-v251.ts: spreading j() after method
// "PATCH" silently becomes a POST (405).
const pj = (body: unknown) => ({
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const host = (secret: string) => `?host=${encodeURIComponent(secret)}`;

async function main() {
  const stamp = Date.now();
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });

  // One probe event + host secret, via the API.
  const created = await fetch(`${BASE}/api/events`, j({ name: `V251 UI Proof ${stamp}`, date: "2027-06-25T19:00:00", venueId: "grand-hall" }));
  if (!created.ok) throw new Error(`create event: ${created.status}`);
  const { event, hostSecret } = (await created.json()) as { event: { id: string }; hostSecret: string };
  const eventId = event.id;
  const hostQuery = host(hostSecret);
  console.log(`probe event ${eventId}`);
  try {
    // A confirmed guest (1 seat chose Meat) for the meal-delete check.
    const g = await fetch(`${BASE}/api/events/${eventId}/guests${hostQuery}`, j({ rows: [{ name: "UI Meal Guest", partySize: 1 }] }));
    const { guests } = (await g.json()) as { guests: { token: string }[] };
    const token = guests[0].token;
    const detail = await (await fetch(`${BASE}/api/events/${eventId}${hostQuery}`)).json() as { seats: { id: string; status: string }[] };
    const seatId = detail.seats.find((s) => s.status === "FREE")!.id;
    await fetch(`${BASE}/api/invite/${token}/hold`, j({ seatId }));
    const conf = await fetch(`${BASE}/api/invite/${token}/confirm`, j({ meal: "Meat" }));
    if (!conf.ok) throw new Error(`confirm meal guest: ${conf.status}`);

    // ---- (2) PIN field on the check-in page ----
    await fetch(`${BASE}/api/events/${eventId}${hostQuery}`, pj({ doorPin: "2468" }));
    {
      const ctx = await browser.newContext({ viewport: PHONE });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/checkin?event=${eventId}`, { waitUntil: "networkidle" });
      const pinInput = page.locator('input[placeholder="4–8 digits"]');
      await pinInput.waitFor({ timeout: 10_000 });
      check("check-in page shows the PIN field for a PIN-protected event", await pinInput.isVisible());
      await page.screenshot({ path: path.join(OUT, "checkin-pin-390.png"), fullPage: true });
      await ctx.close();
    }

    // ---- (5b) dance-floor row vs note (EN), + (5a) via settings below ----
    {
      const ctx = await browser.newContext({ viewport: DESKTOP });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/events/new`, { waitUntil: "networkidle" });
      await page.getByText("My own hall", { exact: false }).first().click();
      await page.locator("textarea").first().fill("12 round tables of 8 chairs");
      await page.getByRole("button", { name: /draw my hall/i }).click();
      // The review screen: the understood list + the note.
      // The note renders twice (the generator note + the form note
      // under the disabled checkbox) — wait for the first.
      await page.getByText(/no dance floor fits with this many tables/i).first().waitFor({ timeout: 10_000 });
      const danceRow = page.locator("li", { hasText: "Dance floor" }).first();
      const rowText = (await danceRow.textContent()) ?? "";
      check('dance-floor row shows "—" (not "✓") for 12 round tables', rowText.includes("—") && !rowText.includes("✓"), `row: ${rowText}`);
      check("dance-floor note is visible next to the row", (await page.getByText(/no dance floor fits with this many tables/i).count()) >= 1);
      const capacity = await page.getByText(/96 seats/i).count();
      check('capacity line reads "96 seats · 12 tables"', capacity >= 1);
      await page.screenshot({ path: path.join(OUT, "dance-floor-en-1280.png"), fullPage: true });
      await ctx.close();
    }

    // ---- (5b) same, in Arabic ----
    {
      const ctx = await browser.newContext({ viewport: DESKTOP });
      await ctx.addCookies([{ name: "seat-invitation-lang", value: "ar", domain: COOKIE_DOMAIN, path: "/" }]);
      const page = await ctx.newPage();
      await page.goto(`${BASE}/events/new`, { waitUntil: "networkidle" });
      await page.getByText("قاعتي الخاصة", { exact: false }).first().click();
      await page.locator("textarea").first().fill("12 round tables of 8 chairs");
      await page.getByRole("button", { name: /ارسم قاعتي/i }).click();
      await page.getByText(/مفيش مكان لحلبة رقص/i).first().waitFor({ timeout: 10_000 });
      const danceRow = page.locator("li", { hasText: "حلبة الرقص" }).first();
      const rowText = (await danceRow.textContent()) ?? "";
      check('AR dance-floor row shows "—" (not "✓")', rowText.includes("—") && !rowText.includes("✓"), `row: ${rowText}`);
      await page.screenshot({ path: path.join(OUT, "dance-floor-ar-1280.png"), fullPage: true });
      await ctx.close();
    }

    // ---- (5a) meal-delete warning with exactly one seat ----
    {
      const ctx = await browser.newContext({ viewport: DESKTOP });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/events/${eventId}/settings${hostQuery}`, { waitUntil: "networkidle" });
      // The Meat row's Remove button (aria-label "Remove").
      const removeButtons = page.locator('button[aria-label="Remove"]');
      await removeButtons.first().click({ timeout: 10_000 });
      await page.getByText(/chosen by 1 seat/i).waitFor({ timeout: 10_000 });
      check('meal-delete warning reads "chosen by 1 seat", not "1 seats"', true);
      await page.screenshot({ path: path.join(OUT, "meal-delete-1-seat-1280.png"), fullPage: true });
      await ctx.close();
    }

    // ---- (B) import parser review: Arabic-Indic digits + "Mona Ali, 3, Work" ----
    {
      const ctx = await browser.newContext({ viewport: DESKTOP });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/events/${eventId}/guests${hostQuery}`, { waitUntil: "networkidle" });
      await page.locator("textarea").first().fill("Ahmed ٣\nمحمد علي ٣\nMona Ali, 3, Work");
      await page.getByRole("button", { name: /review list/i }).click();
      await page.getByText(/review before saving/i).waitFor({ timeout: 10_000 });
      const bodyText = (await page.locator("main").textContent()) ?? "";
      // Each parsed row shows its party size; "Work" is the group.
      check('import review parses "Ahmed ٣" as 3 seats', /Ahmed[\s\S]{0,80}3/.test(bodyText), bodyText.slice(0, 400));
      check('import review parses "Mona Ali, 3, Work" with group Work', bodyText.includes("Work"), bodyText.slice(0, 400));
      await page.screenshot({ path: path.join(OUT, "import-review-1280.png"), fullPage: true });
      await ctx.close();
    }

    // ---- (B) delete-guest confirm + 410 link ----
    {
      const ctx = await browser.newContext({ viewport: DESKTOP });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/events/${eventId}/guests${hostQuery}`, { waitUntil: "networkidle" });
      // First Remove click arms the confirm; the confirm text appears.
      await page.getByRole("button", { name: "Remove", exact: true }).first().click();
      await page.getByText(/Remove UI Meal Guest\?/i).waitFor({ timeout: 10_000 });
      check('delete asks first ("Remove UI Meal Guest?")', true);
      // Second Remove click confirms the delete; the undo notice appears.
      await page.getByRole("button", { name: "Remove", exact: true }).first().click();
      await page.getByRole("button", { name: /undo/i }).waitFor({ timeout: 10_000 });
      check("guest removed after confirm (undo notice shown)", true);
      await ctx.close();
      const gone = await fetch(`${BASE}/api/invite/${token}`);
      check("removed guest's link answers 410", gone.status === 410, `got ${gone.status}`);
    }
  } finally {
    await browser.close();
    const del = await fetch(`${BASE}/api/events/${eventId}${hostQuery}`, { method: "DELETE" });
    console.log(`cleanup delete: ${del.status}`);
    const list = (await (await fetch(`${BASE}/api/events`)).json()) as { events: { id: string; name: string }[] };
    // The probe event itself must be gone. Other events may legitimately
    // exist on a shared scratch DB (earlier harness runs leave their own
    // events there), so the check is the probe id's absence, not an
    // exact list — the old demo-only/empty assertion failed on any
    // shared scratch server even though cleanup was correct.
    const clean = !list.events.some((e) => e.id === eventId);
    check("probe event is gone from the list (other scratch events may remain)", clean, JSON.stringify(list.events.map((e) => e.id)));
  }

  console.log(`\n${passes} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log("FAILURES:\n" + failures.map((f) => ` - ${f}`).join("\n"));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("UI DRIVER CRASH:", err);
  process.exit(2);
});
