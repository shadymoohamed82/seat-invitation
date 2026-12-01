/**
 * v1.2 AUDIT — full UX/UI + product audit, capture only.
 *
 * Walks EVERY screen as host and guest, EN + AR, 390px + 1280px, on the
 * production build, and saves screenshots to ./verify/v1.2-audit/.
 * It also runs the interactive flows (guest walk, party-of-4 walk, VIP,
 * decline + undo, waiting room + approval, import review, typed
 * check-in) and records automated checks (horizontal overflow, console
 * errors, venue-picker identical mini-maps, mislabeled links).
 *
 * This script CHANGES NOTHING in the product code. It only writes to a
 * scratch database via the public API — run it against the audit server:
 *   DATABASE_PATH=/tmp/audit.db npm run start   # port 3000
 *   OUT_DIR=verify/v1.2-audit npx tsx scripts/audit-v1.2.ts
 */
import { chromium, type Page } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT_DIR ?? path.join(process.cwd(), "verify", "v1.2-audit");
const CHROME =
  process.env.CHROME_PATH ??
  path.join(process.env.HOME ?? "~", ".cache/ms-playwright/chromium-1255/chrome-linux64/chrome");

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

const failures: string[] = [];
const notes: string[] = [];
const perf: Array<{ page: string; width: number; dclMs: number; loadMs: number; totalKb: number }> = [];

