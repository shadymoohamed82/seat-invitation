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
import { listBuiltinTemplates } from "@/features/templates";
import { sampleForKey } from "@/lib/shared/template-sample";
import { getDict } from "@/lib/i18n";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("focus order (pure)", () => {
  it("core four first, quiet occasions named, nothing deleted", () => {
    expect(CORE_PERSONA_IDS).toEqual(["weddings", "companies", "conferences", "halls"]);
    expect(PERSONAS.map((p) => p.id).sort()).toEqual([...CORE_PERSONA_IDS].sort());
    expect(CORE_STARTER_KEYS).toEqual(["wedding", "annual-dinner", "conference"]);
    expect(QUIET_OCCASION_KEYS).toEqual([
      "engagement", "katb-kitab", "henna", "birthday", "graduation", // no baby on the niche surface (2026-12-17)
    ]);
    // Quiet, not deleted: every quiet occasion keeps its starter/sample
    // entry (simplify1: occasions-door lib deleted, truth pinned direct).
    const starters = new Set(listBuiltinTemplates().map((t) => t.id));
    for (const key of QUIET_OCCASION_KEYS) {
      expect(starters.has(`builtin-${key}`), key).toBe(true);
      expect(sampleForKey(key), key).not.toBeNull();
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
    expect(at('data-entrance="organizing"')).toBeGreaterThan(-1);
    expect(at("data-entrances")).toBeLessThan(at("<PublicFooter")); // Coherence36 one footer
    // Slice B dedupe supersedes check5-B order: doors first,
    // then the one (company) proof; never repeated after occasions.
    expect(at("data-live-demo-artefact")).toBeLessThan(at("data-entrances")); // proof in hero
    // Slice 2: returning organizer signs in from the top bar.
    expect(page).toContain("Start organizing"); // organizing door step
    expect(page).toContain("<PublicHeader"); // Detail30: sign-in in the one header
  });

  it("band is one door into the organizer home; tiles live on /home", () => {
    // Simplify1: band component deleted; organizing entrance is the door.
    const src = read("src/app/page.tsx");
    expect(src).toContain('localizedHref("/home", lang)');
    // Comprehension round: anchor tiles duplicated doors+journey on
    // the landing; the divisions themselves live labelled on /home.
    for (const href of ["/home#clients", "/home#calendar", "/home#my-halls", "/home#team", "/home#repeat"]) {
      expect(src, href).not.toContain(`"${href}"`);
    }
    // Slice B dedupe + simplify1: persona doors told once in the
    // gallery, not repeated as nav links here.
    expect(src).not.toContain("/templates?persona=");
    expect(src).not.toContain('href="/team"'); // flag-off route 404s; home anchor is honest
  });

  it("occasions door is collapsed/quiet and does not re-sell the wedding core door", () => {
    // Simplify1: OccasionsDoor deleted (unmounted); quiet occasions
    // keep starter/sample entries in the gallery (pinned above).
    const src = read("src/app/page.tsx");
    expect(src).not.toContain("<OccasionsDoor");
    expect(QUIET_OCCASION_KEYS).not.toContain("wedding");
  });
});

describe("gallery: core family first, quiet families collapsed", () => {
  it("family order: masterpieces, organizing, then quiet traditions; no baby", () => {
    const page = read("src/app/templates/page.tsx");
    const lib = read("src/lib/shared/reimagine.ts");
    const at = (s: string) => lib.indexOf(s);
    expect(at("MASTERPIECE_KEYS")).toBeGreaterThan(-1);
    expect(at("MASTERPIECE_KEYS")).toBeLessThan(at("ORGANIZING_KEYS"));
    expect(at("ORGANIZING_KEYS")).toBeLessThan(at("QUIET_TRADITION_KEYS"));
    expect(lib).not.toContain('"baby-shower"');
    // S3: families/quiet shelf left the public gallery entirely.
    expect(page).not.toContain("data-gallery-family");
    expect(page).toContain("galleryKeysForPersona");
    expect(page).toContain("data-organizing-entrance");
    // Organizer entry on the gallery too. 390px audit
    // 2026-12-22 superseded HostHeader here: the signed-in
    // spine read as an app bottom-nav to strangers, so the
    // gallery wears the public header (brand home + sign-in
    // + toggles) and the organizing entrance stays a named
    // 44px link — organizer journey visible, no app chrome.
    expect(page).toContain("<PublicHeader");
    expect(page).toContain("<PublicHeader"); // Detail30: sign-in in the one header
    expect(page).toContain('data-organizing-entrance className="quiet-link inline-flex min-h-11');
    expect(page).not.toContain("<HostHeader");
    expect(page).not.toContain("<OrganizerNav");
  });
});

describe("account home is the business home", () => {
  it("signed-in order: business sections before the event division", () => {
    // S5 Today: hero/needs/occasions first, business room below.
    const page = read("src/app/home/page.tsx");
    const at = (s: string) => page.indexOf(s);
    expect(at("<HomeBusiness\n")).toBeGreaterThan(at('id="events"'));
    expect(page).toContain("TODAY_COPY[lang].title");
    expect(page).toContain('id="events"');
  });

  it("business home names clients, calendar, halls, team, repeat with anchors", () => {
    const src = read("src/app/home/HomeBusiness.tsx");
    for (const id of ['id="clients"', 'id="calendar"', 'id="team"', 'id="repeat"']) {
      expect(src, id).toContain(id);
    }
    // Design42 S5: nav chips deleted — the asset rows themselves
    // carry the anchors; #events links stay, #my-halls is the
    // halls row in HomeHalls.
    for (const asset of ["calendar", "clients", "team", "repeat"]) {
      expect(src, asset).toContain(`asset="${asset}"`);
    }
    expect(src).toContain('"#events"');
    expect(src).not.toContain("<HomeBusinessNav");
    expect(read("src/app/home/HomeHalls.tsx")).toContain('id="my-halls"');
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
      "organizerBandWhat", "organizerTileClients",
      "organizerTileClientsWhat", "organizerTileCalendar",
      "organizerTileCalendarWhat",
      "organizerTileTeam", "organizerTileTeamWhat",
      "organizerTileRepeat", "organizerTileRepeatWhat",
      "organizerHomeWhat",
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
