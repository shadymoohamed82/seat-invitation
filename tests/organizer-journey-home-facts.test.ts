/**
 * Organizer journey defects (2026-12-22): Home carried no
 * operational fact line (counts buried in Guests), GuestsSummary
 * counted unapproved general-link parties as confirmed, and a
 * settings save succeeded silently. People carry units; waiting
 * approval is named, never folded into confirmed (both RSVP
 * paths honest — instant vs queue stays Shady's decision).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import { homeFactLine } from "@/components/dashboard/dashboardPlaces";
import { guestsSummaryCounts } from "@/components/guests/GuestsSummary";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");
const stats = { invited: 128, confirmed: 86, pending: 30, declined: 12, arrived: 0, pendingApproval: 0 };

describe("home fact line", () => {
  it("EN: confirmed/awaiting people with units, one line", () => {
    const line = homeFactLine(stats, en);
    expect(line).toContain("86 people confirmed");
    expect(line).toContain("30 people haven't replied");
  });
  it("AR: Arabic only, same facts", () => {
    const line = homeFactLine(stats, ar);
    expect(line).toContain("86");
    expect(line).not.toMatch(/[A-Za-z]/);
  });
  it("waiting approval counted once — in Needs-you, not repeated in the fact line", () => {
    // Design40 S1 counts-once: approval is a Needs-you row; the
    // fact line must neither fold it into confirmed nor repeat it.
    expect(homeFactLine({ ...stats, pendingApproval: 5 }, en))
      .not.toContain("waiting for your approval");
    expect(homeFactLine({ ...stats, pendingApproval: 5 }, en))
      .toContain("86 people confirmed");
  });
  it("zero guests: honest start, no fake zeros wall", () => {
    const line = homeFactLine({ invited: 0, confirmed: 0, pending: 0, declined: 0, arrived: 0, pendingApproval: 0 }, en);
    expect(line).toMatch(/add guests|share/i);
    expect(line).not.toContain("0 people confirmed");
  });
  it("arrived shown only once arrivals exist (night)", () => {
    expect(homeFactLine(stats, en)).not.toContain("arrived");
    expect(homeFactLine({ ...stats, arrived: 40 }, en)).toContain("40 people arrived");
  });
  it("Dashboard renders it on Home", () => {
    // Product41 stronger chain: Dashboard delegates Home to
    // CommandSide with real stats; CommandSide renders the fact
    // line (counts once — never duplicated in the composer).
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("<CommandCounters stats={stats}");
    const side = dash;
    expect(side).toContain("data-home-fact-line");
    expect(side).toContain("homeFactLine(stats, dict)");
  });
});

describe("guests summary counts", () => {
  const g = (status: string, partySize: number, approved: boolean) =>
    ({ status, partySize, approved }) as never;
  it("unapproved confirmed party is waiting approval, not confirmed", () => {
    const c = guestsSummaryCounts([g("CONFIRMED", 4, true), g("CONFIRMED", 2, false), g("INVITED", 3, true)]);
    expect(c).toEqual({ confirmed: 4, waiting: 3, declined: 0, invitations: 2, waitingApproval: 2 });
  });
});

describe("saved feedback", () => {
  it("patchSettings records success; Dashboard announces it", () => {
    expect(read("src/components/dashboard/useDashboard.ts")).toContain("savedAt");
    expect(read("src/components/Dashboard.tsx")).toContain("SavedFeedback");
    const states = read("src/components/dashboard/DashboardStates.tsx");
    expect(states).toContain("data-saved-feedback");
    expect(states).toContain('role="status"');
  });
});
