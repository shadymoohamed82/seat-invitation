/**
 * Template snapshot golden test (feature boundaries, step 2, 2d).
 *
 * The snapshot assembly of createTemplateFromEvent is the part the
 * 2d split touches: hall + rules + settings must come out
 * BYTE-IDENTICAL after the split into named steps. These three
 * goldens (seated rich event, seating-off hall, hall-less event)
 * were captured from the pre-split function and are asserted with
 * toEqual against the whole snapshot object — any drift in a field,
 * a table, a count or a label fails here, not silently in a
 * customer's next-year dinner. The AI event-creation build reads
 * these same snapshots by template name, so the shape is a contract
 * with a landed consumer, not an internal detail.
 *
 * Golden update 2026-12-17 (quality-proof adjudication): the two
 * 20-seat long tables in the SEATED golden now carry "hPct": 42.
 * That is the intended geometry contract, not drift —
 * normalizeLayoutGeometry derives hPct from seat count
 * (20 x 2.1% spacing) at every storage boundary and templates.ts
 * deliberately copies it into the snapshot, so a template applied
 * next year draws the same table footprint. The old golden
 * predated that field; pinning the exact value is stronger than
 * the stale absence. Named asymmetry for the templates owner: the
 * seating-OFF golden still has no hPct (design-layout path does
 * not normalize); it heals on the next layout read/write, but the
 * two snapshot shapes should not differ silently forever.
 */
import { describe, expect, it } from "vitest";
import { useTempDb } from "./setup";
import {
  createEvent,
  getEvent,
  updateEventSettings,
} from "@/features/events";
import {
  listTablesWithSeats,
  setEventSeating,
} from "@/features/seating";
import { getVenue } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { assignSeatToGuest, declineInvitation } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { addSeatingRule } from "@/features/seating";
import { addKeepApart } from "@/features/seating";
import { provisionHostSecret } from "@/lib/host-auth";
import { provisionRecoveryCode } from "@/lib/host-recovery";
import { newOperationId } from "@/lib/tokens";
import { createTemplateFromEvent, type TemplateRuleSummary } from "@/features/templates";

await useTempDb();

async function makeGoldenEvent(name: string, assignSeats = true) {
  const event = await createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
    linkMode: "general",
    generalOpen: false,
    seatCap: 150,
    mealOptions: ["Meat dish", "Vegetarian dish", "Fish"],
    mealOptionsAr: ["طبق لحم", "طبق نباتي", "سمك"],
    inviteText: "Welcome to our dinner!",
    customQuestions: ["Any food allergies?"],
    pickMode: "approval",
    doorMode: "name-list",
    numbersDeadline: "2027-03-01T19:00:00",
  });
  await updateEventSettings(event.id, {
    themeOverride: (await getVenue("metropolitan-ballroom"))!.theme,
    approvalExpectation: "We approve invitations every evening.",
    autoApproveClean: true,
    doorPin: "1234",
  });
  const source = (await getEvent(event.id))!;
  await provisionHostSecret(source.id);
  await provisionRecoveryCode(source.id);
  const [arrived, booked, declined] = await saveGuests(source.id, [
    { name: "Arrived Guest", partySize: 2 },
    { name: "Booked Guest", partySize: 1 },
    { name: "Declined Guest", partySize: 1 },
  ]);
  if (assignSeats) {
    const seats = await listTablesWithSeats(source.id);
    await assignSeatToGuest(source.id, arrived.id, seats[0].seats[0].id);
    await assignSeatToGuest(source.id, booked.id, seats[0].seats[1].id);
    await checkIn({
      operationId: newOperationId(),
      code: arrived.entryCode!,
      scannedAt: "2027-03-12T19:30:00.000Z",
    });
  }
  await declineInvitation(declined.id);
  await addSeatingRule(source.id, "must_together", arrived.id, booked.id);
  await addSeatingRule(source.id, "vip_near_stage", arrived.id, null);
  await addKeepApart(source.id, booked.id, declined.id);
  return (await getEvent(source.id))!;
}


