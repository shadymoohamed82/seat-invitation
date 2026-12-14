/**
 * Wave 5 Worker F — P2-12 host secret in the URL.
 *
 * The host secret travels in the `?host=` query parameter (hostLink in
 * src/lib/host-auth.ts, read back by hostSecretFromRequest and by the
 * client in host-client.ts). A query parameter is a credential with a
 * long shadow: it lands in browser history, screenshots, and — without
 * a Referrer-Policy — in the Referer header of every navigation away
 * from a host page, including same-origin navigations whose Referer
 * then sits in server access logs. The protocol change (exchange the
 * link for a session/cookie once, then clean the address) is a DESIGN
 * reported to the coordinator, not code shipped here.
 *
 * This file pins what CAN be proved and fixed inside this round:
 *
 * 1. Referrer-Policy: the app must send `Referrer-Policy: no-referrer`
 *    on every response, so no Referer — same-origin or cross-origin —
 *    ever carries a `?host=` URL out of a host page. (Chose
 *    `no-referrer` over `strict-origin-when-cross-origin`: the latter
 *    still sends the full URL as the Referer on same-origin
 *    navigations, and this codebase reads the Referer nowhere — no
 *    analytics, no CSRF-by-Referer, no code at all reads it — so
 *    suppressing it entirely costs nothing and closes the
 *    same-origin-log vector too.)
 * 2. The secret value (and its stored SHA-256 hash) never appears in
 *    anything observable on an ERROR path: not in response bodies, not
 *    in structured logs. The intended once-only creation/regeneration
 *    responses are the ONLY places the raw secret may appear, and the
 *    positive control below proves the tests can tell the difference.
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getHostSecretHash, hostLink, provisionHostSecret } from "@/lib/host-auth";
import { GET as getEventRoute } from "@/app/api/events/[id]/route";
import {
  POST as postHostSecretRoute,
  PUT as putHostSecretRoute,
} from "@/app/api/events/[id]/host-secret/route";
import nextConfig from "../next.config";

await useTempDb();

/** A well-formed (43-char base64url) secret that is NOT the real one. */
const WRONG_SECRET = "A".repeat(43);

/** Distinct client IPs per request — the authEvent bucket is 5/min. */
let ipCounter = 1;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

