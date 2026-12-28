/**
 * Automated WCAG gate — axe-core through Playwright (awesome-lists
 * card 2026-12-22; @axe-core/playwright + axe-core, MPL-2.0,
 * devDependencies only, zero runtime dependency).
 *
 * WHY THIS EXISTS BESIDE LIGHTHOUSE: the CI lighthouse job already
 * runs the axe engine on 3 public URLs at desktop preset with an
 * accessibility >= 0.90 score gate. A score gate tolerates real
 * violations (0.90 is not zero), desktop misses the phone layout
 * our guests actually use, and Lighthouse cannot scan the guest
 * invitation behind a token, the door, or the organizer room.
 * This spec is the zero-violations gate on the core surfaces
 * (landing/templates/pricing/studio/guest/door/organizer)
 * at 390px, EN + AR. It complements, never
 * replaces, the lighthouse job.
 *
 * SCOPE — WCAG 2.0/2.1 A + AA tags only. Deliberately NOT in
 * scope yet, named so nobody mistakes silence for coverage:
 * - wcag22aa (target-size etc.): real mobile concern, deferred to
 *   its own card so this gate lands green without a redesign.
 * - best-practice rules (landmark/region/heading-order): advisory,
 *   not WCAG; enabling them here would drown real A/AA failures.
 * No rule is disabled. If a future surface needs an exclusion, it
 * must be selector-scoped via .exclude() with the justification
 * written at the call site AND in CHANGELOG — never disableRules()
 * to go green.
 *
 * FAIL-FIRST PROOF: the seeded-violation test below feeds axe a
 * page built in-memory (page.setContent — never shipped in any
 * product page) carrying image-alt, button-name, label and
 * color-contrast violations, and asserts the gate DETECTS all
 * four. If axe wiring ever breaks silently (empty scan, wrong
 * tags), that test goes red. The same scan asserted as
 * zero-violations was run red during this card's preparation and
 * the output recorded in the round report.
 *
 * RUN (scratch server only — never live; global setup creates and
 * teardown deletes one baseline event+guest on the scratch DB):
 *   DATABASE_PATH=$TMPDIR/screens.db npm run db:seed-demo
 *   DATABASE_PATH=$TMPDIR/screens.db npm run start
 *   BASE_URL=http://localhost:3000 npm run test:a11y
 * Manual-local gate, NOT CI-wired yet: the screens-job step is
 * held back (push credential lacks workflow permission, 403 on
 * .github/workflows/ci.yml) and lands only with a
 * workflow-scoped push. Run beside verify:screens locally.
 */