const GOLDEN_SEATED_SNAPSHOT = {
  "hall": {
    "venueId": "grand-hall",
    "venueName": "The Grand Hall",
    "isCustom": false,
    "hallType": null,
    "layout": [
      {
        "label": "T-01",
        "kind": "round",
        "x": 37,
        "y": 20,
        "vip": true,
        "seats": 10
      },
      {
        "label": "T-02",
        "kind": "round",
        "x": 63,
        "y": 20,
        "vip": true,
        "seats": 10
      },
      {
        "label": "T-03",
        "kind": "round",
        "x": 24,
        "y": 42,
        "vip": false,
        "seats": 10
      },
      {
        "label": "T-04",
        "kind": "round",
        "x": 24,
        "y": 61,
        "vip": false,
        "seats": 10
      },
      {
        "label": "T-05",
        "kind": "round",
        "x": 24,
        "y": 80,
        "vip": false,
        "seats": 10
      },
      {
        "label": "T-06",
        "kind": "round",
        "x": 76,
        "y": 42,
        "vip": false,
        "seats": 10
      },
      {
        "label": "T-07",
        "kind": "round",
        "x": 76,
        "y": 61,
        "vip": false,
        "seats": 10
      },
      {
        "label": "T-08",
        "kind": "round",
        "x": 76,
        "y": 80,
        "vip": false,
        "seats": 10
      },
      {
        "label": "T-09",
        "kind": "long",
        "x": 6.5,
        "y": 61,
        "vip": false,
        "seats": 20,
        "hPct": 42
      },
      {
        "label": "T-10",
        "kind": "long",
        "x": 93.5,
        "y": 61,
        "vip": false,
        "seats": 20,
        "hPct": 42
      }
    ],
    "theme": {
      "bg": "#FAF6EF",
      "surface": "#FFFDF8",
      "ink": "#3B2A1E",
      "muted": "#6B543F",
      "gold": "#C9A227",
      "goldDeep": "#B08D3C",
      "burgundy": "#6D1A2D"
    },
    "features": null,
    "photo": null
  },
  "mealOptions": [
    "Meat dish",
    "Vegetarian dish",
    "Fish"
  ],
  "mealOptionsAr": [
    "طبق لحم",
    "طبق نباتي",
    "سمك"
  ],
  "linkMode": "general",
  "generalOpen": false,
  "seatCap": 150,
  "pickMode": "approval",
  "autoApproveClean": true,
  "inviteText": "Welcome to our dinner!",
  "customQuestions": [
    "Any food allergies?"
  ],
  "themeOverride": {
    "bg": "#26292D",
    "surface": "#31363C",
    "ink": "#F2EDE3",
    "muted": "#C9C0AC",
    "gold": "#D8C49A",
    "goldDeep": "#B49B6B",
    "burgundy": "#9C4453"
  },
  "approvalExpectation": "We approve invitations every evening.",
  "doorMode": "name-list"
};

const GOLDEN_SEATED_RULES = [
  {
    "kind": "must_apart",
    "count": 1
  },
  {
    "kind": "must_together",
    "count": 1
  },
  {
    "kind": "vip_near_stage",
    "count": 1
  }
];

