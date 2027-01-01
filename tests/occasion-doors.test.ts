/**
 * Occasion doors: engagement, katb kitab, henna, birthday,
 * graduation, baby shower — named presets/starters/samples on the
 * existing modularity. Persona-true default = invitation + RSVP,
 * ONE general link, no hall/seating/meals/QR forced; every opt-in
 * stays independent and leaves the simple-confirmation shape.
 */
import { describe, expect, it } from "vitest";
import {
  EVENT_TYPE_KEYS,
  EVENT_TYPE_PRESETS,
  applyEventTypePreset,
  eventTypeDescKey,
  eventTypeNameKey,
  type EventTypeKey,
} from "@/lib/shared/new-event-presets";
import {
  isConfirmationOccasion,
  isSimpleConfirmation,
} from "@/lib/shared/persona-defaults";
import { starterChips, personaForStarterId } from "@/lib/shared/persona-front-door";
import { defaultChipsFor } from "@/lib/shared/default-chips";
import { sampleForKey, sampleSteps } from "@/lib/shared/template-sample";
import { templatePreviewRows } from "@/lib/shared/template-display";
import { createSchema } from "@/lib/shared/event-create-schema";
import { CREATE_EVENT_TYPES } from "@/lib/ai-create-schema";
import {
  BUILTIN_TEMPLATE_KEYS,
  getBuiltinTemplate,
  templateSnapshotSchema,
  type BuiltinTemplateKey,
} from "@/features/templates";
import { builtinKeyFromId, starterDescKey, starterNameKey } from "@/components/TemplatePicker";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const OCCASIONS: Extract<EventTypeKey, BuiltinTemplateKey>[] = [
  "engagement",
  "katb-kitab",
  "henna",
  "birthday",
  "graduation",
  "baby-shower",
];

describe("occasion presets (creation flow choice)", () => {
  it("every occasion is a creation kind, custom stays last", () => {
    for (const key of OCCASIONS) expect(EVENT_TYPE_KEYS).toContain(key);
    expect(EVENT_TYPE_KEYS[EVENT_TYPE_KEYS.length - 1]).toBe("custom");
    expect(EVENT_TYPE_KEYS[0]).toBe("annual-dinner");
  });

  it("defaults: invitation+RSVP, one link, nothing forced", () => {
    for (const key of OCCASIONS) {
      expect(EVENT_TYPE_PRESETS[key], key).toEqual({
        hall: false,
        meals: false,
        linkMode: "general",
        pickMode: "instant",
        doorMode: "name-list",
      });
    }
  });

  it("applying a preset fills untouched fields, keeps hand-touched opt-ins", () => {
    const current = {
      noHall: false,
      meals: [{ en: "Meat dish", ar: "طبق لحم" }],
      linkMode: "private" as const,
      pickMode: "instant" as const,
      doorMode: "qr" as const,
    };
    const filled = applyEventTypePreset("birthday", new Set(), current);
    expect(filled.noHall).toBe(true);
    expect(filled.meals).toEqual([]);
    expect(filled.linkMode).toBe("general");
    expect(filled.doorMode).toBe("name-list");
    // Host already chose a hall + QR by hand: the preset never overrides.
    const kept = applyEventTypePreset(
      "engagement",
      new Set(["hall", "doorMode"]),
      current,
    );
    expect(kept.noHall).toBe(false);
    expect(kept.doorMode).toBe("qr");
  });

  it("create schema + AI contract accept every occasion label", () => {
    for (const key of OCCASIONS) {
      expect(CREATE_EVENT_TYPES).toContain(key);
      const parsed = createSchema.safeParse({
        name: "Test",
        date: "2028-01-01T19:00:00.000Z", // future: create refuses past dates
        eventType: key,
        mealOptions: [],
      });
      expect(parsed.success, key).toBe(true);
    }
  });
});

