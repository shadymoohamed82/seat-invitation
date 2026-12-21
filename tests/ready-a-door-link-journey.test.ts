/**
 * Ready-A stranger rehearsal — the door-link dead end.
 *
 * Following the product's own instructions stranded the door team:
 * the dashboard checklist shared the bare /door?event=… link, and
 * the bare-door picker dropped the #door= credential fragment when
 * the team pasted the host's real door link. Both landed on the
 * locked gate. These pins keep the one honest path: credential
 * preserved on paste, checklist teaches Settings creation and
 * shares nothing bare, locked gate offers a next step, and the
 * signed-in host's own events route to door-link creation.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseDoorLinkInputTarget } from "@/lib/shared/door-route";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("pasting the host's door link keeps its credential", () => {
  it("full credential link round-trips to the same door href", () => {
    const target = parseDoorLinkInputTarget(
      "https://seat-invitation.vercel.app/door?event=evt-123#door=abc_DEF-456",
    );
    expect(target).toEqual({
      eventId: "evt-123",
      credential: "abc_DEF-456",
      href: "/door?event=evt-123#door=abc_DEF-456",
    });
  });
  it("bare id and credential-less link parse honestly, credential null", () => {
    expect(parseDoorLinkInputTarget("evt-123")?.credential).toBeNull();
    expect(parseDoorLinkInputTarget("/door?event=evt-123")?.href).toBe(
      "/door?event=evt-123",
    );
  });
  it("junk still refuses instead of guessing a night", () => {
    expect(parseDoorLinkInputTarget("hello world")).toBeNull();
    expect(parseDoorLinkInputTarget("https://example.com/door#door=x")).toBeNull();
  });
  it("picker navigates to the credential-carrying target", () => {
    const picker = read("src/features/door/door-picker.tsx");
    expect(picker).toContain("parseDoorLinkInputTarget");
    expect(picker).toContain("window.location.assign(target.href)");
  });
});

describe("dashboard checklist teaches the link that actually opens", () => {
  const checklist = read("src/components/dashboard/DoorSetupChecklist.tsx");
  it("shares no bare door link (no copy/QR/WhatsApp of a locked door)", () => {
    expect(checklist).not.toContain("ShareLinkSheet");
    expect(checklist).not.toContain("buildShareLink");
    expect(checklist).not.toContain("/door?event=");
  });
  it("step one routes to door-link creation in Night", () => {
    expect(checklist).toContain("#night-pin"); // Transform4: real anchor, same room
    expect(en.doorSetupStep1).toMatch(/door link/i);
    expect(en.doorSetupSettingsLink).toMatch(/door link/i);
    expect(ar.doorSetupStep1).not.toMatch(/[A-Za-z]/);
    expect(ar.doorSetupSettingsLink).not.toMatch(/[A-Za-z]/);
  });
});

describe("no door dead ends", () => {
  it("locked gate offers the paste-your-link next step", () => {
    const shell = read("src/components/door/door-shell.tsx");
    expect(shell).toContain("doorLinkGateWhy");
    expect(shell).toContain('href="/door"');
    expect(shell).toContain("doorBareOpen");
  });
  it("signed-in host's own events go to door-link creation, explained", () => {
    const picker = read("src/features/door/door-picker.tsx");
    expect(picker).toContain("/settings#settings-door-link");
    expect(picker).toContain("doorBareOwnEventsWhat");
    expect(en.doorBareOwnEventsWhat.length).toBeGreaterThan(20);
    expect(ar.doorBareOwnEventsWhat).not.toMatch(/[A-Za-z]/);
  });
});