async function api(method: string, url: string, body?: unknown) {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status}: ${text.slice(0, 300)}`);
  return data;
}

async function shot(page: Page, name: string) {
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
}

async function measure(page: Page, url: string, name: string) {
  await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
  await page.waitForTimeout(400);
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const total = resources.reduce((n, r) => n + (r.transferSize || 0), 0) + (nav.transferSize || 0);
    return { dclMs: Math.round(nav.domContentLoadedEventEnd), loadMs: Math.round(nav.loadEventEnd), totalKb: Math.round(total / 1024) };
  });
  perf.push({ page: name, width: page.viewportSize()!.width, ...m });
}

async function checkOverflow(page: Page, where: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) failures.push(`${where}: horizontal overflow ${overflow}px`);
}

function ctxFor(browser: import("playwright-core").Browser, lang: "en" | "ar", viewport: { width: number; height: number }) {
  return browser.newContext({
    viewport,
    extraHTTPHeaders: { Cookie: `seat-invitation-lang=${lang}` },
  });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });

  // ---------- SETUP via API ----------
  const { events } = (await api("GET", "/api/events")) as { events: Array<{ id: string }> };
  const eventId = events[0].id;
  const created = (await api("POST", `/api/events/${eventId}/guests`, {
    rows: [
      { name: "Audit Guest", partySize: 1 },
      { name: "Arabic Aya", partySize: 1 },
      { name: "Family of Four", partySize: 4 },
      { name: "VIP Layla", partySize: 1 },
      { name: "VIP Omar", partySize: 1 },
      { name: "Decline Dan", partySize: 1 },
    ],
  })) as { guests: Array<{ id: string; token: string; name: string }> };
  const byName = new Map(created.guests.map((g) => [g.name, g]));
  // VIP: host assigns a seat in advance.
  const dash = (await api("GET", `/api/events/${eventId}`)) as {
    tables: Array<{ label: string; seats: Array<{ id: string }> }>;
  };
  const vipSeat = dash.tables.find((t) => t.label === "T-01")!.seats[0].id;
  const vipSeat2 = dash.tables.find((t) => t.label === "T-02")!.seats[0].id;
  await api("POST", `/api/events/${eventId}/assign`, { guestId: byName.get("VIP Layla")!.id, seatId: vipSeat });
  await api("POST", `/api/events/${eventId}/assign`, { guestId: byName.get("VIP Omar")!.id, seatId: vipSeat2 });
  // Second event, general-link mode, open.
  const gen = (await api("POST", "/api/events", {
    name: "General Link Test Night",
    date: "2027-04-10T19:00",
    venueId: "grand-hall",
  })) as { event: { id: string } };
  const genId = gen.event.id;
  await api("PATCH", `/api/events/${genId}`, { linkMode: "general", generalOpen: true });
  const waleed = (await api("POST", `/api/invite/general/${genId}`, { name: "Waiting Waleed" })) as { token: string };

  const token = (n: string) => byName.get(n)!.token;
  const guestId = (n: string) => byName.get(n)!.id;

  // ---------- STATIC SCREENS: EN + AR, 1280 + 390 ----------
  const statics: Array<{ name: string; url: string }> = [
    { name: "home", url: `${BASE}/` },
    { name: "new-event", url: `${BASE}/events/new` },
    { name: "dashboard", url: `${BASE}/events/${eventId}` },
    { name: "guests", url: `${BASE}/events/${eventId}/guests` },
    { name: "checkin", url: `${BASE}/checkin` },
    { name: "general-link-closed", url: `${BASE}/invite/general/${eventId}` },
    { name: "general-link-open", url: `${BASE}/invite/general/${genId}` },
  ];
  for (const lang of ["en", "ar"] as const) {
    for (const vp of [DESKTOP, PHONE]) {
      const tag = `${lang}-${vp.width}`;
      const ctx = await ctxFor(browser, lang, vp);
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      for (const s of statics) {
        await measure(page, s.url, s.name);
        await shot(page, `${s.name}-${tag}`);
        await checkOverflow(page, `${s.name} @${tag}`);
        if (errors.length) {
          failures.push(`${s.name} @${tag}: console errors: ${errors.join(" | ")}`);
          errors.length = 0;
        }
      }
      await ctx.close();
    }
  }

  // ---------- AUTOMATED CHECKS ----------
  {
    const ctx = await ctxFor(browser, "en", DESKTOP);
    const page = await ctx.newPage();
    // 1. Venue picker: are the three venue mini-maps identical?
    await page.goto(`${BASE}/events/new`, { waitUntil: "networkidle" });
    const picker = await page.evaluate(() => {
      const cards = [...document.querySelectorAll("main button")].filter((b) =>
        b.querySelector("[data-table]"),
      );
      return cards.map((c) => ({
        venue: c.textContent?.slice(0, 40) ?? "",
        tables: [...c.querySelectorAll("[data-table]")].map((t) => t.getAttribute("data-table")).join(","),
        boxes: [...c.querySelectorAll("[data-table]")].map((t) => {
          const r = t.getBoundingClientRect();
          return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}x${Math.round(r.height)}`;
        }).join(" | "),
      }));
    });
    const uniq = new Set(picker.map((p) => p.tables + "#" + p.boxes));
    notes.push(`VENUE-PICKER: ${picker.length} venue cards; distinct mini-map geometries: ${uniq.size} (1 = all identical)`);
    if (uniq.size === 1) failures.push("new-event: all 3 venue cards show the IDENTICAL miniature map");
    // 2. Dashboard bottom link: label vs destination.
    await page.goto(`${BASE}/events/${eventId}`, { waitUntil: "networkidle" });
    const bottomLink = await page.evaluate(() => {
      const a = [...document.querySelectorAll("main a")].pop();
      return a ? { label: a.textContent?.trim(), href: a.getAttribute("href") } : null;
    });
    notes.push(`DASHBOARD-BOTTOM-LINK: label=${JSON.stringify(bottomLink?.label)} href=${bottomLink?.href}`);
    if (bottomLink?.label?.toLowerCase().includes("dashboard") && bottomLink?.href === "/")
      failures.push("dashboard: bottom link says 'Back to dashboard' but goes to '/' (home)");
    // 3. Guest map back button label.
    await page.goto(`${BASE}/invite/${token("Audit Guest")}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /choose your seat/i }).click();
    await page.waitForTimeout(600);
    const backLabel = await page.evaluate(() => {
      const b = [...document.querySelectorAll("main button")].find((x) => x.textContent?.includes("Back"));
      return b?.textContent?.trim() ?? null;
    });
    notes.push(`GUEST-MAP-BACK: ${JSON.stringify(backLabel)}`);
    if (backLabel?.toLowerCase().includes("dashboard"))
      failures.push("guest map: back button says 'Back to dashboard' — the guest has no dashboard");
    await ctx.close();
  }

  // ---------- P0-1: "PRIVATE PER GUEST" — reproduce the exact click ----------
  // Shady pressed it and could not figure out how to use it. Capture:
  // (a) the Invitation links section before the click, (b) after the
  // click, (c) where the per-guest links actually live (Guests page).
  {
    const ctx = await ctxFor(browser, "en", DESKTOP);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/events/${eventId}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const linksSection = page.locator("section", { hasText: "Invitation links" }).first();
    await linksSection.screenshot({ path: path.join(OUT, "p0-private-before-en-1280.png") });
    await page.getByRole("button", { name: "Private per guest" }).click();
    await page.waitForTimeout(600);
    await linksSection.screenshot({ path: path.join(OUT, "p0-private-after-click-en-1280.png") });
    const afterState = await page.evaluate(() => {
      const sec = [...document.querySelectorAll("section")].find((s) =>
        s.textContent?.includes("Invitation links"),
      );
      return sec?.innerText ?? "";
    });
    notes.push(`P0-1 private click: section text after click = ${JSON.stringify(afterState)}`);
    // Follow the only path to the actual links: "Guests & links".
    await page.getByRole("link", { name: /guests & links/i }).click();
    await page.waitForTimeout(600);
    await shot(page, "p0-private-guests-page-en-1280");
    const guestRows = await page.evaluate(() => {
      const items = [...document.querySelectorAll("main li")].map((li) => (li as HTMLElement).innerText.replace(/\n/g, " | ").slice(0, 160));
      return items.slice(0, 4);
    });
    notes.push(`P0-1 guests page rows: ${JSON.stringify(guestRows)}`);
    await ctx.close();
  }
  // Same click in Arabic, phone width (Shady's own language + device).
  {
    const ctx = await ctxFor(browser, "ar", PHONE);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/events/${eventId}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: "رابط خاص لكل ضيف" }).click();
    await page.waitForTimeout(600);
    await shot(page, "p0-private-after-click-ar-390");
    await ctx.close();
  }

  // ---------- P0-2: VENUE PICKER — the 3 "identical" cards ----------
  {
    const ctx = await ctxFor(browser, "en", DESKTOP);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/events/new`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const cards = page.locator("main button", { has: page.locator("[data-table]") });
    const count = await cards.count();
    notes.push(`P0-2 venue cards: ${count}`);
    for (let i = 0; i < count; i++) {
      const card = cards.nth(i);
      const name = (await card.innerText()).split("\n")[0];
      await card.screenshot({ path: path.join(OUT, `p0-venue-card-${i + 1}-${name.replace(/[^A-Za-z]/g, "")}-en-1280.png`) });
    }
    // Measure: how wide is each mini-map, and are T-09/T-10 labels cut off?
    const measure = await page.evaluate(() => {
      const out: Array<Record<string, unknown>> = [];
      const cards = [...document.querySelectorAll("main button")].filter((b) => b.querySelector("[data-table]"));
      for (const c of cards) {
        const map = c.querySelector("[data-table]")!.closest("div[class*='relative']") as HTMLElement;
        const mr = map.getBoundingClientRect();
        const cr = c.getBoundingClientRect();
        const clipped: string[] = [];
        for (const t of c.querySelectorAll("[data-table]")) {
          const r = t.getBoundingClientRect();
          if (r.left < cr.left - 1 || r.right > cr.right + 1 || r.top < cr.top - 1 || r.bottom > cr.bottom + 1) {
            clipped.push(t.getAttribute("data-table")!);
          }
        }
        out.push({
          venue: c.textContent?.slice(0, 30),
          mapWidthPx: Math.round(mr.width),
          mapHeightPx: Math.round(mr.height),
          tablesClippedByCard: clipped,
        });
      }
      return out;
    });
    notes.push(`P0-2 mini-map measurements: ${JSON.stringify(measure)}`);
    await ctx.close();
    // Phone width: the three cards stack; capture the full picker.
    const ctx2 = await ctxFor(browser, "en", PHONE);
    const page2 = await ctx2.newPage();
    await page2.goto(`${BASE}/events/new`, { waitUntil: "networkidle" });
    await page2.waitForTimeout(400);
    await shot(page2, "p0-venue-picker-en-390");
    await ctx2.close();
  }

  // ---------- GUEST WALKS (phone 390, EN + AR) ----------
  async function guestWalk(lang: "en" | "ar", who: string, tag: string) {
    const ctx = await ctxFor(browser, lang, PHONE);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/invite/${token(who)}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    await shot(page, `guest-invite-${tag}`);
    await page.getByRole("button", { name: lang === "ar" ? /اختر مقعدك/ : /choose your seat/i }).click();
    await page.waitForTimeout(700);
    await shot(page, `guest-map-${tag}`);
    await checkOverflow(page, `guest map @${tag}`);
    // Hold the first free seat.
    const free = page.locator("[data-table] button").first();
    await free.click();
    await page.waitForTimeout(600);
    await shot(page, `guest-confirm-${tag}`);
    // Meal + confirm. NOTE: meal options render in English even in the
    // Arabic UI ("Meat"/"Vegetarian" — they are stored untranslated).
    // That is itself an audit finding; the selector below is the same in
    // both languages because the product shows the same English words.
    await page.getByRole("button", { name: /^meat$/i }).click();
    await page.getByRole("button", { name: lang === "ar" ? /تأكيد الحجز/ : /confirm booking/i }).click();
    await page.waitForTimeout(900);
    await shot(page, `guest-card-${tag}`);
    await ctx.close();
  }
  await guestWalk("en", "Audit Guest", "en-390");
  await guestWalk("ar", "Arabic Aya", "ar-390");
  // VIP has its own walk below (it skips the map — no "Choose your seat").
  // VIP invite screen (reserved seat) + confirm, EN (Layla) + AR (Omar).
  const vipWho = { en: "VIP Layla", ar: "VIP Omar" } as const;
  for (const lang of ["en", "ar"] as const) {
    const ctx = await ctxFor(browser, lang, PHONE);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/invite/${token(vipWho[lang])}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    await shot(page, `vip-invite-${lang}-390`);
    await page.getByRole("button", { name: lang === "ar" ? /أكّد مقعدك/ : /confirm your seat/i }).first().click();
    await page.waitForTimeout(600);
    await shot(page, `vip-confirm-${lang}-390`);
    await ctx.close();
  }

  // ---------- PARTY OF 4 WALK (the party-size proof) ----------
  {
    const ctx = await ctxFor(browser, "en", PHONE);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/invite/${token("Family of Four")}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /choose your seat/i }).click();
    await page.waitForTimeout(700);
    const first = page.locator("[data-table] button").first();
    await first.click();
    await page.waitForTimeout(600);
    await shot(page, "party4-after-first-seat-en-390");
    const confirmText = await page.evaluate(() => document.querySelector("main")?.innerText ?? "");
    const heldCount = (confirmText.match(/T-\d+ · /g) ?? []).length;
    notes.push(`PARTY-OF-4: after tapping ONE seat, confirm screen lists ${heldCount} seat(s); look for any 'add another seat' control in the screenshot`);
    // Is there any way back to the map WITHOUT releasing? List the buttons.
    const buttons = await page.evaluate(() =>
      [...document.querySelectorAll("main button")].map((b) => b.textContent?.trim()),
    );
    notes.push(`PARTY-OF-4 confirm-screen buttons: ${JSON.stringify(buttons)}`);
    await ctx.close();
  }

  // ---------- DECLINE + UNDO (EN + AR) ----------
  for (const lang of ["en", "ar"] as const) {
    const ctx = await ctxFor(browser, lang, PHONE);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/invite/${token("Decline Dan")}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: lang === "ar" ? /لن أستطيع/ : /can't make it/i }).click();
    await page.waitForTimeout(600);
    await shot(page, `guest-declined-${lang}-390`);
    await page.getByRole("button", { name: lang === "ar" ? /سأحضر/ : /actually, i'll come/i }).click();
    await page.waitForTimeout(600);
    await shot(page, `guest-undone-${lang}-390`);
    await ctx.close();
  }

  // ---------- WAITING ROOM (EN + AR) + host approval ----------
  for (const lang of ["en", "ar"] as const) {
    const ctx = await ctxFor(browser, lang, PHONE);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/invite/${waleed.token}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    await shot(page, `waiting-room-${lang}-390`);
    await ctx.close();
  }
  // Approve Waleed, then his page should become the invitation.
  await api("PATCH", `/api/events/${genId}/guests/${(await api("GET", `/api/events/${genId}`) as { guests: Array<{ id: string; name: string }> }).guests.find((g) => g.name === "Waiting Waleed")!.id}`, { action: "approve" });
  {
    const ctx = await ctxFor(browser, "en", PHONE);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/invite/${waleed.token}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    await shot(page, "waiting-room-approved-en-390");
    await ctx.close();
  }

  // ---------- IMPORT REVIEW ----------
  {
    const ctx = await ctxFor(browser, "en", DESKTOP);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/events/${eventId}/guests`, { waitUntil: "networkidle" });
    await page.locator("textarea").first().fill("Omar Hassan\nFamily of Laila (4)\nSara — 2 | VIP\nAhmed ٣\n12345");
    await page.getByRole("button", { name: /review list/i }).click();
    await page.waitForTimeout(600);
    await shot(page, "import-review-en-1280");
    await ctx.close();
  }

  // ---------- TYPED CHECK-IN (EN) ----------
  {
    const guests = (await api("GET", `/api/events/${eventId}`)) as {
      guests: Array<{ name: string; entryCode: string; status: string }>;
    };
    const audit = guests.guests.find((g) => g.name === "Audit Guest")!;
    const ctx = await ctxFor(browser, "en", PHONE);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/checkin`, { waitUntil: "networkidle" });
    await page.locator("input").first().fill(audit.entryCode);
    await page.getByRole("button", { name: /check in/i }).click();
    await page.waitForTimeout(900);
    await shot(page, "checkin-result-en-390");
    // Second scan: same code again.
    await page.locator("input").first().fill(audit.entryCode);
    await page.getByRole("button", { name: /check in/i }).click();
    await page.waitForTimeout(900);
    await shot(page, "checkin-second-scan-en-390");
    await ctx.close();
  }

  // ---------- DASHBOARD WITH DATA + REMIND BUTTON ----------
  {
    const ctx = await ctxFor(browser, "en", DESKTOP);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/events/${eventId}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await shot(page, "dashboard-with-data-en-1280");
    const remind = page.getByRole("button", { name: /^remind$/i }).first();
    if (await remind.count()) {
      await remind.click();
      await page.waitForTimeout(600);
      await shot(page, "dashboard-remind-clicked-en-1280");
      notes.push("REMIND: clicked Remind on a non-responder; screenshot shows the button state after the click");
    } else {
      notes.push("REMIND: no Remind button found on the dashboard with data");
    }
    await ctx.close();
  }
  // Dashboard with data, AR + phone.
  for (const lang of ["ar"] as const) {
    for (const vp of [PHONE, DESKTOP]) {
      const ctx = await ctxFor(browser, lang, vp);
      const page = await ctx.newPage();
      await page.goto(`${BASE}/events/${eventId}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);
      await shot(page, `dashboard-with-data-${lang}-${vp.width}`);
      await checkOverflow(page, `dashboard with data @${lang}-${vp.width}`);
      await ctx.close();
    }
  }

  // ---------- GUEST MAP DESKTOP (EN + AR) ----------
  for (const lang of ["en", "ar"] as const) {
    const ctx = await ctxFor(browser, lang, DESKTOP);
    const page = await ctx.newPage();
    // Fresh guest for a clean map (Audit Guest already confirmed).
    await page.goto(`${BASE}/invite/${token("Decline Dan")}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: lang === "ar" ? /اختر مقعدك/ : /choose your seat/i }).click();
    await page.waitForTimeout(700);
    await shot(page, `guest-map-${lang}-1280`);
    await ctx.close();
  }

  await browser.close();

  console.log("\n== Performance (production, fresh browser) ==");
  for (const r of perf) console.log(`${r.page.padEnd(20)} @${r.width}  DCL ${String(r.dclMs).padStart(5)}ms  load ${String(r.loadMs).padStart(5)}ms  total ${r.totalKb}KB`);
  console.log("\n== Notes ==");
  for (const n of notes) console.log(`  - ${n}`);
  if (failures.length) {
    console.log(`\n== Automated failures (${failures.length}) ==`);
    for (const f of failures) console.log(`  - ${f}`);
  } else {
    console.log("\nNo automated failures.");
  }
  console.log(`\nScreenshots: ${OUT}/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
