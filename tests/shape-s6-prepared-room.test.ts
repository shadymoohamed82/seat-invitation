/**
 * Shape S6 — Prepared-for-you room (plan §1.5/§4.3/§6 S6).
 * Agent + automation are one room (Waiting / Watching / Done);
 * webhooks live in Settings -> Integrations; legacy doors redirect
 * into the room; no auto-send/publish/delete path in the room UI.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spineDestinations, activeSpineId, SPINE_COPY } from
  "@/components/nav-spine-model";
import { mascotSurface } from "@/lib/mascot-companion";
import { PREPARED_COPY } from "@/app/prepared/prepared-copy";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const exists = (p: string) => existsSync(join(process.cwd(), p));

describe("one room, three zones, in order", () => {
  it("room page gates on either system, teddy hosts, signed-out honest", () => {
    const page = read("src/app/prepared/page.tsx");
    expect(page).toContain("agentToolsEnabled()");
    expect(page).toContain("automationEnabled()");
    expect(page).toContain("notFound()");
    expect(page).toContain("verifySessionToken");
    expect(page).toContain("SeatMascot");
    expect(page).toContain("PreparedRoom");
  });

  it("zones render Waiting, then Watching, then Done", () => {
    const room = read("src/app/prepared/PreparedRoom.tsx");
    const waiting = room.indexOf('data-prepared-zone="waiting"');
    const watching = room.indexOf('data-prepared-zone="watching"');
    const done = room.indexOf('data-prepared-zone="done"');
    expect(waiting).toBeGreaterThan(-1);
    expect(watching).toBeGreaterThan(waiting);
    expect(done).toBeGreaterThan(watching);
    // Waiting holds exact-change approvals; Watching asks/rules;
    // Done reads history. One shared automation state, no stale zone.
    expect(room).toContain("ApprovalsPanel");
    expect(room).toContain("useAutomationOverview");
    expect(room).not.toContain("WebhookSection");
  });

  it("legacy doors redirect into the room, never dead ends", () => {
    expect(read("src/app/agent/page.tsx")).toContain('redirect("/prepared');
    expect(read("src/app/automation/page.tsx"))
      .toContain('redirect("/prepared');
    expect(read("src/app/agent/approvals/page.tsx"))
      .toContain('redirect("/prepared#waiting")');
  });

  it("inbound links point at the room directly", () => {
    for (const file of [
      "src/app/home/SmartStrip.tsx",
      "src/app/home/TodayHero.tsx",
      "src/app/agent/AgentEntryCard.tsx",
      "src/features/ai-assistant/index.tsx",
    ]) {
      expect(read(file), file).toContain("/prepared");
      expect(read(file), file).not.toMatch(/href="\/agent"|href="\/automation"|push\("\/agent"\)/);
    }
  });
});

describe("webhooks move to Settings -> Integrations", () => {
  it("developer corner exists, gated + signed-in honest", () => {
    const page = read("src/app/settings/integrations/page.tsx");
    expect(page).toContain("automationEnabled()");
    expect(page).toContain("verifySessionToken");
    expect(page).toContain("IntegrationsClient");
    const client = read("src/app/settings/integrations/IntegrationsClient.tsx");
    expect(client).toContain("WebhookSection");
    expect(client).toContain("useAutomationOverview");
  });

  it("no webhook UI remains in the room or automation sections", () => {
    expect(exists("src/app/automation/AutomationClient.tsx")).toBe(false);
    expect(read("src/app/automation/AutomationSections.tsx"))
      .not.toContain("WebhookSection");
    expect(exists("src/app/settings/integrations/WebhookSection.tsx"))
      .toBe(true);
  });
});

describe("nav: one door to the room, integrations quiet in More", () => {
  it("More lists Prepared + Integrations, not Assistant+Prepared", () => {
    for (const variant of ["personal", "business"] as const) {
      const more = spineDestinations(variant).find((d) => d.id === "more");
      const hrefs = more?.menu?.map((m) => m.href) ?? [];
      expect(hrefs).toContain("/prepared");
      expect(hrefs).toContain("/settings/integrations");
      expect(hrefs).not.toContain("/agent");
      expect(hrefs).not.toContain("/automation");
    }
    expect(activeSpineId("/prepared", "")).toBe("more");
    expect(activeSpineId("/settings/integrations", "")).toBe("more");
    expect(SPINE_COPY.en.integrations).toBeTruthy();
    expect(SPINE_COPY.ar.integrations).not.toMatch(/[A-Za-z]/);
  });
});

describe("teddy host rules + no auto anything", () => {
  it("companion present in room/settings, never guest/door/checkin", () => {
    expect(mascotSurface("/prepared")).toBe("companion");
    expect(mascotSurface("/settings/integrations")).toBe("companion");
    expect(mascotSurface("/invite/abc")).toBe("hidden");
    expect(mascotSurface("/door")).toBe("hidden");
    expect(mascotSurface("/checkin")).toBe("hidden");
  });

  it("room copy promises never-send/publish/delete, teddy unnamed", () => {
    const en = Object.values(PREPARED_COPY.en).join(" ").toLowerCase();
    expect(en).toContain("never sends");
    expect(en).toContain("never publishes");
    expect(en).toContain("never deletes");
    expect(en).not.toMatch(/his name is|teddy is called/);
    for (const text of Object.values(PREPARED_COPY.en)) {
      expect(text).not.toMatch(/[\u0600-\u06ff]/);
    }
    for (const text of Object.values(PREPARED_COPY.ar)) {
      expect(text.replace(/\{\w+\}/g, "")).not.toMatch(/[A-Za-z]/);
    }
  });

  it("room UI exposes no send/publish/delete action", () => {
    const room = read("src/app/prepared/PreparedRoom.tsx") +
      read("src/app/automation/AutomationSections.tsx");
    expect(room).not.toMatch(/action:\s*"(send|publish|delete)/);
    expect(room).not.toMatch(/method:\s*"DELETE"/);
  });
});
