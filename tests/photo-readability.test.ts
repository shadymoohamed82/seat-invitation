/**
 * Photo readability (v2.23, Scope 4): every venue-photo display is
 * a fixed 16/10 phone-sized frame (object-cover, object-center)
 * with the scrim + frosted caption chip — the old banners had no
 * fixed aspect (a tall photo pushed the map off-screen) and the
 * caption sat below on a flat bar, while the dashboard showed a
 * 128×80 thumbnail nobody could read.
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import React from "react";
Object.assign(globalThis, { React });
import HallStep from "@/components/invite/HallStep";
import VenuePhotoSection from "@/components/new-event/VenuePhotoSection";
import { DEFAULT_VENUES } from "@/features/seating";
import { getDict } from "@/lib/i18n";
import type { Venue } from "@/lib/types";
import type { NewEventFormState } from "@/components/new-event/useNewEventForm";

const dict = getDict("en");
const GRAND = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!;
const PHOTO = "data:image/jpeg;base64,/9j/placeholder";

describe("photo readability — scrim + frosted chip in a 16/10 frame", () => {
  it("HallStep custom-venue banner: fixed aspect, scrim, frosted caption", () => {
    const venue = { ...GRAND, isCustom: true, photo: PHOTO } as Venue;
    const html = renderToString(
      React.createElement(HallStep, {
        tables: [],
        venue,
        theme: GRAND.theme,
        myHeld: [],
        myHeldIds: new Set<string>(),
        holdExpiresAt: null,
        partySize: 1,
        bookedCount: 0,
        seatLabelOf: () => "",
        notice: null,
        onSeatClick: () => {},
        onConfirm: () => {},
        onBack: () => {},
        onHoldExpired: () => {},
        onDismissNotice: () => {},
      }),
    );
    // Design41 Slice E: venue photo moved below the seat map as a
    // 21/9 strip so picking leads; scrim + frosted caption law holds.
    expect(html).toContain("object-contain");
    expect(html).not.toContain("object-cover");
    expect(html).toContain("photo-scrim");
    expect(html).toContain("backdrop-blur-md");
    expect(html).toContain(dict.thePlace);
    expect(html.indexOf("object-contain")).toBeGreaterThan(
      html.indexOf("seat-map-plan"),
    );
  });

  it("VenuePhotoSection upload preview: same banner treatment", () => {
    const html = renderToString(
      React.createElement(VenuePhotoSection, {
        form: {
          dict,
          selected: GRAND as unknown as Venue,
          photo: PHOTO,
          uploading: false,
          fileRef: { current: null },
          onPhoto: async () => {},
          removePhoto: async () => {},
          previewTheme: (t: Venue["theme"]) => t,
          roundDefault: GRAND as unknown as Venue,
        } as unknown as NewEventFormState,
      }),
    );
    expect(html).toContain("object-contain");
    expect(html).not.toContain("object-cover");
    expect(html).toContain("photo-scrim");
    expect(html).toContain("backdrop-blur-md");
    expect(html).toContain(dict.thePlace);
    expect(html).toContain(dict.remove);
  });
});
