/**
 * Design43 lane C — ticket directions + keep-honest.
 * Directions only from real host data (own maps link → typed place
 * → custom-venue name+city), never invented, never for a fictional
 * built-in hall, and never when the host hid the location. The
 * keep action is honest screenshot guidance (no fake save button):
 * present in every mode, while confirmation-only keeps no
 * perforation/QR/code ghost and name-list keeps its quiet code.
 */
import * as React from "react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
(globalThis as unknown as { React: typeof React }).React = React;
import { describe, expect, it } from "vitest";
import { ticketDirectionsUrl } from "@/components/invite/ceremony-logic";
import EntryCard from "@/components/invite/EntryCard";
import { dicts } from "@/lib/i18n";

describe("ticketDirectionsUrl — real place only", () => {
  it("host maps link wins, typed place next, custom venue last", () => {
    expect(ticketDirectionsUrl({
      mapsUrl: "https://maps.example/venue", mapQuery: "Some Place, Cairo",
      venueId: "custom-1", venueName: "Hall", venueCity: "Cairo",
    })).toBe("https://maps.example/venue");
    expect(ticketDirectionsUrl({
      mapQuery: "Nile Ritz, Cairo", venueId: "custom-1",
      venueName: "Hall", venueCity: "Cairo",
    })).toContain(encodeURIComponent("Nile Ritz, Cairo"));
    expect(ticketDirectionsUrl({
      venueId: "custom-1", venueName: "My Hall", venueCity: "Giza",
    })).toContain(encodeURIComponent("My Hall, Giza"));
  });

  it("no invented place: built-in hall, empty data, bad scheme → null", () => {
    expect(ticketDirectionsUrl({
      venueId: "grand-hall", venueName: "Grand Hall", venueCity: "Cairo",
    })).toBeNull();
    expect(ticketDirectionsUrl({})).toBeNull();
    expect(ticketDirectionsUrl({ mapsUrl: "javascript:alert(1)" })).toBeNull();
  });

  it("host hid the location → no directions, even with a real place", () => {
    expect(ticketDirectionsUrl({
      mapsUrl: "https://maps.example/venue", showMap: false,
    })).toBeNull();
    expect(ticketDirectionsUrl({
      mapQuery: "Nile Ritz, Cairo", hiddenSections: ["location"],
    })).toBeNull();
  });
});

const theme = {
  bg: "#fff", surface: "#fff", ink: "#2A1D13", muted: "#777",
  gold: "#b8912f", goldDeep: "#8a6d1f", burgundy: "#7a1f2b",
};
function render(over: Record<string, unknown> = {}) {
  const event = {
    id: "e1", name: "Sara and Omar", date: "2027-03-12T19:00:00",
    venueId: "custom-1", eventType: "wedding", doorMode: "qr",
    mealOptions: [], mealOptionsAr: [],
    ...(over.event as object ?? {}),
  };
  const guest = {
    name: "Layla Hassan", partySize: 1, meal: null, isVip: false,
    entryCode: "AB12CD", accessRequest: null,
  };
  const venue = over.venue === null ? null : {
    id: "custom-1", name: "My Hall", city: "Giza",
  };
  return renderToString(createElement(EntryCard, {
    guest, event, venue, theme, seatsSummary: "",
    qrUrl: "data:image/png;base64,iVBORw0KGgo=", token: "tok",
    hasSeating: false,
    ...(over.props as object ?? {}),
  } as never));
}

describe("EntryCard directions + keep guidance", () => {
  it("directions pill (44px, new tab) only when a real URL is passed", () => {
    const withUrl = render({ props: { directionsUrl: "https://maps.example/venue" } });
    expect(withUrl).toContain('href="https://maps.example/venue"');
    expect(withUrl).toContain(dicts.en.filmDirections);
    expect(withUrl).toContain("min-h-11");
    expect(withUrl).toContain('rel="noreferrer noopener"');
    const without = render();
    expect(without).not.toContain("maps.example");
    expect(without).not.toContain(`>${dicts.en.filmDirections}<`);
  });

  it("honest screenshot guidance in both languages, no fake save button", () => {
    const html = render();
    expect(html).toContain(dicts.en.ticketKeepScreenshot);
    expect(dicts.ar.ticketKeepScreenshot).toBeTruthy();
    expect(dicts.ar.ticketKeepScreenshot).not.toBe(dicts.en.ticketKeepScreenshot);
    expect(html.toLowerCase()).not.toContain("save as image");
    expect(html.toLowerCase()).not.toContain("download ticket");
  });

  it("confirmation-only: no perforation, QR or code ghost; directions stay", () => {
    const html = render({
      event: { doorMode: "name-list" }, venue: null,
      props: { directionsUrl: "https://maps.example/venue" },
    });
    expect(html).not.toContain("data-ticket-perforation");
    expect(html).not.toContain("data:image/png");
    expect(html).not.toContain("AB12CD");
    expect(html).toContain(dicts.en.ticketConfirmedSimple);
    expect(html).toContain('href="https://maps.example/venue"');
    // Confirmation-only: nothing to present at a door, so no
    // screenshot-keep guidance either (persona-true simple
    // card); directions are the one useful extra and stay.
    expect(html).not.toContain(dicts.en.ticketKeepScreenshot);
  });

  it("name-list: quiet code line stays, no QR image", () => {
    const html = render({ event: { doorMode: "name-list", eventType: "conference" } });
    expect(html).not.toContain("data:image/png");
    expect(html).toContain("AB12CD");
    expect(html).toContain("Tell the door your name");
  });

  it("QR mode: QR + large code stay", () => {
    const html = render();
    expect(html).toContain("data:image/png");
    expect(html).toContain("AB12CD");
    expect(html).toContain("data-ticket-perforation");
    // Regression: the perforation diamond must not carry
    // .entry-ticket — its position:relative (globals, after
    // @tailwind utilities) overrides .absolute and throws the
    // diamond to the card edge (seen in 390px screenshots).
    expect(html).not.toContain('class="entry-ticket absolute');
    expect(html).toContain("var(--ticket-bg)");
  });
});
