/**
 * v2.5.1 live driver — API probes against the LIVE site.
 *
 * Runs ONLY against the live site with fresh probe events, and deletes
 * every probe event afterwards (host secrets are saved in-memory, so
 * the delete API works — nothing here depends on the cleanup rules).
 * Nothing touches the demo event.
 *
 *   BASE_URL=https://seat-invitation.vercel.app npx tsx scripts/verify-v251.ts
 *
 * Covers, live: (1) the door PIN leaks NOWHERE without host auth
 * (list, detail, public, invite, home HTML) after setting one;
 * (2) wrong PIN 403 / right PIN 200 at the door; (3) Alpha 3+3
 * suggestions on ONE table; (b) full regression of everything Shady
 * confirmed in v2.4/v2.5 — party shortfall 409 + declared shrink,
 * meals per seat, custom questions + guest notes (+ CSV), .ics
 * Africa/Cairo, unconfirmed check-in 409, decline, counters +
 * attendance formula, big hall 300 seats, Duplicate, deleted-event
 * 410, hold expiry (a hold taken at the start must be FREE again
 * after ~6 minutes — the driver sleeps for the remainder, so a run
 * takes ~6.5 minutes), second scan same entry time.
 *
 * UI-only items (import parser, Arabic description review,
 * delete-guest confirm dialog, "1 seat" capacity line, dance-floor
 * row) are covered by scripts/verify-v251-ui.ts against the same
 * live site.
 */
export {};

import { assertScratchOrExplicitLiveProbe } from "./load-target-guard";
const BASE = process.env.BASE_URL ?? "https://seat-invitation.vercel.app";
// No accidental live probe events: non-loopback needs ALLOW_LIVE_PROBE=1.
assertScratchOrExplicitLiveProbe(BASE);