function req(
  url: string,
  init?: { method?: string; body?: unknown },
): NextRequest {
  return new NextRequest(new URL(url), {
    method: init?.method ?? "GET",
    headers: {
      "x-forwarded-for": nextIp(),
      ...(init?.body !== undefined
        ? { "Content-Type": "application/json" }
        : {}),
    },
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
}

async function bodyText(res: Response): Promise<string> {
  return await res.text();
}

describe("P2-12 — Referrer-Policy: no Referer ever leaves a host page", () => {
  it("next.config sends Referrer-Policy: no-referrer on every route", async () => {
    expect(typeof nextConfig.headers).toBe("function");
    const headers = await nextConfig.headers!();
    const allRoutes = headers.find((h) => h.source === "/:path*");
    expect(allRoutes).toBeDefined();
    expect(allRoutes!.headers).toContainEqual({
      key: "Referrer-Policy",
      value: "no-referrer",
    });
  });
});

describe("P2-12 — the host secret never leaks on error paths", () => {
  it("error responses and server logs contain neither the secret nor its hash", async () => {
    const event = await makeEvent(`P2-12 leak ${Date.now()}-${Math.random()}`);
    const secret = (await provisionHostSecret(event.id))!;
    const hash = (await getHostSecretHash(event.id))!;
    expect(secret).toHaveLength(43);
    expect(hash).toHaveLength(64);

    // The intended carrier, by design: the host link IS the secret in
    // a URL. Everything below must keep it out of every OTHER place.
    expect(hostLink("https://example.test", event.id, secret)).toBe(
      `https://example.test/events/${event.id}?host=${secret}`,
    );

    // Capture every structured-log line written while the error paths
    // run (logEvent writes JSON through console.error/warn/log).
    const logged: string[] = [];
    const spies = (["error", "warn", "log"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push(args.map((a) => String(a)).join(" "));
      }),
    );

    const observed: string[] = [];
    try {
      // (a) Wrong secret on the dashboard payload — the GET is a
      // public read, so it answers 200, but as a NON-host: host flag
      // false, no stats, no guests, and no secret/hash anywhere.
      const wrong = await getEventRoute(
        req(`http://localhost/api/events/${event.id}?host=${WRONG_SECRET}`),
        { params: Promise.resolve({ id: event.id }) },
      );
      expect(wrong.status).toBe(200);
      const wrongBody = (await wrong.json()) as {
        host: boolean;
        stats: unknown;
        guests: unknown[];
      };
      expect(wrongBody.host).toBe(false);
      expect(wrongBody.stats).toBeNull();
      expect(wrongBody.guests).toEqual([]);
      observed.push(JSON.stringify(wrongBody));

      // (b) Valid secret on the dashboard payload — 200 as host, and
      // the payload itself must not carry the secret or its hash back.
      const valid = await getEventRoute(
        req(`http://localhost/api/events/${event.id}?host=${secret}`),
        { params: Promise.resolve({ id: event.id }) },
      );
      expect(valid.status).toBe(200);
      const validBody = (await valid.json()) as { host: boolean };
      expect(validBody.host).toBe(true);
      observed.push(JSON.stringify(validBody));

      // (c) A missing event, asked for with a REAL secret — 404.
      const missing = await getEventRoute(
        req(`http://localhost/api/events/no-such-event?host=${secret}`),
        { params: Promise.resolve({ id: "no-such-event" }) },
      );
      expect(missing.status).toBe(404);
      observed.push(await bodyText(missing as unknown as Response));

      // (d) Regenerate with a wrong current secret — 403.
      const wrongRegen = await putHostSecretRoute(
        req(`http://localhost/api/events/${event.id}/host-secret`, {
          method: "PUT",
          body: { hostSecret: WRONG_SECRET },
        }),
        { params: Promise.resolve({ id: event.id }) },
      );
      expect(wrongRegen.status).toBe(403);
      observed.push(await bodyText(wrongRegen as unknown as Response));

      // (e) Regenerate with a malformed body that CONTAINS the real
      // secret (real secret + junk) — 400, and the 400 must not echo
      // the submitted value back.
      const malformed = await putHostSecretRoute(
        req(`http://localhost/api/events/${event.id}/host-secret`, {
          method: "PUT",
          body: { hostSecret: `${secret}-EXTRA-JUNK` },
        }),
        { params: Promise.resolve({ id: event.id }) },
      );
      expect(malformed.status).toBe(400);
      observed.push(await bodyText(malformed as unknown as Response));

      // (f) Provision unauthenticated — 403 (security A: proof of
      // ownership required), no secret.
      const conflict = await postHostSecretRoute(
        req(`http://localhost/api/events/${event.id}/host-secret`, {
          method: "POST",
        }),
        { params: Promise.resolve({ id: event.id }) },
      );
      expect(conflict.status).toBe(403);
      observed.push(await bodyText(conflict as unknown as Response));
    } finally {
      for (const spy of spies) spy.mockRestore();
    }

    for (const text of [...observed, ...logged]) {
      expect(text).not.toContain(secret);
      expect(text).not.toContain(hash);
    }
  });

  it("positive control: regeneration DOES return the new secret once (the only intended return)", async () => {
    const event = await makeEvent(`P2-12 regen ${Date.now()}-${Math.random()}`);
    const oldSecret = (await provisionHostSecret(event.id))!;
    const res = await putHostSecretRoute(
      req(`http://localhost/api/events/${event.id}/host-secret`, {
        method: "PUT",
        body: { hostSecret: oldSecret },
      }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as { hostSecret: string; hostLink: string };
    expect(data.hostSecret).toBeTruthy();
    expect(data.hostSecret).not.toBe(oldSecret);
    expect(data.hostLink).toContain(data.hostSecret);
    // The old link dies the moment the new one is issued: the GET
    // still answers 200 (public read) but only as a non-host.
    const stale = await getEventRoute(
      req(`http://localhost/api/events/${event.id}?host=${oldSecret}`),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(stale.status).toBe(200);
    const staleBody = (await stale.json()) as { host: boolean };
    expect(staleBody.host).toBe(false);
    expect(JSON.stringify(staleBody)).not.toContain(oldSecret);
  });
});
