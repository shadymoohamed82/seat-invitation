/**
 * FINISHING final-A leftovers — the named remainder after lanes
 * 1–4+6. Behavioural where the unit is pure/renderable; source
 * pins only where the wiring lives inside a client shell
 * (InviteFlow chrome, ceremony focus, hero duplicate).
 *
 * 1. Malformed-200 venue photo upload/remove must not fake state.
 * 2. Gold is wedding-only in create/editor chrome: occasion/venue
 *    accent elsewhere, wedding byte-identical.
 * 3. Sealed invite step carries no app chrome (theme/progress);
 *    language stays.
 * 4. 12px floor on the named guest/door speed surfaces; Arabic
 *    never letter-spaced.
 * 5. Hero sample reachable one way (the artefact), not two.
 * 6. Opening a sealed card lands focus on the hero heading.
 * 7. EntryCard eyebrow derives from theme (eyebrowGold).
 * 8. useDashboard/guests back under the 600-line ratchet.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
Object.assign(globalThis, { React }); // classic JSX runtime in components
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/photo", () => ({
  validatePhotoFile: () => null,
  resizePhotoFile: async (f: File) => f,
  fileToDataUrl: async () => "data:image/jpeg;base64,x",
}));
vi.mock("@/lib/host-client", () => ({
  csrfHeaders: () => ({ "x-csrf-token": "test" }),
}));

import { createNewEventPhotoActions } from "@/components/new-event/new-event-photo-actions";
import CreationStepper from "@/components/new-event/CreationStepper";
import { SelectField, StepperField } from "@/components/new-event/formFields";
import { getDict } from "@/lib/i18n";
import { contrastRatio, mixHex } from "@/lib/types";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import type { Venue } from "@/lib/types";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const lines = (p: string) => {
  const t = read(p);
  return t.endsWith("\n") ? t.split("\n").length - 1 : t.split("\n").length;
};
const count = (s: string, needle: string) => s.split(needle).length - 1;

/* ---------------- 1. malformed 200 photo state ---------------- */

function photoActions(lang: "en" | "ar") {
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
    selected: { id: "venue-1" } as Venue,
    setPhoto,
  } as never);
  return { actions, setPhoto, setError };
}
const malformed200 = (body: unknown) =>
  vi.fn(() =>
    Promise.resolve({ ok: true, status: 200, json: async () => body }),
  );
const file = () => new File(["x"], "hall.jpg", { type: "image/jpeg" });

describe("1. malformed 200 never fakes photo state", () => {
  beforeEach(() => vi.restoreAllMocks());

  it.each([{}, { photo: null }, { photo: 42 }, { photo: "" }])(
    "upload 200 %j keeps prior state and shows an error",
    async (body) => {
      vi.stubGlobal("fetch", malformed200(body));
      const { actions, setPhoto, setError } = photoActions("en");
      await actions.onPhoto(file());
      expect(setPhoto).not.toHaveBeenCalled();
      const shown = setError.mock.calls.map((c) => c[0]).filter(Boolean);
      expect(shown.length).toBeGreaterThan(0);
      expect(shown[0].title).toBe(getDict("en").badFileTitle);
    },
  );

  it("upload 200 with a real photo string confirms it", async () => {
    vi.stubGlobal("fetch", malformed200({ photo: "/venues/v1.jpg" }));
    const { actions, setPhoto } = photoActions("en");
    await actions.onPhoto(file());
    expect(setPhoto).toHaveBeenCalledWith("/venues/v1.jpg");
  });

  it.each([{}, { photo: "/venues/v1.jpg" }, { ok: true }])(
    "remove 200 %j keeps the photo and shows an AR error",
    async (body) => {
      vi.stubGlobal("fetch", malformed200(body));
      const { actions, setPhoto, setError } = photoActions("ar");
      await actions.removePhoto();
      expect(setPhoto).not.toHaveBeenCalledWith(null);
      const shown = setError.mock.calls.map((c) => c[0]).filter(Boolean);
      expect(shown.length).toBeGreaterThan(0);
      expect(shown[0].title).toBe(getDict("ar").errorTitle);
    },
  );

  it("remove 200 {photo:null} confirms removal", async () => {
    vi.stubGlobal("fetch", malformed200({ photo: null }));
    const { actions, setPhoto } = photoActions("en");
    await actions.removePhoto();
    expect(setPhoto).toHaveBeenCalledWith(null);
  });
});

/* ---------------- 2. gold is wedding-only in create/editor ---------------- */

