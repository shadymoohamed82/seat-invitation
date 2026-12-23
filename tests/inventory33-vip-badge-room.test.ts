/**
 * Inventory33 lane C — the VIP-unseated badge must sit on the room
 * that contains the action. VipAssign lives inside SeatingSections
 * in Home (#vip -> home); Night is door + team only and does not
 * exist at all when the door is off (hall + seating, no QR), so a
 * Night badge either lures the organizer to a room with no seating
 * action or vanishes with the ghost room.
 */
import { describe, expect, it } from "vitest";
import {
  placeForHash,
  placeNeedCounts,
  placeNextSteps,
  sectionsForPlace,
  visiblePlaces,
  type PlaceCaps,
  type PlaceNeedInput,
} from "@/components/dashboard/dashboardPlaces";

const flagship: PlaceCaps = { hasHall: true, hasSeating: true, hasDoor: true, hasMeals: false };
const hallNoDoor: PlaceCaps = { hasHall: true, hasSeating: true, hasDoor: false, hasMeals: false };

function guest(
  overrides: Partial<PlaceNeedInput["guests"][number]> = {},
): PlaceNeedInput["guests"][number] {
  return {
    status: "CONFIRMED",
    source: "private",
    approved: true,
    accessRequest: null,
    mode: "choose",
    seats: [{ tableLabel: "T-01", tableKind: "round" as const, seatLabel: "1" }],
    ...overrides,
  };
}

const vipUnseated = [
  guest({ mode: "assigned", seats: [] }),
  guest({ mode: "assigned", seats: [] }),
  guest({ mode: "assigned", seats: [], status: "DECLINED" }),
  guest({ mode: "assigned", seats: [], isSample: true }),
];

describe("Inventory33 — VIP-unseated badge room", () => {
  it("the seating action lives in Home, never Night", () => {
    expect(sectionsForPlace("home", flagship)).toContain("SeatingSections");
    expect(sectionsForPlace("night", flagship)).not.toContain("SeatingSections");
    expect(placeForHash("#vip")).toBe("home");
  });

  it("badge counts on Home (where VipAssign is), not Night", () => {
    const counts = placeNeedCounts({ guests: vipUnseated, seatRequests: 0, hasSeating: true });
    expect(counts.home).toBe(2);
    expect(counts.night).toBe(0);
  });

  it("hall + seating with door off: no Night room, badge still visible on Home", () => {
    expect(visiblePlaces(hallNoDoor).map((p) => p.id)).not.toContain("night");
    const counts = placeNeedCounts({ guests: vipUnseated, seatRequests: 0, hasSeating: true });
    expect(counts.home).toBe(2);
  });

  it("no seating means no VIP badge anywhere", () => {
    const counts = placeNeedCounts({ guests: vipUnseated, seatRequests: 0, hasSeating: false });
    expect(counts.home).toBe(0);
    expect(counts.night).toBe(0);
  });
});

describe("Inventory33 — Home next step follows the VIP need", () => {
  const labels = { menuGuests: "Guests", menuInvitation: "Invitation", invitationLinks: "Links", doorCheckIn: "Door", seatingTitle: "Seating" };
  it("guests calm but VIPs unseated: Home points at #vip seating, not Invitation", () => {
    const steps = placeNextSteps({ guestsNeed: 0, vipNeed: 2, hasDoor: false, eventId: "e1", labels });
    expect(steps.home).toEqual({ href: "#vip", label: "Seating" });
  });
  it("guests needing host still win over VIP seating", () => {
    const steps = placeNextSteps({ guestsNeed: 1, vipNeed: 2, hasDoor: true, eventId: "e1", labels });
    expect(steps.home?.href).toBe("#place-guests");
  });
  it("nobody needs anything: Home points at Invitation as before", () => {
    const steps = placeNextSteps({ guestsNeed: 0, vipNeed: 0, hasDoor: false, eventId: "e1", labels });
    expect(steps.home?.href).toBe("#place-invitation");
  });
});
