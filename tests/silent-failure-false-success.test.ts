/**
 * Lane F — false-success / data-loss cluster.
 *
 * 1. Venue photo remove (new-event + settings): the DELETE result
 *    was unchecked and the photo vanished from the screen even when
 *    the server refused (403/429/500) or the network threw — guests
 *    kept seeing a photo the host believed removed. Settings also
 *    sent no eventId and no CSRF header, so the venue-photo gate
 *    (authorizeVenuePhotoWrite) refused its upload/remove outright:
 *    shared hall → VENUE_PHOTO_SHARED, sole custom hall → CSRF.
 * 2. Studio publish: the local draft was deleted even when the
 *    film/design save failed, with no retry that re-saves to the
 *    created event (re-publishing would create a duplicate event).
 *
 * Behavioural where the factory/helper is pure; source assertions
 * only for the wiring inside StudioClient/StudioShare.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hostFetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/host-client", () => ({
  hostFetch: hostFetchMock,
  csrfHeaders: () => ({ "x-csrf-token": "test" }),
}));

import { createNewEventPhotoActions } from "@/components/new-event/new-event-photo-actions";
import { createSettingsActions } from "@/components/settings/settings-actions";
import { getDict } from "@/lib/i18n";
import type { Venue } from "@/lib/types";
import { saveStudioFilmAndDesign } from "@/components/studio/studio-publish-save";
import { defaultStudioDraft } from "@/lib/shared/studio-draft";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const venue = { id: "venue-1" } as Venue;
const refused = () =>
  Promise.resolve({
    ok: false,
    status: 403,
    json: async () => ({ error: "This hall photo needs the host", code: "VENUE_PHOTO_HOST_REQUIRED" }),
  });
const okRes = () =>
  Promise.resolve({ ok: true, status: 200, json: async () => ({ photo: null }) });

function newEventActions(lang: "en" | "ar") {
  const setPhoto = vi.fn();
  const setError = vi.fn();
  const actions = createNewEventPhotoActions({
    dict: getDict(lang),
    customPhoto: null,
    visionBusy: false,
    description: "",
    setVisionBusy: vi.fn(),
    setVisionError: vi.fn(),
    setError,
    setVision: vi.fn(),
    setSpec: vi.fn(),
    setParsed: vi.fn(),
    setCustomLayout: vi.fn(),
    setDanceFloorFix: vi.fn(),
    setSpecError: vi.fn(),
    setUploading: vi.fn(),
    setCustomPhoto: vi.fn(),
    selected: venue,
    setPhoto,
  } as never);
  return { actions, setPhoto, setError };
}

function settingsActions(lang: "en" | "ar") {
  const setPhoto = vi.fn();
  const setNotice = vi.fn();
  const actions = createSettingsActions({
    eventId: "event-1",
    ownVenue: venue,
    dict: getDict(lang),
    lang,
    setPhoto,
    setNotice,
    setUploadingPhoto: vi.fn(),
  } as never);
  return { actions, setPhoto, setNotice };
}

beforeEach(() => {
  vi.restoreAllMocks();
  hostFetchMock.mockReset();
});

describe("new-event photo remove tells the truth", () => {
  it("server refusal keeps the photo and shows an EN error", async () => {
    vi.stubGlobal("fetch", vi.fn(refused));
    const { actions, setPhoto, setError } = newEventActions("en");
    await actions.removePhoto();
    expect(setPhoto).not.toHaveBeenCalledWith(null);
    const shown = setError.mock.calls.map((c) => c[0]).filter(Boolean);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown[0].title).toBe(getDict("en").errorTitle);
  });

  it("network throw keeps the photo and shows an AR error", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
    const { actions, setPhoto, setError } = newEventActions("ar");
    await actions.removePhoto();
    expect(setPhoto).not.toHaveBeenCalledWith(null);
    const shown = setError.mock.calls.map((c) => c[0]).filter(Boolean);
    expect(shown[0].title).toBe(getDict("ar").errorTitle);
    expect(shown[0].action).toBe(getDict("ar").errorNext);
  });

  it("confirmed removal clears the photo", async () => {
    vi.stubGlobal("fetch", vi.fn(okRes));
    const { actions, setPhoto } = newEventActions("en");
    await actions.removePhoto();
    expect(setPhoto).toHaveBeenCalledWith(null);
  });
});

describe("settings photo remove tells the truth", () => {
  it("sends event context through hostFetch (gate + CSRF), refusal keeps photo + notice", async () => {
    hostFetchMock.mockImplementation(refused);
    const { actions, setPhoto, setNotice } = settingsActions("en");
    await actions.removePhoto();
    expect(hostFetchMock).toHaveBeenCalledWith(
      "/api/venues/venue-1/photo?eventId=event-1",
      "event-1",
      { method: "DELETE" },
    );
    expect(setPhoto).not.toHaveBeenCalledWith(null);
    const shown = setNotice.mock.calls.map((c) => c[0]).filter(Boolean);
    expect(shown[0].title).toBe(getDict("en").errorTitle);
  });

  it("network throw keeps the photo and shows an AR notice", async () => {
    hostFetchMock.mockImplementation(() => Promise.reject(new Error("offline")));
    const { actions, setPhoto, setNotice } = settingsActions("ar");
    await actions.removePhoto();
    expect(setPhoto).not.toHaveBeenCalledWith(null);
    const shown = setNotice.mock.calls.map((c) => c[0]).filter(Boolean);
    expect(shown[0].title).toBe(getDict("ar").errorTitle);
  });

  it("confirmed removal clears the photo", async () => {
    hostFetchMock.mockImplementation(okRes);
    const { actions, setPhoto } = settingsActions("en");
    await actions.removePhoto();
    expect(setPhoto).toHaveBeenCalledWith(null);
  });

  it("settings photo upload also carries event context (same gate)", () => {
    const src = read("src/components/settings/settings-actions.ts");
    const onPhoto = src.slice(src.indexOf("async function onPhoto"), src.indexOf("async function removePhoto"));
    expect(onPhoto).toContain("hostFetch(");
    expect(onPhoto).toContain("photo?eventId=${eventId}");
  });
});

describe("studio publish keeps the draft until film + design are saved", () => {
  it("draft removal is gated on both saves, and share screen offers retry", () => {
    const client = read("src/components/studio/StudioClient.tsx");
    // No unconditional draft deletion after creation.
    expect(client).not.toMatch(
      /\}\)\.catch\(\(\) => null\);\s*window\.localStorage\.removeItem\(STUDIO_DRAFT_KEY\)/,
    );
    expect(client).toContain("filmSaved &&");
    expect(client).toContain("onRetrySave");
    const share = read("src/components/studio/StudioShare.tsx");
    expect(share).toContain("dict.tryAgain");
    expect(share).toContain("onRetrySave");
  });

  it("partial failure reports each half truthfully; retry re-saves only the failed half to the same event", async () => {
    const draft = defaultStudioDraft("wedding", Date.now());
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      calls.push(url);
      // Film refused, design confirmed.
      return Promise.resolve({ ok: !url.includes("wedding-film") });
    }));
    const first = await saveStudioFilmAndDesign("event-9", draft, {});
    expect(first).toEqual({ filmSaved: false, designSaved: true });
    expect(calls).toEqual([
      "/api/events/event-9/wedding-film",
      "/api/events/event-9/design",
    ]);

    calls.length = 0;
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      calls.push(url);
      return Promise.resolve({ ok: true });
    }));
    const retried = await saveStudioFilmAndDesign("event-9", draft, {}, first);
    expect(retried).toEqual({ filmSaved: true, designSaved: true });
    // Only the failed half, same event, never a new-event create.
    expect(calls).toEqual(["/api/events/event-9/wedding-film"]);
  });

  it("network throw is 'not saved' for both halves, never a crash", async () => {
    const draft = defaultStudioDraft("wedding", Date.now());
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
    await expect(saveStudioFilmAndDesign("event-9", draft, {})).resolves.toEqual({
      filmSaved: false,
      designSaved: false,
    });
  });
});
