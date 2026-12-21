/**
 * Transform4 independent-review defects 1+2.
 * 1: the event page must not ship picker venues (layoutJson /
 *    features / photo dataURL) in the unauthenticated RSC payload.
 *    Picker options cross only via the host-authenticated event
 *    GET, only when the Night/optional settings ask for them,
 *    stripped to id+name.
 * 2: legacy anchors resolve to REAL element ids, unknown
 *    settings anchors land Home, and scrolling retries (bounded)
 *    until the lazily-loaded room form actually renders the field.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  resolveSettingsAnchor,
  roomForSettingsHash,
} from "@/components/settings/settingsGroups";
import { placeForHash } from "@/components/dashboard/dashboardPlaces";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("review defect 1: no venue payload in the event page", () => {
  it("page loads no venues and passes none to Dashboard", () => {
    const page = read("src/app/events/[id]/page.tsx");
    expect(page).not.toContain("listBuiltInVenues");
    expect(page).not.toContain("getVenue");
    expect(page).not.toContain("venues=");
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).not.toContain("venues");
    const host = read("src/components/dashboard/RoomSettings.tsx");
    expect(host).not.toContain("venues");
  });

  it("picker options come from the host GET, Night-only, id+name only", () => {
    const route = read("src/app/api/events/[id]/route.ts");
    expect(route).toContain("pickerVenues");
    expect(route).toContain('searchParams.get("picker")');
    // Stripped at the source: no layout/features/photo crosses.
    expect(route).toContain("({ id: v.id, name: v.name })");
    const form = read("src/components/SettingsForm.tsx");
    expect(form).toContain('room === "night" ? "?picker=1" : ""');
    expect(form).toContain("pickerVenues");
    // Own venue is the one the host GET already returns.
    expect(form).toContain("data.venue");
  });
});

describe("review defect 2: legacy anchors land on real ids", () => {
  it("pin / group-access / door-link resolve to the real night-pin", () => {
    for (const hash of ["#settings-pin", "#settings-group-access", "#settings-door-link"]) {
      expect(resolveSettingsAnchor(hash)).toBe("night-pin");
      expect(roomForSettingsHash(hash)).toBe("night");
      expect(placeForHash(hash)).toBe("night");
    }
  });

  it("group anchors resolve to the first field of their old group", () => {
    expect(resolveSettingsAnchor("#settings-group-event")).toBe("settings-name");
    expect(resolveSettingsAnchor("#settings-group-guests")).toBe("settings-deadline");
    expect(resolveSettingsAnchor("#settings-group-door")).toBe("settings-door");
    expect(placeForHash("#settings-group-event")).toBe("home");
    expect(placeForHash("#settings-group-guests")).toBe("guests");
    expect(placeForHash("#settings-group-door")).toBe("night");
  });

  it("known fields pass through; unknown settings anchors land Home", () => {
    expect(resolveSettingsAnchor("#settings-venue")).toBe("settings-venue");
    expect(resolveSettingsAnchor("#settings-wedding-film")).toBe("settings-wedding-film");
    expect(resolveSettingsAnchor("#settings-nope")).toBe("place-home");
    expect(resolveSettingsAnchor("#settings-group-nope")).toBe("place-home");
    expect(resolveSettingsAnchor("")).toBe("place-home");
    expect(placeForHash("#settings-nope")).toBe("home");
    // Non-settings unknown hashes never yank the host Home.
    expect(placeForHash("#editor-preview")).toBeNull();
  });

  it("scroll retries bounded until the lazy form renders the field", () => {
    const helper = read("src/components/settings/anchorScroll.ts");
    expect(helper).toContain("MAX_ATTEMPTS");
    expect(helper).toContain("scrollIntoView");
    const place = read("src/components/dashboard/DashboardPlace.tsx");
    expect(place).toContain("scrollToAnchorWhenReady");
    expect(place).toContain("resolveSettingsAnchor");
    const redirect = read("src/components/settings/SettingsLegacyRedirect.tsx");
    expect(redirect).toContain("resolveSettingsAnchor");
    const host = read("src/components/dashboard/RoomSettings.tsx");
    expect(host).toContain("scrollToAnchorWhenReady");
  });

  it("WeddingFilm names tap restores focus in Home", () => {
    const film = read("src/components/settings/WeddingFilmSection.tsx");
    expect(film).toContain("scrollToAnchorWhenReady");
    expect(film).toContain("focus: true");
  });
});

describe("approvals fetch only inside Guests", () => {
  it("queue fetches only while Guests is active; form only in Guests room", () => {
    const queue = read("src/components/dashboard/ApprovalQueue.tsx");
    expect(queue).toContain("active");
    expect(queue).toContain("if (!active) return;");
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain('active={place.active === "guests"}');
    const form = read("src/components/SettingsForm.tsx");
    expect(form).toContain('room === "guests"');
  });
});
