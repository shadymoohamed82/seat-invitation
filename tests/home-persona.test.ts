/**
 * Persona-true signed-in /home (slice A).
 *
 * Pinned here:
 * - Derivation is honest: couple/family occasion types alone read
 *   personal (count never decides); any explicit business signal
 *   (company/conference type, typed client label, own hall,
 *   organization name, shared team events) reads business even
 *   beside personal occasions; no events / unlabelled types read
 *   starter — never a claimed couple, never empty business shells.
 * - ?view= is the deliberate door both ways; junk is ignored.
 * - Presentation follows: palette drops the halls jump when the
 *   section is absent, the event card drops the client-label
 *   editor in the personal view, the profile section is absent
 *   (not an empty shell) for a couple with none and personal-
 *   worded when they have one; the business view is unchanged.
 * - New copy is EN/AR pure, with no price/lock words.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getDict } from "@/lib/i18n";
import {
  deriveHomePersona,
  resolveHomeView,
  type HomePersonaInput,
} from "@/lib/shared/home-persona";
import { homePaletteItems } from "@/app/home/HomeCommandPalette";
import EventCard from "@/app/home/EventCard";
import HomeProfile from "@/app/home/HomeProfile";
import { assembleOrganizerHome, type HomeEvent } from "@/app/home/organizer-home";
import type { PublicEvent } from "@/features/events";
import type { OrganizerProfile } from "@/features/organizer";

Object.assign(globalThis, { React });
const en = getDict("en");
const ar = getDict("ar");
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

const base: HomePersonaInput = {
  events: [],
  hasOwnHalls: false,
  hasOrganization: false,
  hasSharedEvents: false,
};
const withTypes = (...types: (string | null)[]): HomePersonaInput => ({
  ...base,
  events: types.map((eventType) => ({ eventType, clientLabel: null })),
});

describe("deriveHomePersona — honest derivation", () => {
  it("a couple reads personal, however many of their occasions", () => {
    expect(deriveHomePersona(withTypes("wedding"))).toBe("personal");
    expect(deriveHomePersona(withTypes("engagement", "henna", "katb-kitab", "wedding"))).toBe("personal");
  });

  it("a family reads personal, year after year", () => {
    expect(deriveHomePersona(withTypes("birthday", "birthday", "graduation", "baby-shower"))).toBe("personal");
  });

  it("company and conference read business, even beside a wedding", () => {
    expect(deriveHomePersona(withTypes("annual-dinner"))).toBe("business");
    expect(deriveHomePersona(withTypes("conference"))).toBe("business");
    expect(deriveHomePersona(withTypes("wedding", "conference"))).toBe("business");
  });

  it("explicit business signals read business on personal types", () => {
    // A wedding planner who labels a client.
    expect(
      deriveHomePersona({
        ...base,
        events: [{ eventType: "wedding", clientLabel: "The Adel family" }],
      }),
    ).toBe("business");
    // A hall owner, an organization, a team member.
    expect(deriveHomePersona({ ...withTypes("wedding"), hasOwnHalls: true })).toBe("business");
    expect(deriveHomePersona({ ...withTypes("birthday"), hasOrganization: true })).toBe("business");
    expect(deriveHomePersona({ ...base, hasSharedEvents: true })).toBe("business");
    // A blank label is not a signal.
    expect(
      deriveHomePersona({
        ...base,
        events: [{ eventType: "wedding", clientLabel: "  " }],
      }),
    ).toBe("personal");
  });

  it("nothing honest to derive from reads starter", () => {
    expect(deriveHomePersona(base)).toBe("starter");
    expect(deriveHomePersona(withTypes(null))).toBe("starter");
    expect(deriveHomePersona(withTypes("custom", "standing-reception", "open-house"))).toBe("starter");
    // One unlabelled event beside a wedding: not claimed personal.
    expect(deriveHomePersona(withTypes("wedding", null))).toBe("starter");
  });
});

describe("resolveHomeView — everything available, nothing forced", () => {
  it("defaults follow the derivation; starter is calm", () => {
    expect(resolveHomeView("personal", undefined)).toBe("personal");
    expect(resolveHomeView("starter", undefined)).toBe("personal");
    expect(resolveHomeView("business", undefined)).toBe("business");
  });

  it("the deliberate door works both ways; junk is ignored", () => {
    expect(resolveHomeView("personal", "business")).toBe("business");
    expect(resolveHomeView("starter", "business")).toBe("business");
    expect(resolveHomeView("business", "personal")).toBe("personal");
    expect(resolveHomeView("personal", "clients")).toBe("personal");
    expect(resolveHomeView("business", "")).toBe("business");
    expect(resolveHomeView("business", null)).toBe("business");
  });
});

describe("presentation follows the variant", () => {
  it("palette: no halls jump when the section is absent", () => {
    const personal = homePaletteItems(en, true, [], false);
    expect(personal.map((i) => i.href)).not.toContain("#my-halls");
    const business = homePaletteItems(en, true, []);
    expect(business.map((i) => i.href)).toContain("#my-halls");
  });

  const card: HomeEvent = {
    id: "evt-1",
    eventType: "wedding",
    clientLabel: null,
    name: "Layla & Omar",
    date: "2027-06-11T20:00:00",
    venueName: null,
    venueId: null,
    state: "upcoming",
    counts: { invited: 10, confirmed: 4, arrived: 0 },
  };

  it("event card: no client-label editor in the personal view", () => {
    const html = renderToStaticMarkup(
      React.createElement(EventCard, {
        event: card,
        dict: en,
        lang: "en",
        showClientLabel: false,
      }),
    );
    expect(html).toContain("Layla");
    expect(html).not.toContain(en.homeClientLabel);
  });

  const profile: OrganizerProfile = {
    accountId: "acc-1",
    displayName: "Layla & Omar",
    displayNameAr: null,
    organizationName: null,
    organizationNameAr: null,
    logo: null,
    colours: null,
    contact: null,
    contactWhatsapp: null,
    contactEmail: null,
    showOnInvitations: true,
    defaultVenueId: null,
    defaultMealOptions: null,
    defaultMealOptionsAr: null,
    defaultDoorMode: null,
    defaultLanguage: null,
    createdAt: "2026-12-16T00:00:00Z",
    updatedAt: "2026-12-16T00:00:00Z",
  };

  it("profile: absent for a couple with none, personal words with one", () => {
    expect(
      renderToStaticMarkup(
        React.createElement(HomeProfile, { profile: null, dict: en, lang: "en", personal: true }),
      ),
    ).toBe("");
    const html = renderToStaticMarkup(
      React.createElement(HomeProfile, { profile, dict: en, lang: "en", personal: true }),
    );
    expect(html).toContain(en.homePersonalProfileTitle);
    expect(html).not.toContain(en.profileTitle);
    // Business view unchanged: the empty state still teaches.
    const business = renderToStaticMarkup(
      React.createElement(HomeProfile, { profile: null, dict: en, lang: "en" }),
    );
    expect(business).toContain(en.profileTitle);
    expect(business).toContain(en.profileSetUp);
  });

  it("assembleOrganizerHome carries the event type through", async () => {
    const visible = [
      {
        id: "evt-9",
        name: "Wedding",
        date: "2027-06-11T20:00:00",
        venueId: null,
        eventType: "wedding",
        numbersDeadline: null,
        guestCount: 0,
      } as unknown as PublicEvent & { guestCount: number },
    ];
    const home = await assembleOrganizerHome(visible, new Map(), async () => ({
      confirmed: 0,
      arrived: 0,
      pendingApproval: 0,
      pending: 0,
    }));
    expect(home.upcoming[0]?.eventType).toBe("wedding");
  });

  it("page wiring: business world gated, door both ways, signed-out intact", () => {
    const page = read("src/app/home/page.tsx");
    expect(page).toContain("deriveHomePersona");
    expect(page).toContain("{business && (");
    expect(page).toContain("<HomeBusiness");
    expect(page).toContain("showClientLabel={business}");
    expect(page).toContain("showHalls={business}");
    expect(page).toContain("personal={!business}");
    expect(page).toContain('"/home?view=business"');
    expect(page).toContain('"/home?view=personal"');
    // S5: title is Today for both variants (persona words in
    // subline + rooms, not a duplicate of My occasions/events).
    expect(page).toContain("TODAY_COPY[lang].title");
    // Signed-out home is not this slice: anchors + sign-in stay.
    expect(page).toContain("<HomeSignedOutAnchors");
    expect(page).toContain("<HomeSignInForm");
    // Guest/door never see the persona machinery.
    for (const f of ["src/components/InviteFlow.tsx", "src/app/door/page.tsx"]) {
      expect(read(f), f).not.toContain("home-persona");
    }
  });
});

describe("EN/AR purity for persona-home copy", () => {
  it("new keys exist in both dicts, one language each, no price/lock", () => {
    const keys = [
      "homePersonalTitle",
      "homePersonalWhat",
      "homeStarterWhat",
      "homePersonalNav",
      "homePersonalProfileTitle",
      "homePersonalProfileWhat",
      "homeOrganizerDoorWhat",
      "homeOrganizerDoorAction",
      "homePersonalDoorWhat",
      "homePersonalDoorAction",
    ] as const;
    for (const k of keys) {
      expect(en[k], `en ${k}`).toBeTruthy();
      expect(ar[k], `ar ${k}`).toBeTruthy();
      expect(en[k], `en ${k}`).not.toMatch(/[؀-ۿ]/);
      expect(ar[k], `ar ${k}`).toMatch(/[؀-ۿ]/);
      expect(ar[k], `ar ${k}`).not.toMatch(/[A-Za-z]/);
      expect(`${en[k]} ${ar[k]}`).not.toMatch(/price|pay|lock|سعر|ادفع|قفل/i);
    }
  });
});
