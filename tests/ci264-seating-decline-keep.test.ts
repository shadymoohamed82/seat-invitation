/**
 * CI264 — composer size fixed by extraction, decline change-of-mind
 * context, account-keep offer on the secret-link handover.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");

describe("CI264 composer extraction", () => {
  it("composer delegates seating sections and stays thin", () => {
    const composer = read("src/components/Dashboard.tsx");
    expect(composer.split("\n").length).toBeLessThanOrEqual(265);
    expect(composer).toContain("SeatingSections");
    for (const gone of ["VipAssign", "BulkSeating", "SwapSection", "SeatingRulesPanel", "SuggestionsSection"]) {
      expect(composer).not.toContain(`from "./dashboard/${gone}"`);
    }
    const seating = read("src/components/dashboard/SeatingSections.tsx");
    for (const name of ["VipAssign", "BulkSeating", "SwapSection", "SeatingRulesPanel", "SuggestionsSection", "vipNeedsSeating"]) {
      expect(seating).toContain(name);
    }
  });
});

describe("decline change-of-mind", () => {
  it("declined screen names the event and the way back", () => {
    const screens = read("src/components/invite/StatusScreens.tsx");
    expect(screens).toContain("declinedChangeMindWhat");
    expect(screens).toContain("event.name");
    expect(screens).toContain("onRejoin");
    const flow = read("src/components/InviteFlow.tsx");
    const declined = flow.slice(flow.indexOf("<DeclinedScreen"), flow.indexOf("/>", flow.indexOf("<DeclinedScreen")));
    expect(declined).toContain("event={event}");
    expect(en.declinedChangeMindWhat).toContain("link still works");
    expect(ar.declinedChangeMindWhat).toContain("لسه شغال");
  });
});

describe("account-keep offer", () => {
  it("secret-link handover offers the account, account-born does not need it", () => {
    const panel = read("src/components/new-event/CreatedPanel.tsx");
    expect(panel).toContain('data-testid="created-account-keep"');
    expect(panel).toContain('href="/home#signin"');
    expect(panel).toContain("handoverKeepWhat");
    // The offer is gated on the legacy host-link handover.
    const offerAt = panel.indexOf("created-account-keep");
    expect(panel.lastIndexOf("{created.hostLink && (", offerAt)).toBeGreaterThan(-1);
    expect(en.handoverKeepWhat).toContain("no link to lose");
    expect(ar.handoverKeepTitle).toContain("حسابك");
  });
});
