/**
 * Slice I — focus-cut + organizer front-and-centre (Shady
 * 2026-12-15 13:00-13:01 EET): henna/strange occasions are quiet
 * options, not deleted; core wedding/company/conference/halls
 * first everywhere; the organizer world (account home, clients,
 * halls, calendar, team, repeat nights) is a visible journey,
 * not buried in a footer link.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CORE_PERSONA_IDS,
  CORE_STARTER_KEYS,
  QUIET_OCCASION_KEYS,
  calendarStrip,
  clientsRollup,
  repeatCandidates,
} from "@/lib/shared/focus-order";
import { PERSONAS } from "@/lib/shared/persona-front-door";
import { OCCASIONS } from "@/lib/shared/occasions-door";
import { getDict } from "@/lib/i18n";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("focus order (pure)", () => {
  it("core four first, quiet occasions named, nothing deleted", () => {
    expect(CORE_PERSONA_IDS).toEqual(["weddings", "companies", "conferences", "halls"]);
    expect(PERSONAS.map((p) => p.id).sort()).toEqual([...CORE_PERSONA_IDS].sort());
    expect(CORE_STARTER_KEYS).toEqual(["wedding", "annual-dinner", "conference"]);
    expect(QUIET_OCCASION_KEYS).toEqual([
      "engagement", "katb-kitab", "henna", "birthday", "graduation", "baby-shower",
    ]);
    // Quiet, not deleted: every quiet occasion keeps its starter/sample entry.
    for (const key of QUIET_OCCASION_KEYS) {
      expect(OCCASIONS.some((o) => o.key === key), key).toBe(true);
    }
  });

  it("clients rollup: per client, upcoming first, next night named", () => {
    const rows = clientsRollup([
      { id: "1", name: "A", date: "2027-02-01T19:00:00", clientLabel: "Acme", state: "upcoming" },
      { id: "2", name: "B", date: "2027-01-10T19:00:00", clientLabel: "Acme", state: "upcoming" },
      { id: "3", name: "C", date: "2026-11-01T19:00:00", clientLabel: "Acme", state: "finished" },
      { id: "4", name: "D", date: "2027-03-01T19:00:00", clientLabel: null, state: "upcoming" },
      { id: "5", name: "E", date: "2026-10-01T19:00:00", clientLabel: "Beta", state: "finished" },
    ]);
    expect(rows.map((r) => r.label)).toEqual(["Acme", "Beta"]);
    expect(rows[0]).toMatchObject({ upcoming: 2, finished: 1, nextDate: "2027-01-10T19:00:00" });
    expect(rows[1]).toMatchObject({ upcoming: 0, finished: 1, nextDate: null });
  });

  it("calendar strip: upcoming only, soonest first, month-grouped, capped", () => {
    const strip = calendarStrip([
      { id: "2", name: "B", date: "2027-02-02T19:00:00", clientLabel: null, state: "upcoming" },
      { id: "1", name: "A", date: "2027-01-10T19:00:00", clientLabel: null, state: "tonight" },
      { id: "3", name: "C", date: "2026-12-01T19:00:00", clientLabel: null, state: "finished" },
      { id: "4", name: "D", date: "2027-01-20T19:00:00", clientLabel: null, state: "upcoming" },
    ]);
    expect(strip.map((g) => g.monthKey)).toEqual(["2027-01", "2027-02"]);
    expect(strip[0].items.map((i) => i.id)).toEqual(["1", "4"]);
  });

  it("repeat candidates: most recent finished nights, capped", () => {
    const rows = repeatCandidates([
      { id: "old", name: "Old", date: "2025-01-01T19:00:00", clientLabel: null, state: "finished" },
      { id: "new", name: "New", date: "2026-12-01T19:00:00", clientLabel: null, state: "finished" },
      { id: "up", name: "Up", date: "2027-01-01T19:00:00", clientLabel: null, state: "upcoming" },
    ], 1);
    expect(rows.map((r) => r.id)).toEqual(["new"]);
  });
});

describe("landing + nav: organizer prominent, core first, occasions quiet", () => {
  it("landing order: quiet returning link, core doors, proof, organizer band, journey, quiet occasions", () => {
    const page = read("src/app/page.tsx");
    const at = (s: string) => page.indexOf(s);
    expect(page).not.toContain("<OrganizerNav");
    expect(at("data-returning-organizer")).toBeGreaterThan(-1);
    expect(at("data-returning-organizer")).toBeLessThan(at("<PersonaCards"));
    expect(at("<PersonaCards")).toBeLessThan(at("<OrganizerBand"));
    expect(at("<OrganizerBand")).toBeLessThan(at("<SelfServeJourney"));
    expect(at("<SelfServeJourney")).toBeLessThan(at("<OccasionsDoor"));
    // Slice B dedupe supersedes check5-B order: doors first,
    // then the one (company) proof; never repeated after occasions.
    expect(at("data-live-demo-artefact")).toBeLessThan(at("<PersonaCards")); // leap: proof in hero
    expect(at("data-live-demo-artefact")).toBeLessThan(at("<OrganizerBand"));
    // Returning organizer named under the masthead, not buried in footer.
    expect(page).toContain("dict.navOrganizerHome");
    expect(page).not.toContain("dict.landingHostSignIn");
  });

  it("band is one door into the organizer home; tiles live on /home", () => {
    const src = read("src/components/OrganizerFrontDoor.tsx");
    expect(src).toContain('href="/home"');
    // Comprehension round: anchor tiles duplicated doors+journey on
    // the landing; the divisions themselves live labelled on /home.
    for (const href of ["/home#clients", "/home#calendar", "/home#my-halls", "/home#team", "/home#repeat"]) {
      expect(src, href).not.toContain(`"${href}"`);
    }
    // Slice B dedupe: persona doors told once (PersonaCards via
    // persona-front-door), not repeated as nav links here.
    expect(src).not.toContain("/templates?persona=");
    expect(src).not.toContain('href="/team"'); // flag-off route 404s; home anchor is honest
  });

  it("occasions door is collapsed/quiet and does not re-sell the wedding core door", () => {
    const src = read("src/components/OccasionsDoor.tsx");
    expect(src).toContain("<details");
    expect(src).toContain("QUIET_OCCASION_KEYS");
    expect(src).toContain("occasionsQuietTitle");
  });
});

describe("gallery: core family first, quiet families collapsed", () => {
  it("family order in page: core, then quiet couple, then quiet family", () => {
    const page = read("src/app/templates/page.tsx");
    const at = (s: string) => page.indexOf(s);
    expect(at("galleryCoreTitle")).toBeGreaterThan(-1);
    expect(at("galleryCoreTitle")).toBeLessThan(at("occasionsCoupleTitle"));
    expect(at("occasionsCoupleTitle")).toBeLessThan(at("occasionsFamilyTitle"));
    // Core keys lead; henna lives only in the quiet couple family.
    expect(at('"wedding"')).toBeLessThan(at('"henna"'));
    expect(at('"annual-dinner"')).toBeLessThan(at('"henna"'));
    expect(at('"conference"')).toBeLessThan(at('"birthday"'));
    expect(page).toContain("<details");
    expect(page).toContain("galleryQuietTitle");
    // Organizer entry on the gallery too — clarity round: the
    // shared wayfinding frame inside HostHeader replaced the
    // duplicate OrganizerNav here (one nav system, not two).
    expect(page).toContain("<HostHeader");
    expect(page).not.toContain("<OrganizerNav");
  });
});

describe("account home is the business home", () => {
  it("signed-in order: business sections before the event division", () => {
    const page = read("src/app/home/page.tsx");
    const at = (s: string) => page.indexOf(s);
    expect(at("<HomeBusiness")).toBeGreaterThan(-1);
    expect(at("<HomeBusiness")).toBeLessThan(at("<HomeDivision"));
    expect(page).toContain("dict.organizerHomeTitle");
    expect(page).toContain('id="events"');
  });

  it("business home names clients, calendar, halls, team, repeat with anchors", () => {
    const src = read("src/app/home/HomeBusiness.tsx");
    for (const id of ['id="clients"', 'id="calendar"', 'id="team"', 'id="repeat"']) {
      expect(src, id).toContain(id);
    }
    for (const href of ["#events", "#clients", "#calendar", "#my-halls", "#team", "#repeat"]) {
      expect(src, href).toContain(`"${href}"`);
    }
    expect(src).toContain("/duplicate");
    expect(src).toContain("teamEnabled");
  });
});

describe("EN/AR purity for slice-I copy", () => {
  it("new keys exist in both dicts, one language each, no price/lock", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    const keys = [
      "navOrganizerHome", "organizerBandEyebrow", "organizerBandTitle",
      "organizerBandWhat", "organizerBandCta", "organizerTileClients",
      "organizerTileClientsWhat", "organizerTileCalendar",
      "organizerTileCalendarWhat", "organizerTileHalls",
      "organizerTileHallsWhat", "organizerTileTeam", "organizerTileTeamWhat",
      "organizerTileRepeat", "organizerTileRepeatWhat", "occasionsQuietTitle",
      "occasionsQuietWhat", "galleryCoreTitle", "galleryQuietTitle",
      "galleryQuietWhat", "organizerHomeTitle", "organizerHomeWhat",
      "homeClientsTitle", "homeClientsWhat", "homeClientsEmpty",
      "homeClientNights", "homeCalendarTitle", "homeCalendarWhat",
      "homeCalendarEmpty", "homeRepeatTitle", "homeRepeatWhat",
      "homeRepeatEmpty", "homeTeamTitle", "homeTeamWhat", "homeTeamOff",
      "homeTeamOpen", "homeBusinessNavLabel",
    ] as const;
    for (const k of keys) {
      expect(en[k], `en ${k}`).toBeTruthy();
      expect(ar[k], `ar ${k}`).toBeTruthy();
      expect(en[k], `en ${k}`).not.toMatch(/[؀-ۿ]/);
      expect(ar[k], `ar ${k}`).toMatch(/[؀-ۿ]/);
      expect(`${en[k]} ${ar[k]}`).not.toMatch(/price|pay|lock|سعر|ادفع|قفل/i);
    }
  });
});
