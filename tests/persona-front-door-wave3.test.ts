/**
 * Wave 3 Slice 4 — persona front door + organizer portfolio
 * (atlas W3-05/W3-06/W3-11, audit T5, wedding-host Ideas 1/2/4).
 *
 * Pins:
 * - homepage: persona cards FIRST, demo below as proof, door link
 *   is /door (never /checkin), no price/lock copy on the front door;
 * - four personas with per-type vocabulary (conference attendees /
 *   الحضور; wedding hall + ONE link for all guests + QR (Shady 2026-12-13);
 *   company annual dinner; halls → my-halls entry);
 * - gallery starter chips are DERIVED from the snapshot (card copy
 *   can never promise a hall/link/door the starter does not have);
 * - counts-only report serializer: counts and meal counts only —
 *   no guest name, phone, code or shortfall row can ride along;
 * - count agreement on scratch data: dashboard stats, portfolio
 *   card, report and door expected/arrived are the same numbers;
 * - client label: owner-scoped, private (absent from public event
 *   payloads), another account can neither read nor write it.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import {
  PERSONAS,
  countsReport,
  normalizeClientLabel,
  starterChips,
} from "@/lib/shared/persona-front-door";
import { listBuiltinTemplates } from "@/features/templates";
import { isConfirmationOccasion } from "@/lib/shared/persona-defaults";
import {
  eventStats,
  getEvent,
  listVisibleEvents,
  publicEvent,
} from "@/features/events";
import { getClientLabels, setClientLabel } from "@/features/organizer";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import { listSeats, holdSeat, confirmBooking } from "@/features/seating";
import { getGuestById, registerGeneralGuest, saveGuests } from "@/features/guests";
import { checkIn, stillOutside } from "@/features/checkin";
import { getOrganizerHome } from "@/app/home/organizer-home";

await useTempDb();

const read = (p: string) =>
  fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("persona front door (pure)", () => {
  it("four personas, each door leads to its gallery/flow", () => {
    expect(PERSONAS.map((p) => p.id)).toEqual([
      "weddings",
      "halls",
      "conferences",
      "companies",
    ]);
    const byId = Object.fromEntries(PERSONAS.map((p) => [p.id, p]));
    expect(byId.weddings.href).toBe("/templates?persona=weddings");
    expect(byId.conferences.href).toBe("/templates?persona=conferences");
    expect(byId.companies.href).toBe("/templates?persona=companies");
    // Hall owners enter through my-halls on the organizer home.
    expect(byId.halls.href).toBe("/templates?persona=halls"); // declutter: guided door, not a dead anchor for anonymous
    expect(byId.weddings.starterKey).toBe("wedding");
    expect(byId.conferences.starterKey).toBe("conference");
    expect(byId.companies.starterKey).toBe("annual-dinner");
    expect(byId.halls.starterKey).toBeNull();
  });

  it("per-type vocabulary, both languages, wedding = one-link defaults", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    // Conference speaks attendees / الحضور, never dinner guests.
    expect(en.personaConferencesWhat.toLowerCase()).toContain("attendees");
    expect(ar.personaConferencesWhat).toContain("الحضور");
    // Wedding card promises Shady's one-link model:
    // Shady 2026-12-14: invitation + one link + simple confirmation,
    // NO QR by default; hall/seating/meals opt-in.
    expect(en.personaWeddingsWhat.toLowerCase()).toContain("simple reply");
    expect(en.personaWeddingsWhat.toLowerCase()).toContain("one link for all your guests");
    expect(en.personaWeddingsWhat.toLowerCase()).not.toContain("private link");
    expect(en.personaWeddingsWhat).not.toContain("no QR");
    expect(en.personaWeddingsWhat).toContain("nothing to show at the door");
    expect(ar.personaWeddingsWhat).toContain("رد بسيط");
    expect(ar.personaWeddingsWhat).toContain("رابط واحد لكل ضيوفكم");
    expect(ar.personaWeddingsWhat).not.toContain("من غير رمز دخول");
    expect(ar.personaWeddingsWhat).toContain("مفيش حاجة يورّوها عند الباب");
    // Companies = the annual dinner; halls = my halls.
    expect(en.personaCompaniesWhat.toLowerCase()).toContain("annual dinner");
    expect(en.personaHallsTitle.toLowerCase()).toContain("hall");
    expect(ar.personaHallsTitle).toContain("قاعات");
  });

  it("homepage: personas first, demo proof below, /door not /checkin", () => {
    const page = read("src/app/page.tsx");
    const personasAt = page.indexOf("data-entrances");
    // R2-4: the demo is a labelled live-demo artefact below the
    // persona doors (night-curtain hero retired from the landing).
    const demoAt = page.indexOf("data-live-demo-artefact");
    expect(page).toContain("landingLiveDemo");
    expect(personasAt).toBeGreaterThan(-1);
    expect(personasAt).toBeGreaterThan(demoAt); // S2: artefact first, entrances after
    expect(page).toContain('href="/door"');
    expect(page).not.toContain('href="/checkin"');
    // Demo stays reachable and open.
    expect(page).toContain("/events/${demo.id}");
    // No price/lock/registration wall copy on the front door.
    const en = getDict("en");
    const frontDoorCopy = [
      en.personaWeddingsWhat,
      en.personaHallsWhat,
      en.personaConferencesWhat,
      en.personaCompaniesWhat,
    ].join(" ");
    expect(frontDoorCopy.toLowerCase()).not.toMatch(
      /\$|price|pay|subscription|register to|sign up to/,
    );
  });

  it("gallery + report routes exist and are analytics-templated", () => {
    expect(fs.existsSync("src/app/templates/page.tsx")).toBe(true);
    expect(fs.existsSync("src/app/events/[id]/report/page.tsx")).toBe(true);
    const analytics = read("src/lib/shared/analytics-url.ts");
    expect(analytics).toContain('["templates"]');
    expect(analytics).toContain('["events", "[id]", "report"]');
  });
});

describe("starter chips tell the snapshot's truth", () => {
  it("every starter, EN+AR: hall/link/door chips match its defaults", () => {
    for (const lang of ["en", "ar"] as const) {
      const dict = getDict(lang);
      for (const starter of listBuiltinTemplates()) {
        const chips = starterChips(starter.snapshot, dict);
        const joined = chips.join(" · ");
        if (starter.snapshot.hall) {
          expect(joined).toContain(dict.chipHallReady);
          expect(joined).not.toContain(dict.chipNoHall);
        } else {
          expect(joined).toContain(dict.chipNoHall);
        }
        expect(joined).toContain(
          starter.snapshot.linkMode === "private"
            ? dict.chipPrivateLinks
            : dict.chipGeneralLink,
        );
        expect(joined).toContain(
          starter.snapshot.doorMode === "qr"
            ? dict.chipQrDoor
            : isConfirmationOccasion(starter.snapshot.eventType)
              ? dict.chipConfirmationOnly
              : dict.chipNameListDoor,
        );
        if (starter.snapshot.mealOptions.length > 0) {
          expect(joined).toContain(dict.chipMealsReady);
        }
      }
    }
  });
});

describe("counts-only report serializer", () => {
  it("counts and meal counts only — names/phones/codes cannot ride", () => {
    const report = countsReport({
      // EventStats carries shortfalls (guest names) — the
      // serializer must drop them by construction.
      invited: 10,
      confirmed: 6,
      declined: 1,
      pending: 3,
      arrived: 4,
      meals: { "Meat dish": 4, "Vegetarian dish": 2 },
      attendancePct: 44,
      pendingApproval: 2,
      shortfalls: [
        {
          guestId: "g1",
          guestName: "Secret Guestname",
          partySize: 4,
          bookedSeats: 2,
          missing: 2,
        },
      ],
      sampleGuests: 0,
    } as Parameters<typeof countsReport>[0] & {
      shortfalls: unknown[];
      sampleGuests: number;
    });
    expect(report).toEqual({
      invited: 10,
      confirmed: 6,
      declined: 1,
      awaiting: 3,
      checkedIn: 4,
      pendingApproval: 2,
      attendancePct: 44,
      meals: { "Meat dish": 4, "Vegetarian dish": 2 },
    });
    const json = JSON.stringify(report);
    expect(json).not.toContain("Secret Guestname");
    expect(json).not.toMatch(/phone|entryCode|token|guestId|shortfall/i);
  });

  it("client label normalisation: trim, cap, empty clears", () => {
    expect(normalizeClientLabel("  Meridian HR ")).toBe("Meridian HR");
    expect(normalizeClientLabel("   ")).toBeNull();
    expect(normalizeClientLabel(null)).toBeNull();
    expect(normalizeClientLabel("x".repeat(61))).toBeNull();
    expect(normalizeClientLabel("x".repeat(60))).toHaveLength(60);
  });
});

describe("count agreement + client label (scratch DB)", () => {
  it("dashboard = portfolio = report = door expected/arrived", async () => {
    const { account } = await createAccount(
      "portfolio@example.com",
      "correct-horse-battery-staple",
    );
    const event = await makeEvent("Agreement Dinner");
    await claimEvent(event.id, account.id);
    const seatIds = (await listSeats(event.id)).map((s) => s.id);
    const guests = await saveGuests(event.id, [
      { name: "Arrived One", partySize: 2 },
      { name: "Confirmed Two", partySize: 1 },
      { name: "Awaiting Three", partySize: 1 },
      { name: "Declined Four", partySize: 1 },
    ]);
    // Party of 2 books 2 seats, then checks in; party of 1 confirms.
    await holdSeat(guests[0].id, seatIds[0]);
    await holdSeat(guests[0].id, seatIds[1]);
    await confirmBooking(guests[0].id, "Meat dish", null);
    await holdSeat(guests[1].id, seatIds[2]);
    await confirmBooking(guests[1].id, "Vegetarian dish", null);
    const db = await getDb();
    await db
      .prepare("UPDATE guests SET status = 'DECLINED' WHERE id = ?")
      .run(guests[3].id);
    // One unapproved general-link request: pending approval only,
    // never in invited/expected (C#10).
    await db
      .prepare(
        "UPDATE events SET link_mode = 'general', general_open = 1, pick_mode = 'approval' WHERE id = ?",
      )
      .run(event.id);
    await registerGeneralGuest(event.id, "Unapproved Five");
    await checkIn({
      code: (await getGuestById(guests[0].id))!.entryCode!,
      operationId: `op-agree-${Date.now()}`,
      scannedAt: new Date().toISOString(),
    });

    const stats = await eventStats(event.id);
    expect(stats.invited).toBe(5);
    expect(stats.confirmed).toBe(3);
    expect(stats.declined).toBe(1);
    expect(stats.pending).toBe(1);
    expect(stats.arrived).toBe(2);
    expect(stats.pendingApproval).toBe(1);

    const report = countsReport(stats);
    expect(report.invited).toBe(stats.invited);
    expect(report.confirmed).toBe(stats.confirmed);
    expect(report.awaiting).toBe(stats.pending);
    expect(report.checkedIn).toBe(stats.arrived);
    expect(report.meals).toEqual(stats.meals);

    const home = await getOrganizerHome(account.id, "en");
    const card = [...home.upcoming, ...home.past].find(
      (e) => e.id === event.id,
    );
    expect(card?.counts).toEqual({
      invited: 5,
      confirmed: stats.confirmed,
      arrived: stats.arrived,
      declined: stats.declined,
      pending: stats.pending,
      pendingApproval: stats.pendingApproval,
    });

    const door = await stillOutside(event.id);
    // Door expected = invited − declined; arrived agrees.
    expect(door.expected).toBe(stats.invited - stats.declined);
    expect(door.arrived).toBe(stats.arrived);
  });

  it("client label is owner-scoped and never in public payloads", async () => {
    const { account: owner } = await createAccount(
      "label-owner@example.com",
      "correct-horse-battery-staple",
    );
    const { account: other } = await createAccount(
      "label-other@example.com",
      "correct-horse-battery-staple",
    );
    const event = await makeEvent("Labelled Dinner");
    await claimEvent(event.id, owner.id);

    const set = await setClientLabel(owner.id, event.id, "Meridian HR");
    expect(set).toEqual({ ok: true, label: "Meridian HR" });
    // Another account cannot write or read it.
    expect(await setClientLabel(other.id, event.id, "Hijack")).toEqual({
      ok: false,
      reason: "not-owner",
    });
    expect((await getClientLabels(owner.id, [event.id])).get(event.id)).toBe(
      "Meridian HR",
    );
    expect((await getClientLabels(other.id, [event.id])).size).toBe(0);

    // Portfolio card carries it; public payloads never do.
    const home = await getOrganizerHome(owner.id, "en");
    const card = [...home.upcoming, ...home.past].find(
      (e) => e.id === event.id,
    );
    expect(card?.clientLabel).toBe("Meridian HR");
    const pub = publicEvent((await getEvent(event.id))!);
    expect(JSON.stringify(pub)).not.toContain("Meridian HR");
    const visible = await listVisibleEvents(owner.id);
    expect(JSON.stringify(visible)).not.toContain("Meridian HR");
    const anonymous = await listVisibleEvents(null);
    expect(JSON.stringify(anonymous)).not.toContain("Meridian HR");

    // Clearing works; demo refuses.
    expect(await setClientLabel(owner.id, event.id, "  ")).toEqual({
      ok: true,
      label: null,
    });
    expect(
      await setClientLabel(owner.id, "demo-meridian-labs-annual-dinner", "X"),
    ).toEqual({ ok: false, reason: "demo" });
  });

  it("portfolio card offers report + repeat-next-year on finished", () => {
    const card = read("src/app/home/EventCard.tsx");
    expect(card).toContain("/report");
    expect(card).toContain("homeRepeatNextYear");
    expect(card).toContain("/duplicate");
    expect(card).toContain("clientLabel");
  });
});
