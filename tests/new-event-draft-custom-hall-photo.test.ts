// @vitest-environment jsdom
/**
 * Check3 Slice B — custom-hall + photo draft persistence.
 * Pure validation first (round-trip, corrupt/expired/oversize
 * rejection, never half-applied), then the real hook in jsdom:
 * restore applies hall + photo, an oversize photo restores with
 * the re-add notice state, Start over and created both clear.
 */
import { describe, expect, it } from "vitest";
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  fitDraftPhoto,
  isMeaningfulDraft,
  parseNewEventDraft,
  serializeNewEventDraft,
  NEW_EVENT_DRAFT_KEY,
  NEW_EVENT_DRAFT_MAX_AGE_MS,
  NEW_EVENT_DRAFT_PHOTO_MAX_CHARS,
  type NewEventDraft,
} from "@/lib/shared/new-event-draft";
import {
  DEFAULT_HALL_SPEC,
  type ParsedVenueDescription,
} from "@/lib/shared/venue-parsing";
import type { TableSpec } from "@/lib/types";
import type { GeneratedLayout } from "@/lib/shared/layout-generation";
import type { EventTypeKey } from "@/lib/shared/new-event-presets";
import type { WeddingDesignId } from "@/lib/shared/wedding-design";
import { useNewEventDraft } from "@/components/new-event/useNewEventDraft";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const NOW = 1_800_000_000_000;
const PHOTO = "data:image/jpeg;base64," + "QUJD".repeat(1000);
const theme = {
  bg: "#FAF6EF", surface: "#FFFDF8", ink: "#3B2A1E",
  muted: "#6B543F", gold: "#C9A227", goldDeep: "#B08D3C",
  burgundy: "#6D1A2D",
};
const spec = {
  ...DEFAULT_HALL_SPEC, roundTables: 6, vipNames: ["Acme"],
  tableGroups: [{ count: 6, seats: 8 }], stagePosition: "front" as const,
};
const understood = Object.fromEntries(
  ["roundTables", "seatsPerRound", "longTables", "seatsPerLong",
   "vipTables", "danceFloor", "tableGroups", "headTable",
   "stagePosition", "screen", "auctionArea", "entrancePosition",
   "squareTables", "seatsPerSquare", "ovalTables", "seatsPerOval"]
    .map((f) => [f, f === "roundTables"]),
);
const draft: NewEventDraft = {
  savedAt: NOW, name: "Spring Gala", date: "2027-05-01",
  eventType: "annual-dinner", venueId: "grand-hall", noHall: false,
  meals: [{ en: "Fish", ar: "سمك" }], linkMode: "private",
  pickMode: "instant", doorMode: "qr", seatingOff: false,
  handDesignId: null, inviteText: "", touched: ["hall"],
  customHall: {
    active: true, description: "6 round tables, stage at the front",
    venueName: "The Palm Hall", spec,
    parsed: {
      spec, understood: understood as never, unparsed: "",
      guestCount: 120, stageMentioned: true, contradictions: [],
      capacityNote: null, unsupported: [],
    },
    layout: [
      { label: "1", kind: "round", x: 24, y: 30, vip: true, seats: 8, scale: 0.8 },
      { label: "Head", kind: "long", x: 50, y: 8, vip: false, seats: 12, orient: "h", displayName: "Head table" },
    ],
    notes: ["No dance floor fits with this many tables."],
    theme,
    danceFloorFix: { action: "reduce-round-to-8", roundTables: 8 },
  },
  customPhoto: PHOTO, photoOmitted: false,
};
const raw = (patch: Record<string, unknown>) =>
  JSON.stringify({ v: 1, ...draft, ...patch });
const hallPatch = (patch: Record<string, unknown>) =>
  raw({ customHall: { ...draft.customHall, ...patch } });

