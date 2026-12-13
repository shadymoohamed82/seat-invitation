/**
 * Playwright screenshot baselines for the MONEY screens (open-source
 * guide §5.1, takeaway 4): home hero, invitation, hall map, door,
 * dashboard headline, check-in — EN + AR, 390 + 1280, light + dark
 * (48 baselines). One runner, one baseline set: no second visual
 * tool lives in this repo.
 *
 * WHAT IS BASELINED (element screenshots — the component that
 * regresses, not whole pages that churn on every copy change):
 * - home-hero: the demo invitation card on / (`section.night-curtain`)
 * - invitation: the guest invitation on /invite/[token] (same element)
 * - hall-map: the dashboard live hall map (`section.card-live` holding
 *   the seat map — the "See the hall in 3D" pill + legend + twin)
 * - door: the door page main (/door?event=…)
 * - dashboard-headline: the state-aware night headline h2
 *   ("The night begins in 92 days" — see the date rule below)
 * - check-in: the check-in page main (/checkin?event=…)
 *
 * DETERMINISM — why these baselines do not go stale overnight:
 * - The baseline event is created fresh by global setup
 *   (tests/visual/global-setup.ts) with its date at today + 92 days,
 *   19:00, and deleted by global teardown. The headline counts whole
 *   days from start-of-day, so it reads "92 days" at any hour of any
 *   day. The home hero uses the seeded demo (fixed date 2027-03-12),
 *   so its big numeral never moves. Setup lives in global setup
 *   because a FAILED test restarts the worker and re-runs
 *   beforeAll/afterAll — per-test hooks created a new event per
 *   failure until the 10/min import bucket 429'd (runs 1–5).
 * - The hall is empty (0 guests, 0 bookings): no live pulses, no
 *   counts that move, no QR card on the invitation (the guest has not
 *   confirmed yet — the QR only exists after confirm, and its pixels
 *   would differ on every run because the guest token is random).
 * - CSS animations are disabled for every screenshot (the seal-draw
 *   and live-pulse animations would otherwise make the capture
 *   timing-dependent), the caret is hidden, and each shot waits for
 *   document.fonts.ready so the self-hosted fonts are actually
 *   painted.
 *
 * MASKING: nothing is masked in this set — every masked element
 * would be a blind spot, and the two date-dependent spots (the
 * headline number, the event date line) are made stable by the
 * seeding rule above instead of hidden. If a future screen grows a
 * clock, a count or a QR, mask THAT locator and say so in the
 * commit message — do not mask a whole screen to make it pass.
 *
 * RUN (scratch server only — never live):
 *   DATABASE_PATH=$TMPDIR/screens.db npm run start   # :3000 or :3100
 *   BASE_URL=http://localhost:3100 npx playwright test
 * First run writes the baselines; later runs diff against them.
 * The server must already be running with the demo seeded
 * (`npm run db:seed-demo`); the spec fails fast with a clear error
 * when BASE_URL does not answer.
 */
import { test, expect, type Browser, type Page } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const DEMO_ID = "demo-meridian-labs-annual-dinner";
/** Headline reads "The night begins in 92 days" on every run (see header). */
const DAYS_AHEAD = 92;

const LANGS = ["en", "ar"] as const;
const THEMES = ["light", "dark"] as const;
const WIDTHS = [390, 1280] as const;

type Lang = (typeof LANGS)[number];
type Theme = (typeof THEMES)[number];

/**
 * Baseline state arrives from global setup (tests/visual/global-setup.ts)
 * via process.env — workers are forked after global setup, so the
 * variables are visible here. This beforeAll only READS them: it runs
 * again after every failed test (worker restart), so it must never
 * create anything — one create per run happens in global setup.
 */
function baseline(): { eventId: string; hostSecret: string; token: string } {
  const eventId = process.env.BASELINE_EVENT_ID;
  const hostSecret = process.env.BASELINE_HOST_SECRET;
  const token = process.env.BASELINE_GUEST_TOKEN;
  if (!eventId || !hostSecret || !token) {
    throw new Error(
      "visual baselines: global setup did not provide a baseline event (BASELINE_EVENT_ID / BASELINE_HOST_SECRET / BASELINE_GUEST_TOKEN missing) — env propagation from global setup is broken on this Playwright version; see tests/visual/global-setup.ts.",
    );
  }
  return { eventId, hostSecret, token };
}

test.beforeAll(() => {
  // Fail fast when global setup did not run (e.g. the spec was
  // invoked without the config's globalSetup): every test would
  // otherwise fail one by one on the same missing state.
  baseline();
});

async function screenPage(
  browser: Browser,
  lang: Lang,
  theme: Theme,
  width: number,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({
    viewport: { width, height: width === 390 ? 844 : 900 },
  });
  await context.addCookies([
    { name: "seat-invitation-lang", value: lang, url: BASE },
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
  return {
    page,
    close: () => context.close(),
  };
}

async function ready(page: Page, url: string, locator: string) {
  await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
  await page.locator(locator).first().waitFor({ state: "visible", timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
}

function shotName(
  screen: string,
  lang: Lang,
  theme: Theme,
  width: number,
): string {
  return `${screen}-${lang}-${theme}-${width}.png`;
}

type ScreenDef = {
  screen: string;
  url: () => string;
  locator: string;
};

const SCREENS: ScreenDef[] = [
  { screen: "home-hero", url: () => "/", locator: "section[data-live-demo-artefact]" },
  {
    screen: "invitation",
    url: () => `/invite/${baseline().token}`,
    locator: "section.night-curtain",
  },
  {
    screen: "hall-map",
    url: () => `/events/${baseline().eventId}?host=${baseline().hostSecret}`,
    locator: "section.card-live:has([data-table])",
  },
  {
    screen: "door",
    url: () => `/door?event=${baseline().eventId}`,
    locator: "main",
  },
  {
    // The D7 state-aware night headline ("The night begins in N
    // days") is the text-3xl h2 in StatsSection — the bare
    // h2.font-serif matches the "Needs you" strip title first (its
    // text-xl h2 sits above it), which is what the first baselines
    // wrongly captured. The text-3xl qualifier is the distinction.
    screen: "dashboard-headline",
    url: () => `/events/${baseline().eventId}?host=${baseline().hostSecret}`,
    locator: "h2.font-serif.text-3xl",
  },
  {
    screen: "check-in",
    url: () => `/checkin?event=${baseline().eventId}`,
    locator: "main",
  },
];

for (const lang of LANGS) {
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      for (const def of SCREENS) {
        test(`${def.screen} — ${lang} ${theme} ${width}`, async ({ browser }) => {
          const { page, close } = await screenPage(browser, lang, theme, width);
          try {
            await ready(page, def.url(), def.locator);
            await expect(page.locator(def.locator).first()).toHaveScreenshot(
              shotName(def.screen, lang, theme, width),
              { animations: "disabled", caret: "hide" },
            );
          } finally {
            await close();
          }
        });
      }
    }
  }
}
