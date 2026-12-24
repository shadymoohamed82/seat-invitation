/**
 * Shape S7 — Couple hub (plan §4.5/§6 S7): invitation/guests/hall/
 * share/prepared connected from one source; edit anywhere updates
 * invitation + share preview + guest view; guest view one tap,
 * working sample, no beacon/RSVP pollution; ghost absence per
 * combination; mascot absent from formal guest surface.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  coupleHubModel,
  sharePreview,
  HUB_COPY,
  type CoupleHubInput,
} from "@/lib/shared/couple-hub";
import { mascotSurface } from "@/lib/mascot-companion";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const exists = (p: string) => existsSync(join(process.cwd(), p));

const base: CoupleHubInput = {
  eventId: "11111111-1111-4111-8111-111111111111",
  eventName: "Layla & Omar",
  eventDate: "2027-06-18T19:00:00.000Z",
  eventType: "wedding",
  venueId: null,
  venueName: null,
  tableCount: 0,
  doorMode: "name-list",
  mealOptions: [],
  linkMode: "general",
  stats: { invited: 10, confirmed: 6, declined: 1, pending: 3, meals: {} },
  seatedPeople: 0,
  settingsHref: "/events/x/settings",
};

describe("hub parts follow data, ghosts absent", () => {
  it("confirmation-only: invitation/guests/share/prepared, no hall, no QR", () => {
    const m = coupleHubModel(base);
    expect(m.combination).toBe("confirmation-only");
    expect(m.parts.map((p) => p.id)).toEqual([
      "invitation", "guests", "share", "prepared",
    ]);
    expect(m.doorWords).toBe(false);
    expect(m.mealCounts).toEqual([]);
  });

  it("hall-view-no-QR: hall part is look-only, still no QR words", () => {
    const m = coupleHubModel({
      ...base, venueId: "v1", venueName: "Grand Hall", tableCount: 0,
    });
    expect(m.combination).toBe("hall-view-no-qr");
    const hall = m.parts.find((p) => p.id === "hall");
    expect(hall?.seating).toBe(false);
    expect(m.doorWords).toBe(false);
  });

  it("flagship: hall+seats+meals+QR, counts feed catering/hall", () => {
    const m = coupleHubModel({
      ...base, venueId: "v1", venueName: "Grand Hall", tableCount: 12,
      doorMode: "qr", mealOptions: ["Meat", "Vegan"], linkMode: "private",
      stats: { invited: 20, confirmed: 14, declined: 2, pending: 4,
        meals: { Meat: 10, Vegan: 4 } },
      seatedPeople: 14,
    });
    expect(m.combination).toBe("flagship");
    expect(m.parts.find((p) => p.id === "hall")?.seating).toBe(true);
    expect(m.doorWords).toBe(true);
    // RSVP counts are the catering/hall numbers — same source.
    expect(m.mealCounts).toEqual([
      { meal: "Meat", count: 10 }, { meal: "Vegan", count: 4 },
    ]);
    expect(m.counts).toEqual({ confirmed: 14, declined: 2, pending: 4 });
    expect(m.seatedPeople).toBe(14);
  });

  it("company/conference never get the couple hub", () => {
    expect(coupleHubModel({ ...base, eventType: "conference" }).show).toBe(false);
    expect(coupleHubModel({ ...base, eventType: "annual-dinner" }).show).toBe(false);
    expect(coupleHubModel({ ...base, eventType: null }).show).toBe(false);
    expect(coupleHubModel({ ...base, eventType: "engagement" }).show).toBe(true);
  });
});

describe("one source: edit anywhere updates everywhere", () => {
  it("share preview title/description derive from name/date/place", () => {
    const before = sharePreview({
      eventName: "Layla & Omar", dateLabel: "18 June 2027", venueName: null,
    });
    const after = sharePreview({
      eventName: "Layla & Omar — the night", dateLabel: "19 June 2027",
      venueName: "Grand Hall",
    });
    expect(before).toEqual({ title: "Layla & Omar", description: "18 June 2027" });
    expect(after.title).toContain("the night");
    expect(after.description).toBe("19 June 2027 · Grand Hall");
  });

  it("general-link OG metadata uses the same sharePreview builder", () => {
    const page = read("src/app/invite/general/[eventId]/page.tsx");
    expect(page).toContain("sharePreview");
    expect(read("src/components/Dashboard.tsx")).not.toContain("CoupleHub");
  });

  it("invitation room edit entry jumps to the in-room editor", () => {
    const room = read("src/components/dashboard/InvitationRoom.tsx");
    expect(room).toContain("#settings-invite"); // Design40 S3: editor first field, not the film section
    expect(room).not.toContain("/settings");
    expect(room).not.toMatch(/CRON_SECRET|host=/);
  });
});

describe("guest view one tap, working sample, no pollution", () => {
  it("route exists, renders sample ceremony, no beacon/register/mascot", () => {
    expect(exists("src/app/events/[id]/guest-view/page.tsx")).toBe(true);
    const view = read("src/components/invite/GuestViewSample.tsx");
    expect(view).toContain("WeddingCeremony");
    expect(view).toContain("alwaysSealed");
    expect(view).not.toContain("/open");
    expect(view).not.toMatch(/method:\s*"POST"/);
    expect(view.toLowerCase()).not.toContain("mascot");
    expect(view.toLowerCase()).not.toContain("teddy");
    // Formal guest surface: companion hidden despite /events prefix.
    expect(mascotSurface(`/events/${base.eventId}/guest-view`)).toBe("hidden");
    expect(mascotSurface(`/events/${base.eventId}`)).toBe("companion");
  });

  it("invitation room previews guest view; href one tap", () => {
    expect(read("src/components/Dashboard.tsx")).toContain("InvitationRoom");
    const m = coupleHubModel(base);
    expect(m.guestViewHref).toBe(`/events/${base.eventId}/guest-view`);
  });
});

describe("copy purity", () => {
  it("EN copy has no Arabic, AR copy is Arabic (brand/numbers aside)", () => {
    for (const [key, pair] of Object.entries(HUB_COPY)) {
      expect(pair.en, key).not.toMatch(/[؀-ۿ]/);
      expect(pair.ar, key).toMatch(/[؀-ۿ]/);
    }
  });
});