describe("custom-hall + photo draft validation", () => {
  it("round-trips the full custom hall and photo exactly", () => {
    expect(parseNewEventDraft(serializeNewEventDraft(draft), NOW))
      .toEqual(draft);
  });
  it("older drafts without the new fields parse as written", () => {
    const { customHall: _h, customPhoto: _p, photoOmitted: _o, ...old } = draft;
    const parsed = parseNewEventDraft(
      JSON.stringify({ v: 1, ...old }), NOW);
    expect(parsed).toEqual(old);
    expect(parsed && "customHall" in parsed).toBe(false);
  });
  it("expired custom-hall draft is dropped whole", () => {
    const old = { ...draft, savedAt: NOW - NEW_EVENT_DRAFT_MAX_AGE_MS - 1 };
    expect(parseNewEventDraft(serializeNewEventDraft(old), NOW)).toBeNull();
  });
  it("corrupt hall pieces drop the whole draft, never half-apply", () => {
    expect(parseNewEventDraft(hallPatch({ spec: { ...spec, roundTables: -1 } }), NOW)).toBeNull();
    expect(parseNewEventDraft(hallPatch({ spec: { ...spec, stagePosition: "roof" } }), NOW)).toBeNull();
    expect(parseNewEventDraft(hallPatch({ layout: [{ label: "1", kind: "hexagon", x: 1, y: 1, vip: false, seats: 8 }] }), NOW)).toBeNull();
    expect(parseNewEventDraft(hallPatch({ layout: [{ label: "1", kind: "round", x: 999, y: 1, vip: false, seats: 8 }] }), NOW)).toBeNull();
    expect(parseNewEventDraft(hallPatch({ theme: { ...theme, gold: "gold" } }), NOW)).toBeNull();
    expect(parseNewEventDraft(hallPatch({ danceFloorFix: { action: "shrink", roundTables: 8 } }), NOW)).toBeNull();
    expect(parseNewEventDraft(hallPatch({ parsed: { spec } }), NOW)).toBeNull();
    expect(parseNewEventDraft(hallPatch({ description: "x".repeat(2001) }), NOW)).toBeNull();
    expect(parseNewEventDraft(raw({ customHall: "yes" }), NOW)).toBeNull();
  });
  it("oversize or non-photo stored photo drops the whole draft", () => {
    const big = "data:image/jpeg;base64," +
      "A".repeat(NEW_EVENT_DRAFT_PHOTO_MAX_CHARS);
    expect(parseNewEventDraft(raw({ customPhoto: big }), NOW)).toBeNull();
    expect(parseNewEventDraft(raw({ customPhoto: "https://x/y.jpg" }), NOW)).toBeNull();
    expect(parseNewEventDraft(raw({ photoOmitted: "yes" }), NOW)).toBeNull();
  });
  it("fitDraftPhoto keeps what fits, flags the rest honestly", () => {
    expect(fitDraftPhoto(null)).toEqual({ customPhoto: null, photoOmitted: false });
    expect(fitDraftPhoto(PHOTO)).toEqual({ customPhoto: PHOTO, photoOmitted: false });
    const big = "data:image/jpeg;base64," +
      "A".repeat(NEW_EVENT_DRAFT_PHOTO_MAX_CHARS);
    expect(fitDraftPhoto(big)).toEqual({ customPhoto: null, photoOmitted: true });
    expect(fitDraftPhoto("blob:whatever")).toEqual({ customPhoto: null, photoOmitted: true });
  });
  it("a photo or a described hall alone is a meaningful draft", () => {
    const { savedAt: _s, ...rest } = draft;
    const blank = {
      ...rest, name: "", date: "", inviteText: "", touched: [],
      customHall: null, customPhoto: null, photoOmitted: false,
    };
    expect(isMeaningfulDraft(blank)).toBe(false);
    expect(isMeaningfulDraft({ ...blank, customPhoto: PHOTO })).toBe(true);
    expect(isMeaningfulDraft({ ...blank, photoOmitted: true })).toBe(true);
    expect(isMeaningfulDraft({ ...blank, customHall: draft.customHall })).toBe(true);
  });
  it("re-add notice copy is language-pure EN/AR", () => {
    expect(en.newEventDraftRestoredPhotoOmitted).toContain("add it again");
    expect(ar.newEventDraftRestoredPhotoOmitted).toBeTruthy();
    expect(ar.newEventDraftRestoredPhotoOmitted).not.toMatch(/[A-Za-z]/);
  });
});