let passes = 0;
let failures: string[] = [];
function pass(name: string) {
  passes++;
  console.log(`  PASS ${name}`);
}
function fail(name: string, detail = "") {
  failures.push(detail ? `${name}: ${detail}` : name);
  console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
}
function check(name: string, cond: boolean, detail = "") {
  if (cond) pass(name);
  else fail(name, detail);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api(path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, init);
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* plain-text / HTML body */
  }
  return { res, text, json: json as Record<string, unknown> | null };
}
const j = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
// PATCH helper: j() sets method POST, so `{ method: "PATCH", ...j() }`
// silently becomes a POST (405 live — the v2.5.1 driver's first run
// "failed" the PIN set and the custom-question save that way).
const pj = (body: unknown) => ({
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const host = (secret: string) => `?host=${encodeURIComponent(secret)}`;

const createdEventIds: { id: string; secret: string }[] = [];
async function createEvent(name: string, extra: Record<string, unknown> = {}) {
  const { res, json } = await api("/api/events", j({ name, date: "2027-06-25T19:00:00", venueId: "grand-hall", ...extra }));
  if (res.status !== 201 || !json) throw new Error(`create ${name}: ${res.status}`);
  const event = json.event as { id: string };
  const secret = json.hostSecret as string;
  createdEventIds.push({ id: event.id, secret });
  return { id: event.id, secret };
}
async function addGuests(eventId: string, secret: string, rows: { name: string; partySize: number; group?: string }[]) {
  const { res, json } = await api(`/api/events/${eventId}/guests${host(secret)}`, j({ rows }));
  if (res.status !== 201 || !json) throw new Error(`add guests: ${res.status} ${JSON.stringify(json)}`);
  return (json.guests as { id: string; token: string; entryCode: string; name: string }[]).map((g) => g);
}
async function holdAndConfirm(token: string, seatId: string, meal = "Meat", extra: Record<string, unknown> = {}) {
  const h = await api(`/api/invite/${token}/hold`, j({ seatId }));
  if (h.res.status !== 200) return { holdStatus: h.res.status, confirmStatus: -1 };
  const c = await api(`/api/invite/${token}/confirm`, j({ meal, ...extra }));
  return { holdStatus: h.res.status, confirmStatus: c.res.status };
}
async function deleteEvent(id: string, secret: string) {
  const { res } = await api(`/api/events/${id}${host(secret)}`, { method: "DELETE" });
  return res.status;
}

async function main() {
  console.log(`Live driver against ${BASE}`);
  const stamp = Date.now();

  // ---- Setup: main probe event (June date, for the .ics EEST check) ----
  const main = await createEvent(`V251 Live Proof ${stamp}`);
  console.log(`main event ${main.id}`);

  // Hold-expiry clock starts NOW (checked at the end, ~6 min later).
  const [holdGuest] = await addGuests(main.id, main.secret, [{ name: "Hold Expiry Guest", partySize: 1 }]);
  const { json: seatsJson } = await api(`/api/events/${main.id}${host(main.secret)}`);
  const seats = (seatsJson!.seats as { id: string; status: string }[]).filter((s) => s.status === "FREE");
  const holdSeatId = seats[0].id;
  const holdStartedAt = Date.now();
  const holdRes = await api(`/api/invite/${holdGuest.token}/hold`, j({ seatId: holdSeatId }));
  check("hold expiry: seat held at start", holdRes.res.status === 200, `got ${holdRes.res.status}`);
  // A second guest cannot take the held seat.
  const [holdRival] = await addGuests(main.id, main.secret, [{ name: "Hold Rival", partySize: 1 }]);
  const rivalHold = await api(`/api/invite/${holdRival.token}/hold`, j({ seatId: holdSeatId }));
  check("hold expiry: held seat refuses a second hold", rivalHold.res.status !== 200, `got ${rivalHold.res.status}`);

  // ---- (1) PIN leak: set a PIN, then prove the value appears NOWHERE ----
  const PIN = "2468";
  const setPin = await api(`/api/events/${main.id}${host(main.secret)}`, pj({ doorPin: PIN }));
  check("PIN set (PATCH 200)", setPin.res.status === 200, `got ${setPin.res.status}`);
  check("PATCH response carries no PIN value", !JSON.stringify(setPin.json).includes(PIN), "PIN in PATCH body");
  const leakPaths: Array<[string, string]> = [];
  const list = await api("/api/events");
  leakPaths.push(["GET /api/events", list.text]);
  const detail = await api(`/api/events/${main.id}`);
  leakPaths.push(["GET /api/events/[id] (no auth)", detail.text]);
  const pub = await api(`/api/events/${main.id}/public`);
  leakPaths.push(["GET /api/events/[id]/public", pub.text]);
  const home = await api("/");
  leakPaths.push(["home page HTML", home.text]);
  for (const [where, body] of leakPaths) {
    check(`${where}: no PIN value`, !body.includes(PIN), "PIN value present");
    check(`${where}: no "doorPin" key`, !body.includes('"doorPin":'), "doorPin key present");
  }
  check("list shows doorPinSet true, not the value", list.text.includes('"doorPinSet":true') || list.text.includes('"doorPinSet": true'), "doorPinSet missing");
  // The invite payload for a guest of this event must not leak it either.
  const invite = await api(`/api/invite/${holdGuest.token}`);
  check("GET /api/invite/[token]: no PIN value", !invite.text.includes(PIN), "PIN value present");
  check("GET /api/invite/[token]: no \"doorPin\" key", !invite.text.includes('"doorPin":'), "doorPin key present");

  // ---- (2) PIN at the door: wrong 403, right 200 ----
  // Confirm a guest first (meals flow doubles as the confirm probe).
  const [doorGuest] = await addGuests(main.id, main.secret, [{ name: "Door Guest", partySize: 1 }]);
  const doorSeats = (await api(`/api/events/${main.id}${host(main.secret)}`)).json!.seats as { id: string; status: string }[];
  const doorSeat = doorSeats.filter((s) => s.status === "FREE")[0].id;
  const dc = await holdAndConfirm(doorGuest.token, doorSeat);
  check("door guest holds + confirms", dc.holdStatus === 200 && dc.confirmStatus === 200, `${dc.holdStatus}/${dc.confirmStatus}`);
  const op = () => `op-v251-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const checkin = async (pin?: string) =>
    api("/api/checkin", j({ operationId: op(), code: doorGuest.entryCode, scannedAt: new Date().toISOString(), eventId: main.id, ...(pin ? { pin } : {}) }));
  const noPin = await checkin();
  check("check-in without PIN is 403", noPin.res.status === 403, `got ${noPin.res.status}`);
  const wrongPin = await checkin("0000");
  check("check-in with wrong PIN is 403 WRONG_PIN", wrongPin.res.status === 403 && JSON.stringify(wrongPin.json).includes("WRONG_PIN"), `got ${wrongPin.res.status}`);
  const rightPin = await checkin(PIN);
  check("check-in with right PIN is 200", rightPin.res.status === 200, `got ${rightPin.res.status} ${rightPin.text.slice(0, 120)}`);
  const secondScan = await checkin(PIN);
  check(
    "second scan shows the ORIGINAL entry time (no double count)",
    secondScan.res.status === 200 &&
      (secondScan.json as { enteredAt?: string })?.enteredAt === (rightPin.json as { enteredAt?: string })?.enteredAt,
    `first=${JSON.stringify(rightPin.json)} second=${JSON.stringify(secondScan.json)}`,
  );
  // Clear the PIN so later probes on this event are unobstructed.
  await api(`/api/events/${main.id}${host(main.secret)}`, pj({ doorPin: null }));

  // ---- (3) Alpha 3+3 suggestions on ONE table ----
  const alpha = await addGuests(main.id, main.secret, [
    { name: "Alpha A", partySize: 3, group: "Alpha" },
    { name: "Solo Five", partySize: 5 },
    { name: "Alpha B", partySize: 3, group: "Alpha" },
  ]);
  void alpha;
  const sugg = await api(`/api/events/${main.id}/seating${host(main.secret)}`);
  const suggestions = (sugg.json!.suggestions as { group: string | null; tableLabel: string; seatLabels: string[] }[]) ?? [];
  const alphaTables = new Set(suggestions.filter((s) => s.group === "Alpha").map((s) => s.tableLabel));
  check("Alpha 3+3 suggested on ONE table", alphaTables.size === 1, `tables: ${[...alphaTables].join(", ")}`);
  const alphaSeats = suggestions.filter((s) => s.group === "Alpha").flatMap((s) => s.seatLabels);
  check("Alpha gets 6 distinct seats", alphaSeats.length === 6 && new Set(alphaSeats).size === 6, `${alphaSeats.join(",")}`);

  // ---- Regression: party shortfall 409 + declared shrink ----
  const [shortGuest] = await addGuests(main.id, main.secret, [{ name: "Shortfall Four", partySize: 4 }]);
  const freeSeats = ((await api(`/api/events/${main.id}${host(main.secret)}`)).json!.seats as { id: string; status: string }[]).filter((s) => s.status === "FREE");
  const h1 = await api(`/api/invite/${shortGuest.token}/hold`, j({ seatId: freeSeats[0].id }));
  check("shortfall guest holds 1 seat", h1.res.status === 200, `got ${h1.res.status}`);
  const short = await api(`/api/invite/${shortGuest.token}/confirm`, j({ meal: "Meat" }));
  check("confirming 1 of 4 is refused 409 PARTY_SHORTFALL", short.res.status === 409 && JSON.stringify(short.json).includes("PARTY_SHORTFALL"), `got ${short.res.status} ${short.text.slice(0, 120)}`);
  const shrink = await api(`/api/invite/${shortGuest.token}/confirm`, j({ meal: "Meat", partyComing: 1 }));
  check("declared shortfall (partyComing 1) confirms", shrink.res.status === 200, `got ${shrink.res.status}`);

  // ---- Regression: meals per seat (door 1 + shortfall 1 + meal-four 4 = 6) ----
  const [mealGuest] = await addGuests(main.id, main.secret, [{ name: "Meal Four", partySize: 4 }]);
  const free2 = ((await api(`/api/events/${main.id}${host(main.secret)}`)).json!.seats as { id: string; status: string }[]).filter((s) => s.status === "FREE");
  for (let i = 0; i < 4; i++) {
    const hr = await api(`/api/invite/${mealGuest.token}/hold`, j({ seatId: free2[i].id }));
    if (hr.res.status !== 200) throw new Error(`meal hold ${i}: ${hr.res.status}`);
  }
  const mc = await api(`/api/invite/${mealGuest.token}/confirm`, j({ meal: "Meat" }));
  check("4-seat party confirms", mc.res.status === 200, `got ${mc.res.status}`);
  const stats1 = ((await api(`/api/events/${main.id}${host(main.secret)}`)).json!.stats as { meals: Record<string, number>; invited: number; confirmed: number })!;
  check("meals count per SEAT: Meat 6 (1 + 1 + 4)", stats1.meals?.Meat === 6, `Meat=${stats1.meals?.Meat}`);

  // ---- Regression: custom questions + guest notes, in CSV too ----
  const q = await api(`/api/events/${main.id}${host(main.secret)}`, pj({ customQuestions: ["Any allergies?"] }));
  check("custom question saved", q.res.status === 200, `got ${q.res.status}`);
  const [noteGuest] = await addGuests(main.id, main.secret, [{ name: "Note Guest", partySize: 1 }]);
  const free3 = ((await api(`/api/events/${main.id}${host(main.secret)}`)).json!.seats as { id: string; status: string }[]).filter((s) => s.status === "FREE");
  const nc = await holdAndConfirm(noteGuest.token, free3[0].id, "Vegetarian", { answers: { "Any allergies?": "Peanuts" }, note: "Arriving late" });
  check("guest confirms with answer + note", nc.confirmStatus === 200, `got ${nc.confirmStatus}`);
  const guestsList = ((await api(`/api/events/${main.id}${host(main.secret)}`)).json!.guests as { name: string; answers?: Record<string, string>; note?: string | null }[])!;
  const noted = guestsList.find((g) => g.name === "Note Guest");
  check("host sees the answer + note", noted?.answers?.["Any allergies?"] === "Peanuts" && noted?.note === "Arriving late", JSON.stringify(noted));
  const csv = await api(`/api/events/${main.id}/export${host(main.secret)}`);
  check("CSV export contains the note + answer", csv.res.status === 200 && csv.text.includes("Peanuts") && csv.text.includes("Arriving late"), `status ${csv.res.status}`);
  check("CSV export has a Phone column", csv.text.split("\n")[0]?.includes("Phone") ?? false, csv.text.split("\n")[0] ?? "");

  // ---- Regression: .ics Africa/Cairo (June 19:00 = 16:00Z) ----
  const ics = await api(`/api/invite/${noteGuest.token}/ics`);
  check(".ics DTSTART is 20270625T160000Z (19:00 Cairo in June)", ics.text.includes("DTSTART:20270625T160000Z"), ics.text.split("\n").find((l) => l.startsWith("DTSTART")) ?? "no DTSTART");

  // ---- Regression: unconfirmed check-in 409, decline, counters, attendance ----
  const [unconfirmed] = await addGuests(main.id, main.secret, [{ name: "Not Yet", partySize: 1 }]);
  const uc = await api("/api/checkin", j({ operationId: op(), code: unconfirmed.entryCode, scannedAt: new Date().toISOString(), eventId: main.id }));
  check("check-in without a confirmed booking is 409 NOT_CONFIRMED", uc.res.status === 409 && JSON.stringify(uc.json).includes("NOT_CONFIRMED"), `got ${uc.res.status} ${uc.text.slice(0, 120)}`);
  const [decliner] = await addGuests(main.id, main.secret, [{ name: "Decliner One", partySize: 1 }]);
  const dec = await api(`/api/invite/${decliner.token}/decline`, j({}));
  check("decline works", dec.res.status === 200, `got ${dec.res.status}`);
  const stats2 = ((await api(`/api/events/${main.id}${host(main.secret)}`)).json!.stats as { invited: number; confirmed: number; declined: number; pending: number; arrived: number; attendancePct: number })!;
  check(
    "counters sum: confirmed + declined + pending = invited",
    stats2.confirmed + stats2.declined + stats2.pending === stats2.invited,
    JSON.stringify(stats2),
  );
  // Invited people: hold(1) + rival(1) + door(1) + alpha(3+5+3=11) + shortfall shrunk to 1 + meal(4) + note(1) + unconfirmed(1) + decliner(1) = 22.
  // Arrived: 1 (door guest). Declined: 1. Attendance = 1 / (22 - 1) = 5%.
  check("attendance = arrived / (invited - declined)", stats2.attendancePct === Math.round((1 / (stats2.invited - stats2.declined)) * 100), `pct=${stats2.attendancePct} stats=${JSON.stringify(stats2)}`);

  // ---- Regression: big hall, 300 seats ----
  // Build the 30×10 layout with the repo's own generator (same code
  // the UI uses), then create it through the live API.
  const { parseVenueDescription } = await import("@/features/seating");
  const { generateLayout } = await import("@/features/seating");
  const parsed = parseVenueDescription("30 round tables of 10 chairs");
  const bigLayout = generateLayout(parsed.spec);
  const big = await api(
    "/api/events",
    j({
      name: `V251 Big Hall ${stamp}`,
      date: "2027-07-03T19:00:00",
      customVenue: {
        name: "V251 Big Hall",
        layout: bigLayout.tables.map((t) => ({
          label: t.label,
          kind: t.kind,
          x: t.x,
          y: t.y,
          vip: t.vip,
          seats: t.seats,
          ...(t.scale !== undefined ? { scale: t.scale } : {}),
          ...(t.hPct !== undefined ? { hPct: t.hPct } : {}),
          ...(t.orient !== undefined ? { orient: t.orient } : {}),
        })),
        theme: { bg: "#FAF6EF", surface: "#FFFDF8", ink: "#3B2A1E", muted: "#6B543F", gold: "#C9A227", goldDeep: "#B08D3C", burgundy: "#6D1A2D" },
      },
    }),
  );
  check("big hall (30 round x 10) accepted live", big.res.status === 201, `got ${big.res.status} ${big.text.slice(0, 160)}`);
  if (big.res.status === 201) {
    const bigEvent = big.json!.event as { id: string };
    createdEventIds.push({ id: bigEvent.id, secret: big.json!.hostSecret as string });
    const bigDetail = await api(`/api/events/${bigEvent.id}${host(big.json!.hostSecret as string)}`);
    const bigSeats = (bigDetail.json!.seats as unknown[]).length;
    const bigTables = (bigDetail.json!.tables as unknown[]).length;
    check("big hall has 300 seats across 30 tables", bigSeats === 300 && bigTables === 30, `seats=${bigSeats} tables=${bigTables}`);
  }

  // ---- Regression: Duplicate ----
  const dup = await api(`/api/events/${main.id}/duplicate${host(main.secret)}`, j({ name: `V251 Dup ${stamp}`, date: "2027-07-02T19:00:00", withGuests: false }));
  check("Duplicate creates a new event", dup.res.status === 201, `got ${dup.res.status} ${dup.text.slice(0, 120)}`);
  if (dup.res.status === 201) {
    const dupEvent = dup.json!.event as { id: string };
    createdEventIds.push({ id: dupEvent.id, secret: dup.json!.hostSecret as string });
    const dupDetail = await api(`/api/events/${dupEvent.id}${host(dup.json!.hostSecret as string)}`);
    const dupSeats = (dupDetail.json!.seats as unknown[]).length;
    check("duplicate has a fresh empty hall (120 seats)", dupSeats === 120, `seats=${dupSeats}`);
  }

  // ---- Regression: deleted-event message (410) ----
  const doomed = await createEvent(`V251 Doomed ${stamp}`);
  const [doomedGuest] = await addGuests(doomed.id, doomed.secret, [{ name: "Doomed Guest", partySize: 1 }]);
  const delStatus = await deleteEvent(doomed.id, doomed.secret);
  check("doomed event deleted via API", delStatus === 200, `got ${delStatus}`);
  const gone = await api(`/api/invite/${doomedGuest.token}`);
  check("deleted event's invite link answers 410", gone.res.status === 410, `got ${gone.res.status} ${gone.text.slice(0, 120)}`);

  // ---- Hold expiry: the hold from the start must be FREE again ----
  const elapsed = Date.now() - holdStartedAt;
  const waitMs = Math.max(0, 6 * 60_000 - elapsed);
  console.log(`  (hold-expiry wait: ${(waitMs / 1000).toFixed(0)}s more of 6 min)`);
  if (waitMs > 0) await sleep(waitMs);
  const seatsAfter = ((await api(`/api/events/${main.id}${host(main.secret)}`)).json!.seats as { id: string; status: string }[])!;
  const heldSeat = seatsAfter.find((s) => s.id === holdSeatId);
  check("hold expiry: the seat is FREE again after ~6 min", heldSeat?.status === "FREE", `status=${heldSeat?.status}`);

  // ---- Cleanup: delete every probe event ----
  for (const e of createdEventIds) {
    const s = await deleteEvent(e.id, e.secret);
    if (s !== 200 && s !== 410) console.log(`  (cleanup: delete ${e.id} returned ${s})`);
  }
  const finalList = await api("/api/events");
  const remaining = (finalList.json!.events as { id: string; name: string }[])!;
  check(
    "live list is back to ONLY the demo event",
    remaining.length === 1 && remaining[0].id === "demo-meridian-labs-annual-dinner",
    JSON.stringify(remaining),
  );

  console.log(`\n${passes} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log("FAILURES:\n" + failures.map((f) => ` - ${f}`).join("\n"));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("DRIVER CRASH:", err);
  process.exit(2);
});