describe("2. creation chrome wears the occasion accent, gold wedding-only", () => {
  const en = getDict("en");

  it("birthday stepper progress + current label use the birthday accent, no gold", () => {
    const html = renderToString(
      React.createElement(CreationStepper, {
        step: 1, stepTitle: en.pickYourHall, dict: en, eventType: "birthday",
      } as never),
    );
    expect(html).toContain("#B83A1E"); // Invite35 Party Poster accent
    expect(html).not.toContain("#C9A227");
    expect(html).not.toContain("--gold-text");
  });

  it("graduation stepper uses its violet, engagement its rose", () => {
    for (const [eventType, accent] of [
      ["graduation", "#9C7FF0"], // Invite35 Violet Academic
      ["engagement", "#9C1C4E"], // Invite35 Rose Garden
      ["conference", "#31556E"],
    ] as const) {
      const html = renderToString(
        React.createElement(CreationStepper, {
          step: 1, stepTitle: en.pickYourHall, dict: en, eventType,
        } as never),
      );
      expect(html, eventType).toContain(accent);
      expect(html, eventType).not.toContain("#C9A227");
    }
  });

  it("wedding stepper is not recoloured: gold progress + gold-text label stand", () => {
    for (const eventType of ["wedding", undefined]) {
      const html = renderToString(
        React.createElement(CreationStepper, {
          step: 1, stepTitle: en.pickYourHall, dict: en, eventType,
        } as never),
      );
      expect(html).toContain("#C9A227");
      expect(html).toContain("var(--gold-text)");
    }
  });

  it("every world accent label mix clears AA on chrome, light and dark", () => {
    // Stepper label = color-mix(accent 55%, var(--chrome-ink));
    // chrome ink/bg pairs from tokens.css. Henna/dinner golds are
    // the binding cases on light (raw accent would fail).
    for (const [key, world] of Object.entries(OCCASION_WORLDS)) {
      if (key === "wedding" || key === "halls") continue;
      const light = mixHex(world.palette.accent, "#2A1D13", 0.45);
      const dark = mixHex(world.palette.accent, "#F5EEDD", 0.45);
      expect(contrastRatio(light, "#FAF6EF"), `${key} light`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(dark, "#171310"), `${key} dark`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("NewEventForm threads the occasion type into the stepper", () => {
    expect(read("src/components/NewEventForm.tsx")).toContain(
      "eventType={form.eventType}",
    );
  });

  it("CustomVenueEditor chrome derives from theme.gold, no hardcoded gold", () => {
    const src = read("src/components/CustomVenueEditor.tsx");
    expect(src).not.toContain("#C9A227");
    expect(src).not.toContain("accent-[#");
    expect(count(src, "theme.gold")).toBeGreaterThanOrEqual(6);
    expect(src).toContain("accentColor: theme.gold");
  });

  it("formFields wear the passed accent; default is neutral, never gold", () => {
    const accent = "#0F6B5C";
    const stepper = renderToString(
      React.createElement(StepperField, {
        label: "Tables", value: 3, min: 0, max: 9,
        onChange: () => {}, accent,
      } as never),
    );
    const select = renderToString(
      React.createElement(SelectField, {
        label: "Seats", value: 8, options: [8, 10],
        onChange: () => {}, accent,
      } as never),
    );
    expect(stepper).toContain(accent);
    expect(select).toContain(accent);
    const bare = renderToString(
      React.createElement(StepperField, {
        label: "Tables", value: 3, min: 0, max: 9, onChange: () => {},
      }),
    );
    expect(bare).not.toContain("#C9A227");
    expect(read("src/components/new-event/formFields.tsx")).not.toContain("#C9A227");
  });

  it("StepReview passes the venue preview accent to every field", () => {
    const src = read("src/components/new-event/StepReview.tsx");
    expect(count(src, "accent={pageTheme.gold}")).toBe(9);
  });
});

/* ---------------- 3. sealed invite step chrome ---------------- */

describe("3. sealed invite step: ritual first, no app chrome", () => {
  const flow = read("src/components/InviteFlow.tsx");
  it("theme toggle and progress segments hide on the invite step only", () => {
    expect(flow).toContain('{step !== "invite" && <ThemeToggle />}');
    expect(flow).toContain('{step !== "invite" && (() => {');
    // Language stays reachable on the sealed screen.
    expect(flow).toContain("<LanguageToggle />");
    expect(flow).not.toContain('{step !== "invite" && <LanguageToggle');
    // Progress still exists for map/confirm/card steps.
    expect(flow).toContain("night-progress");
    expect(flow).toContain("storySegments(step, journey.frames)");
  });
});

/* ---------------- 4. 12px floor ---------------- */

describe("4. 12px floor on named guest/door speed surfaces", () => {
  const files = [
    "src/components/new-event/CreationStepper.tsx",
    "src/components/design/FrameNavItem.tsx",
    "src/components/seat-map/SeatMapChrome.tsx",
    "src/components/invite/EntryCard.tsx",
    "src/components/door/door-scan-sections.tsx",
  ];
  it.each(files)("%s carries no 11px text", (f) => {
    expect(read(f)).not.toContain("text-[11px]");
  });
  it("seat-map feature fit is measured at the rendered 12px", () => {
    expect(read("src/components/seat-map/SeatMapChrome.tsx")).toContain(
      "featureLabelFits(featureLabel(f.label, dict), f.x1 - f.x0, mapWidth, 12)",
    );
  });
  it("Arabic labels stay unspaced (conditional tracking retained)", () => {
    for (const f of [
      "src/components/invite/EntryCard.tsx",
      "src/components/door/door-scan-sections.tsx",
    ]) {
      const src = read(f);
      expect(src, f).toContain('lang === "ar" ? ""');
      // Every tracking utility sits behind the non-Arabic branch.
      for (const m of src.matchAll(/tracking-\[0\.25em\]/g)) {
        expect(src.slice(Math.max(0, m.index - 60), m.index), f).toContain(
          'lang === "ar"',
        );
      }
    }
    // Seat-map caps classes are neutralised under RTL in globals.
    const css = read("src/app/globals.css");
    expect(css).toContain('html[dir="rtl"] .caps');
  });
});

/* ---------------- 5. hero choice diet ---------------- */

describe("5. hero sample reachable one way", () => {
  const page = read("src/app/page.tsx");
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  it("the artefact link is the only sample way in the hero", () => {
    // Coherence36: the one way is language-threaded (root 4) —
    // exactly one localized sample href, never the bare path.
    expect(count(page, 'href={sampleHrefFor("wedding", lang)}')).toBe(1); // artefact link; visible quiet sample link rides sampleHref prop (Efficiency37 defect 6)
    expect(page).not.toContain('href="/templates/sample/wedding"');
    expect(page).toContain("sampleHref={sampleHrefFor(\"wedding\", lang)}");
    expect(artefact).toContain("sampleHref"); // visible quiet sample link (defect 6)
    expect(artefact).not.toContain("data-demo-guest-cta");
    // The one way keeps its accessible name + pin on the artefact.
    expect(page).toContain("data-demo-guest-cta");
    expect(page).toContain("data-proof-frame");
    expect(count(page + artefact, "data-demo-guest-cta")).toBe(1);
    // Sample words survive once per language (sr-only prefix).
    expect(page).toContain("See a sample night");
    expect(page).toContain("شوف ليلة تجريبية");
  });
});

/* ---------------- 6. sealed-card focus ---------------- */

describe("6. opening lands focus on the hero heading, both ceremonies", () => {
  it("the shared hook focuses the heading only when armed + open", () => {
    const hook = read("src/components/invite/use-sealed-heading-focus.ts");
    expect(hook).toContain("headingRef.current?.focus({ preventScroll: true })");
    expect(hook).toContain('state !== "open" || !armed.current');
  });
  for (const f of [
    "src/components/invite/WeddingCeremony.tsx",
    "src/components/invite/OccasionCeremony.tsx",
  ]) {
    it(f, () => {
      const src = read(f);
      expect(src).toContain("headingRef");
      expect(src).toContain("tabIndex={-1}");
      expect(src).toContain("useSealedHeadingFocus(state)");
      // Focus is armed by the tap-open only — return visits and
      // editor previews (instant/startOpen) never steal focus.
      expect(count(src, "armHeadingFocus();")).toBe(1);
      const openAt = src.indexOf("const open = () => {");
      const armedAt = src.indexOf("armHeadingFocus();");
      expect(armedAt).toBeGreaterThan(openAt);
    });
  }
});

/* ---------------- 7. EntryCard eyebrow ---------------- */

describe("7. EntryCard eyebrow rides the proven muted pair", () => {
  it("theme.muted eyebrow (Invite35 chrome), never gold text or #6e5613", () => {
    const src = read("src/components/invite/EntryCard.tsx");
    expect(src).toContain('className="eyebrow" style={{ color: theme.muted }}');
    expect(src).not.toContain("eyebrowGold");
    expect(src.toLowerCase()).not.toContain("#6e5613");
  });
});

/* ---------------- 8. file-size ratchet ---------------- */

describe("8. extracted siblings bring both files under 600", () => {
  it("useDashboard + dashboard-types ≤600, types re-exported", () => {
    expect(lines("src/components/dashboard/useDashboard.ts")).toBeLessThanOrEqual(600);
    expect(lines("src/components/dashboard/dashboard-types.ts")).toBeLessThanOrEqual(600);
    const hook = read("src/components/dashboard/useDashboard.ts");
    expect(hook).toContain('from "./dashboard-types"');
    expect(hook).toMatch(/export type \{[^}]*DashboardData[^}]*DashboardState[^}]*\} from "\.\/dashboard-types"/);
    const types = read("src/components/dashboard/dashboard-types.ts");
    expect(types).toContain("export interface DashboardData");
    expect(types).toContain("export interface DashboardState");
  });

  it("guests + guest-contact-stamps ≤600, stamps re-exported identically", async () => {
    expect(lines("src/features/guests/guests.ts")).toBeLessThanOrEqual(600);
    expect(lines("src/features/guests/guest-contact-stamps.ts")).toBeLessThanOrEqual(600);
    // Public surfaces only (feature-boundary R2): index and the
    // legacy shim must hand out the identical stamp functions,
    // and guests.ts must re-export them from the sibling.
    expect(read("src/features/guests/guests.ts")).toContain(
      'from "./guest-contact-stamps"',
    );
    const index = await import("@/features/guests");
    const shim = await import("@/lib/guests");
    expect(index.markReminderSent).toBe(shim.markReminderSent);
    expect(typeof index.markInviteSent).toBe("function");
    expect(typeof index.recordLinkOpened).toBe("function");
  });
});