describe("simple confirmation shape", () => {
  it("occasions confirm simply; any opt-in leaves the shape", () => {
    for (const key of [...OCCASIONS, "wedding"]) {
      const base = { eventType: key, doorMode: "name-list", hasSeating: false, mealCount: 0 };
      expect(isConfirmationOccasion(key)).toBe(true);
      expect(isSimpleConfirmation(base), key).toBe(true);
      expect(isSimpleConfirmation({ ...base, doorMode: "qr" })).toBe(false);
      expect(isSimpleConfirmation({ ...base, hasSeating: true })).toBe(false);
      expect(isSimpleConfirmation({ ...base, mealCount: 1 })).toBe(false);
    }
    // Check-in personas are unchanged.
    for (const key of ["standing-reception", "open-house", "conference", "annual-dinner", "custom", null]) {
      expect(isConfirmationOccasion(key)).toBe(false);
      expect(
        isSimpleConfirmation({ eventType: key, doorMode: "name-list", hasSeating: false, mealCount: 0 }),
      ).toBe(false);
    }
  });

  it("chips read confirmation-only, never a door credential", () => {
    for (const dict of [en, ar]) {
      const chips = starterChips(
        { hall: null, mealOptions: [], linkMode: "general", doorMode: "name-list", eventType: "henna" },
        dict,
      );
      expect(chips).toContain(dict.chipConfirmationOnly);
      expect(chips).not.toContain(dict.chipNameListDoor);
      const form = defaultChipsFor(
        { hall: false, mealCount: 0, linkMode: "general", pickMode: "instant", doorMode: "name-list", confirmationOnly: true },
        dict,
      );
      expect(form.find((c) => c.key === "door")?.label).toBe(dict.chipConfirmationOnly);
      // One general link wording, not wedding household wording.
      expect(form.find((c) => c.key === "link")?.label).toBe(dict.chipLinksGeneral);
    }
  });
});

describe("starter templates + live samples (gallery)", () => {
  it("every occasion ships a starter with the confirmation snapshot", () => {
    for (const key of OCCASIONS) {
      expect(BUILTIN_TEMPLATE_KEYS).toContain(key);
      expect(builtinKeyFromId(`builtin-${key}`)).toBe(key);
      const starter = getBuiltinTemplate(`builtin-${key}`)!;
      expect(templateSnapshotSchema.safeParse(starter.snapshot).success).toBe(true);
      expect(starter.snapshot).toMatchObject({
        hall: null,
        mealOptions: [],
        mealOptionsAr: [],
        linkMode: "general",
        generalOpen: true,
        doorMode: "name-list",
        eventType: key,
      });
      // Preview tells the same truth, in both languages.
      for (const [dict, lang] of [[en, "en"], [ar, "ar"]] as const) {
        const rows = templatePreviewRows(starter.snapshot, dict, lang);
        expect(rows[0][1]).toBe(dict[eventTypeNameKey(key)]);
      }
    }
    expect(builtinKeyFromId("builtin-nope")).toBeNull();
  });

  it("every occasion has a live sample: invitation + RSVP, no seat/meal", () => {
    for (const key of OCCASIONS) {
      const def = sampleForKey(key);
      expect(def, key).not.toBeNull();
      expect(def!.starterKey).toBe(key);
      const snap = getBuiltinTemplate(`builtin-${key}`)!.snapshot;
      expect(sampleSteps(snap)).toEqual(["invitation", "rsvp", "confirmation"]);
      expect(en[def!.nameKey].length).toBeGreaterThan(0);
      expect(ar[def!.nameKey]).not.toMatch(/[A-Za-z]{3,}/);
    }
  });

  it("couple occasions keep weddings-door focus; others use the all-gallery", () => {
    expect(personaForStarterId("builtin-engagement")).toBe("weddings");
    expect(personaForStarterId("builtin-katb-kitab")).toBe("weddings");
    expect(personaForStarterId("builtin-henna")).toBe("weddings");
    expect(personaForStarterId("builtin-birthday")).toBeNull();
    expect(personaForStarterId("builtin-graduation")).toBeNull();
    expect(personaForStarterId("builtin-baby-shower")).toBeNull();
  });
});

describe("EN/AR copy", () => {
  it("names + descriptions exist, pure, and promise no forced QR", () => {
    for (const key of OCCASIONS) {
      const name = eventTypeNameKey(key);
      const desc = eventTypeDescKey(key);
      expect(en[name].length, key).toBeGreaterThan(0);
      expect(ar[name]).not.toMatch(/[A-Za-z]{2,}/);
      expect(en[desc]).toContain("one link for all your guests");
      expect(en[desc]).toContain("nothing to show at the door");
      expect(ar[desc]).toContain("رابط واحد لكل ضيوفكم");
      expect(ar[desc]).toContain("مفيش حاجة يورّوها عند الباب");
      expect(ar[desc]).not.toMatch(/[A-Za-z]{2,}/);
      // Starter card copy is human occasion language (slice B):
      // no internal badges on the guest-facing card.
      expect(en[starterDescKey(key)]).not.toContain("no QR");
      expect(ar[starterDescKey(key)]).not.toContain("من غير رمز دخول");
      expect(ar[starterNameKey(key)]).not.toMatch(/[A-Za-z]{2,}/);
      // Guest/door surfaces never see price or lock words in this copy.
      for (const text of [en[desc], ar[desc]]) {
        expect(text.toLowerCase()).not.toMatch(/price|pay|lock|سعر|دفع|قفل/);
      }
    }
  });
});
