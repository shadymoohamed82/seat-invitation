/**
 * Perf slice (2026-12-19) — invitation HTML weight + door cap.
 *
 * Root causes measured on the shape-s10 build (isolated, same method
 * as load-proof-20261218): invitation HTML 236,302 B EN / 298,068 B
 * AR, largest inline script 210,460 B — the full active dictionary
 * serialised into every page's RSC payload by the root layout's
 * LanguageProvider initialDict prop. Preview API is 1,384 B. The
 * dict belongs in a cacheable static chunk (loadDict already emits
 * one per language), not in per-request dynamic HTML.
 *
 * Door cap: 60/min per event+IP is an ABUSE guard, not a product
 * limit — entry codes carry ~29.7 bits (6 chars, 31-symbol
 * alphabet, known initials prefix), so anonymous guessing must stay
 * throttled at 60/120. A verified door credential is 256-bit: that
 * trust class gets a raised per-event budget (300/min, global
 * 600/min) so a multi-lane large-event door behind one venue NAT
 * is not capped at 1 scan/sec. Wrong/absent/cross-event credential
 * never raises anything; PIN-failure budget unchanged.
 */
import { describe, expect, it, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent, doorCredentials } from "./setup";
import { __setDbForTests, closeDb, getDb, rows } from "@/lib/db";
import { LIMITS } from "@/lib/rate-limit";
import { newOperationId } from "@/lib/tokens";
import { POST as scanRoute } from "@/app/api/checkin/route";

const mainFile = await useTempDb();
afterEach(async () => {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = mainFile;
});

let ipCounter = 0;
const nextIp = () => `198.51.100.${(ipCounter++ % 250) + 1}`;
const DUMMY = "ZZ-ZZ99-ZZ";

function scan(ip: string, eventId: string, credential?: string) {
  return scanRoute(new NextRequest("http://localhost/api/checkin", {
    method: "POST",
    headers: {
      "x-vercel-forwarded-for": ip,
      "Content-Type": "application/json",
      ...(credential ? { "x-door-credential": credential } : {}),
    },
    body: JSON.stringify({
      operationId: newOperationId(), code: DUMMY, eventId,
      scannedAt: "2027-03-12T19:02:00.000Z",
    }),
  }));
}
async function counter(key: string): Promise<number> {
  const db = await getDb();
  const found = rows<{ count: number }>(
    await db.prepare(`SELECT count FROM rate_limit_counters WHERE key = ?`).all(key),
  );
  return found.length ? Number(found[0]!.count) : 0;
}
const keyFor = (preset: string, scope: string, ip: string) => `${preset}:${scope}:${ip}:`;

describe("door tiers: verified credential is a different trust class", () => {
  it("presets: anonymous stays 60/120, door tier is 300/600, all fail-closed", () => {
    expect(LIMITS.checkin.limit).toBe(60);
    expect(LIMITS.checkinGlobal.limit).toBe(120);
    expect(LIMITS.checkinDoor.limit).toBe(300);
    expect(LIMITS.checkinDoorGlobal.limit).toBe(600);
    for (const p of ["checkin", "checkinGlobal", "checkinDoor", "checkinDoorGlobal"] as const) {
      expect(LIMITS[p].windowMs).toBe(60_000);
      expect(LIMITS[p].failClosed).toBe(true);
    }
  });

  it("90 credentialed scans from one IP: 0x429, door buckets spent, anonymous untouched", async () => {
    const event = await makeEvent(`Perf door ${Date.now()}`);
    const ip = nextIp();
    const cred = doorCredentials.get(event.id)!;
    const statuses: number[] = [];
    for (let i = 0; i < 90; i++) statuses.push((await scan(ip, event.id, cred)).status);
    expect(statuses.filter((s) => s === 429)).toHaveLength(0);
    expect(await counter(keyFor("checkinDoor", `event:${event.id}`, ip))).toBe(90);
    expect(await counter(keyFor("checkinDoorGlobal", "checkin", ip))).toBe(90);
    expect(await counter(keyFor("checkin", `event:${event.id}`, ip))).toBe(0);
    expect(await counter(keyFor("checkinGlobal", "checkin", ip))).toBe(0);
  });

  it("anonymous scans still cap at exactly 60/min per event", async () => {
    const event = await makeEvent(`Perf anon ${Date.now()}`);
    const ip = nextIp();
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) statuses.push((await scan(ip, event.id)).status);
    expect(statuses.slice(0, 60).filter((s) => s === 429)).toHaveLength(0);
    expect(statuses[60]).toBe(429);
  });

  it("a wrong credential never raises the cap", async () => {
    const event = await makeEvent(`Perf wrong ${Date.now()}`);
    const ip = nextIp();
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++)
      statuses.push((await scan(ip, event.id, "wrong-credential-value")).status);
    expect(statuses[60]).toBe(429);
    expect(await counter(keyFor("checkinDoor", `event:${event.id}`, ip))).toBe(0);
  });

  it("another event's credential never raises this event (tenant isolation)", async () => {
    const a = await makeEvent(`Perf iso A ${Date.now()}`);
    const b = await makeEvent(`Perf iso B ${Date.now()}`);
    const ip = nextIp();
    const credA = doorCredentials.get(a.id)!;
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) statuses.push((await scan(ip, b.id, credA)).status);
    expect(statuses[60]).toBe(429);
    expect(await counter(keyFor("checkinDoor", `event:${b.id}`, ip))).toBe(0);
  });
});

describe("invitation HTML: dictionary is a static chunk, not RSC payload", () => {
  it("root layout does not serialise the dict into every page", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).not.toContain("initialDict={dict}");
    expect(layout).not.toContain("initialDict=");
  });

  it("LanguageProvider loads the active dict via loadDict (cacheable chunk)", () => {
    const provider = readFileSync("src/components/LanguageProvider.tsx", "utf8");
    expect(provider).toContain("loadDict(initialLang)");
  });

  it("door client sends its stored credential on the single-scan route", () => {
    const submit = readFileSync("src/components/door/use-door-submit.ts", "utf8");
    expect(submit).toContain('headers: { "Content-Type": "application/json", ...doorCredentialHeaders(eventId) }');
  });
});
