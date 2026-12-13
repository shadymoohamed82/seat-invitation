/**
 * WAVE 3 SLICE 1 — door unification + honesty (atlas W3-01/07/08).
 *
 * One door runtime: /door?event=<id>. /checkin is a legacy redirect
 * only (printed QR codes keep working, params preserved). The bare
 * door never enumerates other people's events and never auto-selects
 * the demo; first paint is an honest loading state, never a false
 * "no upcoming events". No AI assistant on any door surface. Two
 * events the same night stay isolated at the door.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { saveGuests } from "@/features/guests";
import { checkIn, stillOutside } from "@/lib/checkin";
import { newOperationId } from "@/lib/tokens";
import {
  doorRedirectTarget,
  parseDoorLinkInput,
} from "@/lib/shared/door-route";

await useTempDb();

const read = (p: string) =>
  fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("legacy /checkin redirect target", () => {
  it("preserves the event param (printed QR codes keep working)", () => {
    expect(doorRedirectTarget({ event: "abc-123" })).toBe(
      "/door?event=abc-123",
    );
  });
  it("bare /checkin lands on the bare door, no invented scope", () => {
    expect(doorRedirectTarget({})).toBe("/door");
  });
  it("preserves other door-state params and drops empties", () => {
    expect(doorRedirectTarget({ event: "e1", lang: "ar", x: "" })).toBe(
      "/door?event=e1&lang=ar",
    );
    expect(doorRedirectTarget({ event: ["e1", "e2"] })).toBe(
      "/door?event=e1",
    );
  });
  it("encodes values so a crafted param cannot break out", () => {
    expect(doorRedirectTarget({ event: "a&b=c" })).toBe(
      "/door?event=a%26b%3Dc",
    );
  });
});

describe("bare-door link/code entry parser", () => {
  it("accepts a pasted door link, legacy checkin link, or bare id", () => {
    expect(
      parseDoorLinkInput(
        "https://seat-invitation.vercel.app/door?event=83581d90-a4b0-488c-aacb-6af1fe345454",
      ),
    ).toBe("83581d90-a4b0-488c-aacb-6af1fe345454");
    expect(parseDoorLinkInput("/checkin?event=demo-x")).toBe("demo-x");
    expect(parseDoorLinkInput("  demo-meridian-labs-annual-dinner ")).toBe(
      "demo-meridian-labs-annual-dinner",
    );
  });
  it("refuses junk instead of guessing an event", () => {
    expect(parseDoorLinkInput("")).toBeNull();
    expect(parseDoorLinkInput("hello world")).toBeNull();
    expect(parseDoorLinkInput("https://example.com/door")).toBeNull();
    expect(parseDoorLinkInput("/door?event=")).toBeNull();
  });
});

describe("one door runtime (source contract)", () => {
  it("/checkin page redirects; it renders no second scanner", () => {
    const page = read("src/app/checkin/page.tsx");
    expect(page).toContain("permanentRedirect("); // R2-6: 308, issued links keep working
    expect(page).toContain("doorRedirectTarget");
    expect(page).not.toContain("CheckInPage");
  });
  it("the duplicate CheckInPage runtime is gone", () => {
    expect(
      fs.existsSync(path.join(process.cwd(), "src/components/CheckInPage.tsx")),
    ).toBe(false);
  });
  it("bare door: loading first paint, no auto-select, no false empty", () => {
    const door = read("src/components/DoorView.tsx");
    const picker = door.slice(door.indexOf("export function DoorEventPicker"));
    expect(picker).toContain("useState(true)"); // eventsLoading starts true
    expect(picker).not.toContain("list.length === 1");
    expect(picker).not.toContain("checkinNoEvents");
    expect(picker).toContain("parseDoorLinkInput");
    expect(picker).toContain("mine"); // only own events are offered
  });
  it("no AI assistant surface on door or legacy checkin routes", () => {
    for (const p of [
      "src/app/door/page.tsx",
      "src/app/checkin/page.tsx",
      "src/components/DoorView.tsx",
    ]) {
      const src = read(p);
      expect(src).not.toMatch(/ai-assistant|AiAssistant|AssistantIcon/);
    }
  });
  it("solo host: PIN remembered per event on this device (session)", () => {
    const door = read("src/components/DoorView.tsx");
    expect(door).toContain("pinStorageKey(eventId)");
    expect(door).toContain("sessionStorage");
    expect(door).toContain("drainOutbox"); // offline outbox intact
  });
});

describe("same-night event isolation at the door", () => {
  it("event B's code is refused at event A's door; counts stay separate", async () => {
    const a = await makeEvent(`Same night A ${Date.now()}`);
    const b = await makeEvent(`Same night B ${Date.now()}`);
    const [guestA] = await saveGuests(a.id, [{ name: "Guest A", partySize: 1 }]);
    const [guestB] = await saveGuests(b.id, [{ name: "Guest B", partySize: 1 }]);

    const wrongDoor = await checkIn({
      operationId: newOperationId(),
      code: guestB.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
      eventId: a.id,
    });
    expect(wrongDoor.ok).toBe(false);

    const outsideA = await stillOutside(a.id);
    expect(outsideA.expected).toBe(1);
    expect(outsideA.arrived).toBe(0);
    expect(
      outsideA.stillOutside.map((g: { guestName: string }) => g.guestName),
    ).toEqual(["Guest A"]);
    const outsideB = await stillOutside(b.id);
    expect(outsideB.expected).toBe(1);
    expect(
      outsideB.stillOutside.map((g: { guestName: string }) => g.guestName),
    ).toEqual(["Guest B"]);
    expect(guestA.id).not.toBe(guestB.id);
  });
});