const GOLDEN_OFF_SNAPSHOT = {
  "hall": {
    "venueId": "grand-hall",
    "venueName": "The Grand Hall",
    "isCustom": false,
    "hallType": null,
    "layout": [
      {
        "label": "T-01",
        "kind": "round",
        "x": 37,
        "y": 20,
        "vip": true,
        "seats": 10
      },
      {
        "label": "T-02",
        "kind": "round",
        "x": 63,
        "y": 20,
        "vip": true,
        "seats": 10
      },
      {
        "label": "T-03",
        "kind": "round",
        "x": 24,
        "y": 42,
        "vip": false,
        "seats": 10
      },
      {
        "label": "T-04",
        "kind": "round",
        "x": 24,
        "y": 61,
        "vip": false,
        "seats": 10
      },
      {
        "label": "T-05",
        "kind": "round",
        "x": 24,
        "y": 80,
        "vip": false,
        "seats": 10
      },
      {
        "label": "T-06",
        "kind": "round",
        "x": 76,
        "y": 42,
        "vip": false,
        "seats": 10
      },
      {
        "label": "T-07",
        "kind": "round",
        "x": 76,
        "y": 61,
        "vip": false,
        "seats": 10
      },
      {
        "label": "T-08",
        "kind": "round",
        "x": 76,
        "y": 80,
        "vip": false,
        "seats": 10
      },
      {
        "label": "T-09",
        "kind": "long",
        "x": 6.5,
        "y": 61,
        "vip": false,
        "seats": 20
      },
      {
        "label": "T-10",
        "kind": "long",
        "x": 93.5,
        "y": 61,
        "vip": false,
        "seats": 20
      }
    ],
    "theme": {
      "bg": "#FAF6EF",
      "surface": "#FFFDF8",
      "ink": "#3B2A1E",
      "muted": "#6B543F",
      "gold": "#C9A227",
      "goldDeep": "#B08D3C",
      "burgundy": "#6D1A2D"
    },
    "features": null,
    "photo": null,
    "seatingOff": true
  },
  "mealOptions": [
    "Meat dish",
    "Vegetarian dish",
    "Fish"
  ],
  "mealOptionsAr": [
    "طبق لحم",
    "طبق نباتي",
    "سمك"
  ],
  "linkMode": "general",
  "generalOpen": false,
  "seatCap": 150,
  "pickMode": "approval",
  "autoApproveClean": true,
  "inviteText": "Welcome to our dinner!",
  "customQuestions": [
    "Any food allergies?"
  ],
  "themeOverride": {
    "bg": "#26292D",
    "surface": "#31363C",
    "ink": "#F2EDE3",
    "muted": "#C9C0AC",
    "gold": "#D8C49A",
    "goldDeep": "#B49B6B",
    "burgundy": "#9C4453"
  },
  "approvalExpectation": "We approve invitations every evening.",
  "doorMode": "name-list"
};

const GOLDEN_OFF_RULES = [
  {
    "kind": "must_apart",
    "count": 1
  },
  {
    "kind": "must_together",
    "count": 1
  },
  {
    "kind": "vip_near_stage",
    "count": 1
  }
];

const GOLDEN_HALLLESS_SNAPSHOT = {
  "hall": null,
  "mealOptions": [
    "Meat dish"
  ],
  "mealOptionsAr": [
    "طبق لحم"
  ],
  "linkMode": "general",
  "generalOpen": true,
  "seatCap": null,
  "pickMode": "instant",
  "autoApproveClean": false,
  "inviteText": null,
  "customQuestions": [],
  "themeOverride": null,
  "approvalExpectation": null,
  "doorMode": "name-list"
};

const GOLDEN_HALLLESS_RULES: TemplateRuleSummary[] = [];

describe("createTemplateFromEvent — snapshot goldens (2d split pin)", () => {
  it("seated rich event: snapshot + rules are byte-identical to the golden", async () => {
    const source = await makeGoldenEvent(`Golden ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Golden", null);
    expect(t.snapshot).toEqual(GOLDEN_SEATED_SNAPSHOT);
    expect(t.rules).toEqual(GOLDEN_SEATED_RULES);
  });

  it("seating-off hall: design layout + seatingOff marker, same settings", async () => {
    const source = await makeGoldenEvent(`GoldenOff ${Date.now()}`, false);
    await setEventSeating(source.id, false, "host");
    const t = await createTemplateFromEvent(source.id, "Golden off", null);
    expect(t.snapshot).toEqual(GOLDEN_OFF_SNAPSHOT);
    expect(t.rules).toEqual(GOLDEN_OFF_RULES);
  });

  it("hall-less event: hall null, meals carry", async () => {
    const event = await createEvent({
      name: `GoldenHallLess ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      linkMode: "general",
      generalOpen: true,
      mealOptions: ["Meat dish"],
      mealOptionsAr: ["طبق لحم"],
      pickMode: "instant",
      doorMode: "name-list",
    });
    const source = (await getEvent(event.id))!;
    const t = await createTemplateFromEvent(source.id, "Golden hall-less", null);
    expect(t.snapshot).toEqual(GOLDEN_HALLLESS_SNAPSHOT);
    expect(t.rules).toEqual(GOLDEN_HALLLESS_RULES);
  });
});
