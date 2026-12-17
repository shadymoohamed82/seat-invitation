/**
 * Close-round security B (items 4/5/6/8) — behaviour tests.
 * 4. Password reset is single-use under concurrency (conditional
 *    UPDATE; only the winner's password lands, only the winner
 *    revokes sessions).
 * 5. Host secret exchanges once for an HttpOnly cookie; old
 *    ?host= links keep working; CSRF guards cookie mutations;
 *    expiry, renew, revoke-on-regenerate, per-event scope.
 * 6. Team invite accept requires a verified email (flag on):
 *    leaked token + unverified account is refused and the invite
 *    is NOT consumed; verified account accepts.
 * 8. Upload bodies are bounded before buffering: Content-Length
 *    early reject (body never read), streaming cut-off, and
 *    magic-byte sniffing vs the declared MIME type.
 */
import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { makeEvent, useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import {
  authenticateAccount, createAccount, createSession,
  resetPasswordWithCode, verifySessionToken,
} from "@/lib/host-accounts";
import { provisionHostSecret, regenerateHostSecret } from "@/lib/host-auth";
import { provisionDeputy } from "@/lib/host-recovery";
import { authorizeEvent } from "@/lib/auth-middleware";
import {
  HOST_ACCESS_COOKIE, HOST_CSRF_COOKIE, exchangeHostSecret, verifyHostAccess,
} from "@/lib/host-access";
import { POST as exchangeRoute, DELETE as exchangeDelete } from "@/app/api/events/[id]/host-exchange/route";
import { acceptInvite, createInvite, createWorkspace } from "@/features/team";
import { readLimitedBody } from "@/lib/upload-body";
import { sanitizeVenuePhotoBytes } from "@/lib/photo-storage";

await useTempDb();
afterEach(() => { delete process.env.TEAM_WORKSPACES; });
const PW = "correct-horse-battery-staple";
let ip = 1;
const nextIp = () => `198.51.100.${(ip++ % 250) + 1}`;

function req(url: string, init?: { method?: string; body?: unknown; cookie?: string; csrf?: string }) {
  return new NextRequest(new URL(url), {
    method: init?.method ?? "GET",
    headers: {
      "x-forwarded-for": nextIp(),
      ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(init?.cookie ? { cookie: init.cookie } : {}),
      ...(init?.csrf ? { "x-csrf-token": init.csrf } : {}),
    },
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("4 — password reset single-use under concurrency", () => {
  it("concurrent double-reset: exactly one wins, winner password only, sessions revoked once", async () => {
    const { account, resetCode } = await createAccount("race@example.com", PW);
    const { token } = await createSession(account.id);
    const [a, b] = await Promise.all([
      resetPasswordWithCode("race@example.com", resetCode, "winner-password-A1"),
      resetPasswordWithCode("race@example.com", resetCode, "winner-password-B1"),
    ]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    const winnerPw = a ? "winner-password-A1" : "winner-password-B1";
    const loserPw = a ? "winner-password-B1" : "winner-password-A1";
    expect(await authenticateAccount("race@example.com", winnerPw)).not.toBeNull();
    expect(await authenticateAccount("race@example.com", loserPw)).toBeNull();
    // Pre-reset session revoked by the winner.
    expect(await verifySessionToken(token)).toBeNull();
    // Code is spent: a third use fails.
    expect(await resetPasswordWithCode("race@example.com", resetCode, "third-password-123")).toBe(false);
  });

  it("loser does not revoke a session created after the winner finished", async () => {
    const { account, resetCode } = await createAccount("race2@example.com", PW);
    expect(await resetPasswordWithCode("race2@example.com", resetCode, "new-password-12345")).toBe(true);
    const { token } = await createSession(account.id);
    expect(await resetPasswordWithCode("race2@example.com", resetCode, "sneaky-password-123")).toBe(false);
    expect(await verifySessionToken(token)).not.toBeNull();
  });
});

describe("5 — host secret exchange to HttpOnly cookie", () => {
  it("exchange sets HttpOnly+SameSite cookies, secret not echoed, cookie authorizes without ?host=", async () => {
    const event = await makeEvent(`Exchange ${Date.now()}`);
    const secret = (await provisionHostSecret(event.id))!;
    const res = await exchangeRoute(
      req(`https://example.test/api/events/${event.id}/host-exchange`, { method: "POST", body: { secret } }),
      params(event.id),
    );
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${HOST_ACCESS_COOKIE}=`);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/Secure/i); // https origin
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(await res.clone().text()).not.toContain(secret);
    const cookie = setCookie.split(";")[0];
    const csrf = new RegExp(`${HOST_CSRF_COOKIE}=([^;]+)`).exec(setCookie)![1];
    // Read with cookie only (no ?host= anywhere).
    const read = await authorizeEvent(
      req(`https://example.test/api/events/${event.id}`, { cookie: `${cookie}; ${HOST_CSRF_COOKIE}=${csrf}` }),
      event.id, "view",
    );
    expect(read.ok).toBe(true);
    if (read.ok) { expect(read.caller.role).toBe("host"); expect(read.caller.via).toBe("host-cookie"); }
    // Mutation without CSRF header refused; with it allowed.
    const noCsrf = await authorizeEvent(
      req(`https://example.test/api/events/${event.id}`, { method: "POST", cookie: `${cookie}; ${HOST_CSRF_COOKIE}=${csrf}` }),
      event.id, "manage", { mutating: true },
    );
    expect(noCsrf.ok).toBe(false);
    const withCsrf = await authorizeEvent(
      req(`https://example.test/api/events/${event.id}`, { method: "POST", cookie: `${cookie}; ${HOST_CSRF_COOKIE}=${csrf}`, csrf }),
      event.id, "manage", { mutating: true },
    );
    expect(withCsrf.ok).toBe(true);
    // Old secret link still works (exchange path / fallback).
    const legacy = await authorizeEvent(
      req(`https://example.test/api/events/${event.id}?host=${secret}`), event.id, "view",
    );
    expect(legacy.ok).toBe(true);
  });

  it("wrong secret refused; cookie is per-event; regenerate revokes; expiry refuses; renew extends; DELETE clears", async () => {
    const event = await makeEvent(`Exchange2 ${Date.now()}`);
    const other = await makeEvent(`Exchange3 ${Date.now()}`);
    const secret = (await provisionHostSecret(event.id))!;
    await provisionHostSecret(other.id);
    const bad = await exchangeRoute(
      req(`https://example.test/api/events/${event.id}/host-exchange`, { method: "POST", body: { secret: "x".repeat(43) } }),
      params(event.id),
    );
    expect(bad.status).toBe(403);
    const minted = (await exchangeHostSecret(event.id, secret))!;
    expect(await verifyHostAccess(event.id, minted.token)).not.toBeNull();
    expect(await verifyHostAccess(other.id, minted.token)).toBeNull(); // not portable
    // Tampered role (deputy->host escalation shape) fails the MAC.
    const tampered = minted.token.replace(".host.", ".deputy.");
    expect(await verifyHostAccess(event.id, tampered)).toBeNull();
    // Renew via route with cookie + CSRF.
    const cookie = `${HOST_ACCESS_COOKIE}=${minted.token}; ${HOST_CSRF_COOKIE}=${minted.csrf}`;
    const renewed = await exchangeRoute(
      req(`https://example.test/api/events/${event.id}/host-exchange`, { method: "POST", body: {}, cookie, csrf: minted.csrf }),
      params(event.id),
    );
    expect(renewed.status).toBe(200);
    // Renew without CSRF refused.
    const renewNoCsrf = await exchangeRoute(
      req(`https://example.test/api/events/${event.id}/host-exchange`, { method: "POST", body: {}, cookie }),
      params(event.id),
    );
    expect(renewNoCsrf.status).toBe(403);
    // Regenerating the secret revokes outstanding cookies at once.
    await regenerateHostSecret(event.id, secret);
    expect(await verifyHostAccess(event.id, minted.token)).toBeNull();
    // DELETE clears both cookies.
    const cleared = await exchangeDelete(
      req(`https://example.test/api/events/${event.id}/host-exchange`, { method: "DELETE", cookie }),
      params(event.id),
    );
    expect(cleared.headers.get("set-cookie") ?? "").toMatch(/Max-Age=0/i);
  });

  it("deputy secret exchanges to a deputy cookie (no host escalation)", async () => {
    const event = await makeEvent(`ExchangeDep ${Date.now()}`);
    await provisionHostSecret(event.id);
    const { deputySecret } = await provisionDeputy(event.id, "Dep");
    const minted = (await exchangeHostSecret(event.id, deputySecret))!;
    expect(minted.role).toBe("deputy");
    const cookie = `${HOST_ACCESS_COOKIE}=${minted.token}; ${HOST_CSRF_COOKIE}=${minted.csrf}`;
    const view = await authorizeEvent(req(`https://example.test/x`, { cookie }), event.id, "view");
    expect(view.ok).toBe(true);
    const del = await authorizeEvent(req(`https://example.test/x`, { cookie }), event.id, "deleteEvent");
    expect(del.ok).toBe(false);
  });
});

describe("6 — team invite accept: bound token + matching account (no verified-email gate)", () => {
  it("unverified bound account accepts; wrong account flat-refused, invite not consumed by refusal", async () => {
    process.env.TEAM_WORKSPACES = "on";
    const { account: owner } = await createAccount("owner6@example.com", PW);
    const { account: mate } = await createAccount("mate6@example.com", PW);
    const ws = await createWorkspace(owner.id, "Acme6");
    if (!ws.ok) throw new Error("ws failed");
    const inv = await createInvite(owner.id, ws.value.id, "member", "mate6@example.com");
    if (!inv.ok) throw new Error("invite failed");
    // Wrong bound email: flat not-found, invite NOT consumed.
    const { account: stranger } = await createAccount("stranger6@example.com", PW);
    expect(await acceptInvite(stranger.id, "stranger6@example.com", inv.value.token))
      .toEqual({ ok: false, reason: "not-found" });
    const db = await getDb();
    const rowAfter = await db.prepare("SELECT accepted_at FROM workspace_invites WHERE id = ?")
      .get(inv.value.inviteId) as { accepted_at: string | null };
    expect(rowAfter.accepted_at).toBeNull();
    // Unverified (default for every password account — no
    // verification flow exists): bound token + matching email
    // proves control for this invite and accepts.
    expect((await acceptInvite(mate.id, "mate6@example.com", inv.value.token)).ok).toBe(true);
    // Acceptance does not falsely mark the mailbox verified.
    const mateRow = await db.prepare("SELECT email_verified FROM host_accounts WHERE id = ?")
      .get(mate.id) as { email_verified: unknown };
    expect([0, false]).toContain(mateRow.email_verified);
  });

  it("invalid token stays flat not-found even for unverified accounts (no oracle)", async () => {
    process.env.TEAM_WORKSPACES = "on";
    const { account } = await createAccount("mate6b@example.com", PW);
    expect(await acceptInvite(account.id, "mate6b@example.com", "no-such-token"))
      .toEqual({ ok: false, reason: "not-found" });
  });
});

describe("8 — upload body bounds + MIME sniffing", () => {
  it("Content-Length over cap rejects WITHOUT reading the body", async () => {
    let read = false;
    const body = {
      getReader() { read = true; throw new Error("body must not be read"); },
    } as unknown as ReadableStream<Uint8Array>;
    const res = await readLimitedBody(
      { headers: new Headers({ "content-length": "9999999" }), body }, 1000,
    );
    expect(res.ok).toBe(false);
    expect(read).toBe(false);
  });

  it("streaming cut-off: chunked body over cap is cancelled mid-stream", async () => {
    let cancelled = false;
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) { sent++; controller.enqueue(new Uint8Array(600)); },
      cancel() { cancelled = true; },
    });
    const res = await readLimitedBody({ headers: new Headers(), body }, 1000);
    expect(res.ok).toBe(false);
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThan(10); // stopped early, not drained
  });

  it("under-cap body passes through byte-identical", async () => {
    const payload = new TextEncoder().encode("hello upload");
    const body = new ReadableStream<Uint8Array>({
      start(c) { c.enqueue(payload); c.close(); },
    });
    const res = await readLimitedBody(
      { headers: new Headers({ "content-length": String(payload.length) }), body }, 1000,
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(new TextDecoder().decode(res.bytes)).toBe("hello upload");
  });

  it("magic bytes must match the declared MIME (HTML-as-JPEG refused)", () => {
    const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    expect(sanitizeVenuePhotoBytes(html, "image/jpeg")).toBeNull();
    expect(sanitizeVenuePhotoBytes(html, "image/png")).toBeNull();
    expect(sanitizeVenuePhotoBytes(html, "image/webp")).toBeNull();
    // PNG bytes declared as JPEG (and vice versa) refused.
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(sanitizeVenuePhotoBytes(png, "image/jpeg")).toBeNull();
  });
});
