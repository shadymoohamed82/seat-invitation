/**
 * General-link open count, honestly (Wave 3, Worker C).
 *
 * The v2.7 beacon counted page loads — but no client ever called it
 * and no UI ever showed it, so the count sat at 0 forever. Now the
 * general-link page fires it on load, the dashboard shows it next
 * to the link, and the route counts one open per DISTINCT BROWSER:
 * a repeat open from a browser carrying the marker cookie returns
 * the current count without incrementing. The number is "opens from
 * distinct browsers" — still not unique people — and the UI copy
 * says so.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getEvent, eventVersion } from "@/features/events";
import { POST as openRoute } from "@/app/api/invite/general/[eventId]/open/route";

await useTempDb();

function postOpen(eventId: string, cookie?: string): Promise<Response> {
  const req = new NextRequest(`http://localhost/api/invite/general/${eventId}/open`, {
    method: "POST",
    headers: cookie ? { Cookie: cookie } : {},
  });
  return openRoute(req, { params: Promise.resolve({ eventId }) });
}

describe("general-link open beacon (per-browser counting)", () => {
  it("first open from a browser counts once and sets the marker cookie", async () => {
    const event = await makeEvent(`Opens ${Date.now()}`);
    expect((await getEvent(event.id))?.generalLinkOpens).toBe(0);
    const res = await postOpen(event.id);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { opens: number };
    expect(data.opens).toBe(1);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`gl_seen_${event.id}=1`);
    expect((await getEvent(event.id))?.generalLinkOpens).toBe(1);
  });

  it("a repeat open from the same browser does NOT count again", async () => {
    const event = await makeEvent(`Repeat ${Date.now()}`);
    const first = await postOpen(event.id);
    expect(((await first.json()) as { opens: number }).opens).toBe(1);
    const marker = `gl_seen_${event.id}=1`;
    const second = await postOpen(event.id, marker);
    expect(second.status).toBe(200);
    expect(((await second.json()) as { opens: number }).opens).toBe(1);
    const third = await postOpen(event.id, marker);
    expect(((await third.json()) as { opens: number }).opens).toBe(1);
    expect((await getEvent(event.id))?.generalLinkOpens).toBe(1);
  });

  it("a different browser (no cookie) counts again", async () => {
    const event = await makeEvent(`Second ${Date.now()}`);
    await postOpen(event.id);
    const second = await postOpen(event.id);
    expect(((await second.json()) as { opens: number }).opens).toBe(2);
    expect((await getEvent(event.id))?.generalLinkOpens).toBe(2);
  });

  it("unknown event is 404 and counts nothing", async () => {
    const res = await postOpen("no-such-event");
    expect(res.status).toBe(404);
  });

  it("the version fingerprint moves when the count moves, so the dashboard reloads live", async () => {
    const event = await makeEvent(`Version ${Date.now()}`);
    const before = await eventVersion(event.id);
    await postOpen(event.id);
    const after = await eventVersion(event.id);
    expect(after).not.toBe(before);
  });
});