/** Minimal harness: the real hook over real state, like the form. */
function mountDraft(created: unknown) {
  const seen: Record<string, unknown> = {};
  function Harness() {
    const [name, setName] = useState("");
    const [date, setDate] = useState("");
    const [eventType, setEventType] = useState<EventTypeKey>("annual-dinner");
    const [venueId, setVenueId] = useState("grand-hall");
    const [noHall, setNoHall] = useState(false);
    const [meals, setMeals] = useState<{ en: string; ar: string }[]>([]);
    const [linkMode, setLinkMode] = useState<"private" | "general">("private");
    const [pickMode, setPickMode] = useState<"instant" | "approval">("instant");
    const [doorMode, setDoorMode] = useState<"qr" | "name-list">("qr");
    const [seatingOff, setSeatingOff] = useState(false);
    const [handDesignId, setHandDesignId] = useState<WeddingDesignId | null>(null);
    const [inviteText, setInviteText] = useState("");
    const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
    const [step, setStep] = useState<unknown>(1);
    const [photo, setPhoto] = useState<string | null>(null);
    const [customActive, setCustomActive] = useState(false);
    const [description, setDescription] = useState("");
    const [customVenueName, setCustomVenueName] = useState("");
    const [customPhoto, setCustomPhoto] = useState<string | null>(null);
    const [parsed, setParsed] = useState<ParsedVenueDescription | null>(null);
    const [specState, setSpec] = useState(DEFAULT_HALL_SPEC);
    const [customLayout, setCustomLayout] = useState<TableSpec[] | null>(null);
    const [customNotes, setCustomNotes] = useState<string[]>([]);
    const [danceFloorFix, setDanceFloorFix] =
      useState<GeneratedLayout["danceFloorFix"]>(null);
    const [specError, setSpecError] = useState(false);
    const [editingMap, setEditingMap] = useState(false);
    const [customTheme, setCustomTheme] = useState(theme);
    const { draftRestored, discardDraft } = useNewEventDraft({
      venues: [{ id: "grand-hall", photo: "/hall.jpg" } as never],
      creationDefaults: {
        eventType: "annual-dinner", venueId: "grand-hall",
        meals: [], doorMode: "qr", touched: [], photo: null,
      } as never,
      defaultCustomTheme: theme, created,
      name, date, eventType, venueId, noHall, meals, linkMode,
      pickMode, doorMode, seatingOff, handDesignId, inviteText,
      touched, customActive, description, customVenueName,
      customPhoto, parsed, spec: specState, customLayout,
      customNotes, danceFloorFix, customTheme,
      setName, setDate, setEventType, setVenueId, setNoHall,
      setMeals, setLinkMode, setPickMode, setDoorMode,
      setSeatingOff, setHandDesignId, setInviteText, setTouched,
      setStep: setStep as never, setPhoto, setCustomActive,
      setDescription, setCustomVenueName, setCustomPhoto,
      setParsed, setSpec,
      setCustomLayout, setCustomNotes,
      setDanceFloorFix, setSpecError,
      setEditingMap, setCustomTheme,
    });
    Object.assign(seen, {
      name, step, photo, customActive, description,
      customVenueName, customPhoto, customLayout, draftRestored,
      discardDraft, setCustomPhoto, setDescription,
    });
    return null;
  }
  const container = document.createElement("div");
  const root = createRoot(container);
  act(() => root.render(React.createElement(Harness)));
  return { seen, unmount: () => act(() => root.unmount()) };
}

describe("draft hook: restore, start over, clear on created", () => {
  it("restores custom hall + photo and reopens on review", () => {
    localStorage.setItem(NEW_EVENT_DRAFT_KEY,
      serializeNewEventDraft({ ...draft, savedAt: Date.now() }));
    const { seen, unmount } = mountDraft(null);
    expect(seen.draftRestored).toBe("restored");
    expect(seen.customActive).toBe(true);
    expect(seen.description).toBe(draft.customHall?.description);
    expect(seen.customVenueName).toBe("The Palm Hall");
    expect(seen.customLayout).toEqual(draft.customHall?.layout);
    expect(seen.customPhoto).toBe(PHOTO);
    expect(seen.step).toBe("review");
    expect(seen.photo).toBe("/hall.jpg");
    unmount();
  });
  it("photo-omitted draft restores with the re-add state", () => {
    localStorage.setItem(NEW_EVENT_DRAFT_KEY, serializeNewEventDraft({
      ...draft, savedAt: Date.now(), customPhoto: null,
      photoOmitted: true,
    }));
    const { seen, unmount } = mountDraft(null);
    expect(seen.draftRestored).toBe("photo-omitted");
    expect(seen.customPhoto).toBeNull();
    expect(seen.customActive).toBe(true);
    unmount();
  });
  it("saving an oversize photo flags omission instead of losing it", () => {
    localStorage.removeItem(NEW_EVENT_DRAFT_KEY);
    const { seen, unmount } = mountDraft(null);
    const big = "data:image/jpeg;base64," +
      "A".repeat(NEW_EVENT_DRAFT_PHOTO_MAX_CHARS);
    act(() => (seen.setDescription as (v: string) => void)("my hall"));
    act(() => (seen.setCustomPhoto as (v: string) => void)(big));
    const saved = parseNewEventDraft(
      localStorage.getItem(NEW_EVENT_DRAFT_KEY), Date.now());
    expect(saved?.photoOmitted).toBe(true);
    expect(saved?.customPhoto).toBeNull();
    unmount();
  });
  it("start over clears storage and the custom hall", () => {
    localStorage.setItem(NEW_EVENT_DRAFT_KEY,
      serializeNewEventDraft({ ...draft, savedAt: Date.now() }));
    const { seen, unmount } = mountDraft(null);
    act(() => (seen.discardDraft as () => void)());
    expect(localStorage.getItem(NEW_EVENT_DRAFT_KEY)).toBeNull();
    expect(seen.customActive).toBe(false);
    expect(seen.customPhoto).toBeNull();
    expect(seen.description).toBe("");
    expect(seen.draftRestored).toBe("none");
    unmount();
  });
  it("created clears the saved draft", () => {
    localStorage.setItem(NEW_EVENT_DRAFT_KEY,
      serializeNewEventDraft({ ...draft, savedAt: Date.now() }));
    const { unmount } = mountDraft({ id: "evt-1" });
    expect(localStorage.getItem(NEW_EVENT_DRAFT_KEY)).toBeNull();
    unmount();
  });
});
