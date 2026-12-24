/**
 * Design42 S6 — feedback at point of action. Saved/failed used to
 * render only at page top; an organizer scrolled deep in a room on
 * a phone saw neither. Saved is now a fixed pill above the room
 * bar; the failure notice sticks under the header. Also pins the
 * S5 edge: the Needs-you #vip row reopens a manually closed hall
 * surface explicitly (hash alone fires no hashchange).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");

describe("S6 feedback where the organizer is", () => {
  it("saved feedback is a fixed pill above the room bar, role=status", () => {
    const states = read("src/components/dashboard/DashboardStates.tsx");
    const block = states.slice(states.indexOf("data-saved-feedback") - 400,
      states.indexOf("data-saved-feedback") + 400);
    expect(block).toContain('role="status"');
    expect(block).toContain("fixed bottom-24");
    expect(block).toContain("pointer-events-none");
  });

  it("failure notice sticks while scrolled in a room", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain('className="sticky top-2 z-40"');
    expect(dash.indexOf("sticky top-2")).toBeLessThan(dash.indexOf("<ErrorNotice"));
  });

  it("needs-you #vip row reopens the hall surface explicitly", () => {
    const inbox = read("src/components/dashboard/ExceptionInbox.tsx");
    expect(inbox).toContain('import { openHall } from "./hall-surface"');
    expect(inbox).toContain('row.key === "vip" ? () => openHall(eventId, "vip")');
  });
});
