/**
 * WorldClass39 lane B — organizer/account/team/admin, mobile-first.
 * Self-rejection pass against the Dec-31 gate: overflow work must
 * be reachable in place (never a link to a room that does not hold
 * it), internal codes never reach the organizer, invalid input
 * names its reason, touch targets ≥44px, fields ≥16px (no iOS
 * focus-zoom), Enter submits, and independent loads run in
 * parallel. Budgets: needs-you overflow = 1 tap in place (was:
 * leave the room and hunt); team create/invite = Enter or 1 tap.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");
const inbox = read("src/components/dashboard/ExceptionInbox.tsx");
const homeNeeds = read("src/app/home/HomeNeedsYou.tsx");
const links = read("src/components/dashboard/LinksPanel.tsx");
const guestList = read("src/components/guests/GuestListSection.tsx");
const manager = read("src/components/GuestManager.tsx");
const team = read("src/app/team/TeamPanel.tsx");
const accountData = read("src/app/home/profile/AccountDataPanel.tsx");
const credential = read("src/components/dashboard/DoorCredentialPanel.tsx");
const dash = read("src/components/Dashboard.tsx");
const homePage = read("src/app/home/page.tsx");
const hero = read("src/app/home/TodayHero.tsx");
const filterBar = read("src/components/guests/GuestFilterBar.tsx");

describe("needs-you overflow is reachable in place", () => {
  it("event Today expands hidden rows/names instead of linking away", () => {
    expect(inbox).toContain("data-needs-show-more");
    expect(inbox).not.toContain("MAX_NAMES");
    expect(inbox).not.toMatch(/needsYouMore[\s\S]{0,200}#place-guests/);
  });
  it("account home expands hidden needs instead of linking to #events", () => {
    expect(homeNeeds).toContain("<details");
    expect(homeNeeds).not.toContain('href="#events"');
    expect(en.homeNeedsMore).not.toContain("open the occasion");
  });
  it("hero primary names the occasion it acts on when it is not the next one", () => {
    expect(hero).toContain("data-today-step-event");
  });
});

describe("invitation room honesty", () => {
  it("resend method is organizer copy, never the raw internal code", () => {
    expect(links).not.toContain("{r.method}");
    expect(links).toContain("resendByEntryCode");
    expect(links).toContain("resendByPhone");
    expect(links).not.toContain("resends.slice(0, 5)");
  });
  it("seat cap refusal names its reason and the field is phone-sized", () => {
    expect(links).toContain("seatCapInvalid");
    expect(links).toContain("aria-invalid");
    expect(links).toMatch(/min-h-11[^"]*text-base|text-base[^"]*min-h-11/);
  });
});

describe("guest list mobile truth", () => {
  it("door breakdown counts the whole night, not the filtered view", () => {
    expect(guestList).toContain("doorBreakdownGuests");
    expect(manager).toContain("doorBreakdownGuests={guests}");
  });
  it("row name/phone fields are 44px/16px, phone cannot go stale, sample phone is not editable", () => {
    expect(guestList).not.toContain('className="w-44 rounded-lg border bg-[var(--chrome-surface)] px-2 py-1 text-xs"');
    expect(guestList).not.toContain('className="w-40 rounded-lg border bg-[var(--chrome-surface)] px-2 py-1 text-xs"');
    expect(guestList).toContain("key={g.phone ?? \"\"}");
    expect(guestList).toMatch(/!g\.isSample && \([\s\S]{0,400}phoneLabel/);
  });
  it("selection checkbox has a 44px hit area; empty CSV is absent, not a dead disabled", () => {
    expect(guestList).toContain("min-h-11 min-w-11");
    expect(guestList).not.toContain("disabled={totalGuests === 0}");
  });
  it("search field is 16px so a phone does not zoom on focus", () => {
    expect(filterBar).toMatch(/type="search"[\s\S]{0,400}text-base/);
  });
});

describe("team control speed and labels", () => {
  it("create/invite/rename submit on Enter (real forms)", () => {
    expect(team.match(/<form/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });
  it("invalid invite email is refused in place with a named reason", () => {
    expect(team).toContain("teamInviteEmailInvalid");
    expect(team).toContain("aria-invalid");
  });
  it("role selects name whose role they set", () => {
    expect(team).toContain("teamRoleLabel");
    expect(team).not.toContain("aria-label={dict.teamMembers}");
    expect(team).not.toContain("aria-label={dict.teamInviteTitle}");
  });
});

describe("account data copy purity", () => {
  it("no hardcoded bilingual ternaries, no raw blocker codes", () => {
    expect(accountData).not.toMatch(/lang === "ar" \? "/);
    expect(accountData).not.toContain("?? b.code");
    expect(accountData).toContain("accountDataBlockerUnknown");
  });
});

describe("night credential honesty", () => {
  it("clear-PIN exists only when a PIN is set; recreating a shown link arms first", () => {
    expect(credential).toContain("pinSet");
    expect(dash).toContain("pinSet={doorPinSetOf(event)}");
    expect(credential).toContain("rotateArmed");
  });
  it("PIN field is 44px/16px", () => {
    expect(credential).toMatch(/min-h-11[^"]*text-base|text-base[^"]*min-h-11/);
  });
});

describe("control speed: independent loads in parallel", () => {
  it("signed-in home loads its independent parts with Promise.all", () => {
    expect(homePage).toContain("Promise.all([");
    expect(homePage).not.toContain("const templates = await getHomeTemplates(accountId);");
  });
});

describe("new copy exists in both languages, pure", () => {
  it("lane B keys", () => {
    for (const k of [
      "needsShowMoreHere", "resendByEntryCode", "resendByPhone",
      "seatCapInvalid", "teamInviteEmailInvalid", "teamRoleLabel",
      "accountDataPasswordHint", "accountDataErasureHint",
      "accountDataBlockerUnknown",
    ] as const) {
      expect(en[k], k).toBeTruthy();
      expect(ar[k], k).toBeTruthy();
      expect(en[k]).not.toMatch(/[؀-ۿ]/);
      expect(ar[k].replace(/\{[^}]+\}/g, "")).not.toMatch(/[A-Za-z]{2,}/);
    }
  });
});
