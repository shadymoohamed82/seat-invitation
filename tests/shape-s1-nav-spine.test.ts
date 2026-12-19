import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  activeSpineId,
  spineDestinations,
  spineReachability,
} from "@/components/nav-spine-model";

const read = (p: string) => readFileSync(p, "utf8");

describe("shape S1 nav spine", () => {
  it("spine is Today / My occasions / Create / More for a couple — no ghost Places tab", () => {
    expect(spineDestinations("personal").map((d) => d.id)).toEqual([
      "today", "occasions", "create", "more",
    ]);
  });

  it("business spine adds Places & people between Create and More", () => {
    expect(spineDestinations("business").map((d) => d.id)).toEqual([
      "today", "occasions", "create", "places", "more",
    ]);
  });

  it("templates leaves the top nav: it lives inside Create, studio beside it", () => {
    const create = spineDestinations("business").find((d) => d.id === "create");
    expect(create?.href).toBeUndefined();
    expect(create?.menu?.map((m) => m.href)).toEqual([
      "/studio", "/events/new", "/templates",
    ]);
    for (const d of spineDestinations("business")) {
      expect(d.href).not.toBe("/templates");
    }
  });

  it("prepared room and integrations are two taps away, inside More (S6)", () => {
    const more = spineDestinations("personal").find((d) => d.id === "more");
    expect(more?.menu?.map((m) => m.href)).toContain("/prepared");
    expect(more?.menu?.map((m) => m.href)).toContain("/settings/integrations");
    expect(more?.menu?.map((m) => m.href)).not.toContain("/agent");
  });

  it("every signed-in route is reachable in at most two taps", () => {
    const reach = spineReachability("business");
    for (const route of [
      "/home", "/home#events", "/studio", "/events/new", "/templates",
      "/prepared", "/settings/integrations", "/team", "/home#my-halls",
      "/home#home-templates", "/help", "/privacy", "/home/profile",
    ]) {
      expect(reach.get(route), route).toBeLessThanOrEqual(2);
    }
    // A couple reaches everything except the business-only rooms.
    const personal = spineReachability("personal");
    expect(personal.get("/studio")).toBeLessThanOrEqual(2);
    expect(personal.get("/prepared")).toBeLessThanOrEqual(2);
    expect(personal.has("/team")).toBe(false);
  });

  it("where-am-I: active destination follows route and hash", () => {
    expect(activeSpineId("/home", "")).toBe("today");
    expect(activeSpineId("/home", "#events")).toBe("occasions");
    expect(activeSpineId("/studio", "")).toBe("create");
    expect(activeSpineId("/templates", "")).toBe("create");
    expect(activeSpineId("/events/new", "")).toBe("create");
    expect(activeSpineId("/team", "")).toBe("places");
    expect(activeSpineId("/halls/new", "")).toBe("places");
    expect(activeSpineId("/agent", "")).toBe("more");
    expect(activeSpineId("/automation", "")).toBe("more");
    expect(activeSpineId("/help", "")).toBe("more");
    expect(activeSpineId("/home/profile", "")).toBe("more");
    expect(activeSpineId("/events/abc", "")).toBeNull();
  });

  it("guest and door surfaces never mount the spine", () => {
    for (const p of [
      "src/app/door/page.tsx", "src/app/checkin/page.tsx",
      "src/app/invite/page.tsx", "src/app/invite/recover/page.tsx",
    ]) {
      expect(read(p), p).not.toContain("NavSpine");
      expect(read(p), p).not.toContain("HostHeader");
    }
  });

  it("studio mounts the spine (it was an orphan with no header)", () => {
    expect(read("src/app/studio/page.tsx")).toContain("NavSpine");
  });

  it("new spine copy is language-pure", () => {
    const model = read("src/components/nav-spine-model.ts");
    const en = model.match(/en: \{([\s\S]*?)\n  \},/)?.[1] ?? "";
    const ar = model.match(/ar: \{([\s\S]*?)\n  \},/)?.[1] ?? "";
    expect(en).not.toMatch(/[؀-ۿ]/);
    expect(ar.replace(/"[^"]*"/g, (s) => s)).not.toMatch(/"[A-Za-z][A-Za-z ]*"/);
  });
});