import { test, expect, type Browser, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

type Lang = "en" | "ar";

async function scanPage(
  browser: Browser,
  lang: Lang,
  theme: "light" | "dark" = "light",
  sessionCookieHeader?: string,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  await context.addCookies([
    { name: "seat-invitation-lang", value: lang, url: BASE },
    // Organizer room is account-based: ?host= alone lands on the
    // private gate (proven by screenshot REC-6E), so the owning
    // account's session cookies from global setup ride along.
    ...(sessionCookieHeader
      ? sessionCookieHeader
          .split(";")
          .map((part) => part.trim())
          .filter(Boolean)
          .map((part) => {
            const eq = part.indexOf("=");
            return { name: part.slice(0, eq), value: part.slice(eq + 1), url: BASE };
          })
      : []),
  ]);
  if (theme === "dark") {
    await context.addInitScript(() => {
      try {
        window.localStorage.setItem("theme", "dark");
      } catch {
        /* private mode — the page still renders, just light */
      }
    });
  }
  const page = await context.newPage();
  return { page, close: () => context.close() };
}

async function expectNoViolations(page: Page, url: string) {
  await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
  // Final-state colours only: a mid-fade frame would report
  // contrast the guest never actually reads (same rule as the
  // screenshot baselines).
  await page.addStyleTag({
    content: "*{animation:none!important;transition:none!important}",
  });
  await page.evaluate(() => document.fonts.ready);
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = results.violations
    .map(
      (v) =>
        `${v.id} (${v.impact ?? "n/a"}): ${v.help} — ${v.nodes.length} node(s), e.g. ${v.nodes[0]?.target.join(" ")}`,
    )
    .join("\n");
  expect(results.violations, `axe violations on ${url}:\n${summary}`).toEqual(
    [],
  );
}

test("seeded violations are detected (fail-first gate proof)", async ({
  browser,
}) => {
  const { page, close } = await scanPage(browser, "en");
  try {
    await page.setContent(`<!doctype html><html lang="en"><head>
      <title>seeded</title></head><body><main>
      <img src="x.png">
      <button></button>
      <input type="text">
      <p style="color:#aaaaaa;background:#ffffff">low contrast</p>
      </main></body></html>`);
    const results = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .analyze();
    const ids = results.violations.map((v) => v.id);
    for (const rule of ["image-alt", "button-name", "label", "color-contrast"]) {
      expect(ids, `seeded ${rule} must be detected`).toContain(rule);
    }
  } finally {
    await close();
  }
});

// Core public surfaces, EN + AR at 390px. Landing uses the public
// /en + /ar URLs; the rest take language from the cookie, exactly
// as a guest's phone carries it.
const SURFACES: { name: string; path: (lang: Lang) => string }[] = [
  { name: "landing", path: (lang) => `/${lang}` },
  { name: "templates", path: () => "/templates" },
  { name: "pricing", path: () => "/pricing" },
  { name: "studio", path: () => "/studio" },
];

for (const surface of SURFACES) {
  for (const lang of ["en", "ar"] as const) {
    test(`axe ${surface.name} ${lang} 390`, async ({ browser }) => {
      const { page, close } = await scanPage(browser, lang);
      try {
        await expectNoViolations(page, `${BASE}${surface.path(lang)}`);
      } finally {
        await close();
      }
    });
  }
}

// Dark tokens are a different contrast surface; landing is the
// money screen, so it carries the dark proof for both languages.
for (const lang of ["en", "ar"] as const) {
  test(`axe landing ${lang} 390 dark`, async ({ browser }) => {
    const { page, close } = await scanPage(browser, lang, "dark");
    try {
      await expectNoViolations(page, `${BASE}/${lang}`);
    } finally {
      await close();
    }
  });
}

// The guest invitation behind a token — the surface Lighthouse
// cannot reach. Token comes from global setup (scratch DB only,
// deleted by teardown); never a live guest link.
for (const lang of ["en", "ar"] as const) {
  test(`axe guest-invite ${lang} 390`, async ({ browser }) => {
    const token = process.env.BASELINE_GUEST_TOKEN;
    if (!token) {
      throw new Error(
        "BASELINE_GUEST_TOKEN missing — global setup did not run; refusing to scan a guessed invite URL.",
      );
    }
    const { page, close } = await scanPage(browser, lang);
    try {
      await expectNoViolations(page, `${BASE}/invite/${token}`);
    } finally {
      await close();
    }
  });
}

// Door + organizer (REC-6E): the night surfaces were the axe gap —
// landing/studio/guest were gated, the door team and organizer
// rooms were not. Same baseline event from global setup (scratch
// DB only, deleted by teardown), same URLs as money-screens.spec.ts.
for (const lang of ["en", "ar"] as const) {
  test(`axe door ${lang} 390`, async ({ browser }) => {
    const doorLink = process.env.BASELINE_DOOR_LINK;
    if (!doorLink) {
      throw new Error(
        "BASELINE_DOOR_LINK missing — global setup did not run; refusing to scan the door-link gate and call it the door.",
      );
    }
    const { page, close } = await scanPage(browser, lang);
    try {
      await page.goto(doorLink, { waitUntil: "networkidle", timeout: 30_000 });
      const body = await page.evaluate(() => document.body.innerText);
      expect(body).not.toContain("This door needs its door link");
      expect(body).not.toContain("الباب ده محتاج رابط الباب");
      await expectNoViolations(page, doorLink);
    } finally {
      await close();
    }
  });

  test(`axe organizer ${lang} 390`, async ({ browser }) => {
    const eventId = process.env.BASELINE_EVENT_ID;
    const hostSecret = process.env.BASELINE_HOST_SECRET;
    const sessionCookie = process.env.BASELINE_COOKIE;
    if (!eventId || !hostSecret || !sessionCookie) {
      throw new Error(
        "BASELINE_EVENT_ID/BASELINE_HOST_SECRET/BASELINE_COOKIE missing — global setup did not run; refusing to scan a guessed organizer URL.",
      );
    }
    const { page, close } = await scanPage(browser, lang, "light", sessionCookie);
    try {
      const url = `${BASE}/events/${eventId}?host=${hostSecret}`;
      await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
      const body = await page.evaluate(() => document.body.innerText);
      // Scanning the private gate and calling it the organizer
      // room would be a false gate — fail loudly instead.
      expect(body).not.toContain("This dashboard is private");
      expect(body).not.toContain("دي لوحة المضيف");
      await expectNoViolations(page, url);
    } finally {
      await close();
    }
  });
}
