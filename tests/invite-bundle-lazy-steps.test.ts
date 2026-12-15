/**
 * Bundle slice A pin — /invite/[token] first load (CI #241 over
 * the 190 kB budget in scripts/bundle-budgets.json).
 *
 * The invitation (ceremony seal / RSVP entry) is the only first
 * paint, so InviteScreen stays a static import; the later steps
 * (hall twin, confirm, entry card, change) and the GuestAsk AI
 * line must stay lazy next/dynamic chunks, or a confirmation-only
 * guest downloads the seat map and QR card their combination
 * does not have. The budget itself must not be raised to pass.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const read = (rel: string) => fs.readFileSync(path.resolve(rel), "utf8");

describe("invite first load stays lazy past the invitation", () => {
  const flow = read("src/components/InviteFlow.tsx");

  it("keeps InviteScreen static so the seal paints first", () => {
    expect(flow).toContain('import InviteScreen from "./invite/InviteScreen"');
  });

  it.each(["HallStep", "ConfirmStep", "EntryCard", "ChangeStep", "GuestAsk"])(
    "loads %s as a lazy chunk, never a static import",
    (name) => {
      const lazy = read("src/components/invite/lazy-steps.tsx");
      expect(lazy).toContain(`dynamic(() => import("./${name}")`);
      expect(flow).not.toContain(`import ${name} from "./invite/${name}"`);
    },
  );

  it("loads the hall moment (seat map) lazily in InviteScreen", () => {
    const screen = read("src/components/invite/InviteScreen.tsx");
    expect(screen).toContain('dynamic(() => import("./HallInviteMoment")');
    expect(screen).not.toContain('import HallInviteMoment from "./HallInviteMoment"');
    // The ceremony seal itself stays static: first paint, no chunk wait.
    expect(screen).toContain('import WeddingCeremony from "./WeddingCeremony"');
    expect(screen).toContain('import OccasionCeremony from "./OccasionCeremony"');
  });

  it("does not raise the invite budget to pass", () => {
    const budgets = JSON.parse(read("scripts/bundle-budgets.json")) as {
      routes: Array<{ route: string; budgetKb: number }>;
    };
    const invite = budgets.routes.find((r) => r.route === "/invite/[token]");
    expect(invite?.budgetKb).toBe(190);
  });
});
