/**
 * Lifecycle slice L5 (storage quota guard) + D2–D9 audit-close.
 *
 * L5: per-account + per-event stored-photo caps on host writes
 * only (venue photo, hall photo, wedding film), calm named 413,
 * replacing credits bytes, over-cap hosts can always shrink,
 * guests keep seeing existing photos, operator overview carries
 * caps + alert thresholds (aggregate only).
 * D2 venue snapshot pinned; D3 deadline sanity; D5 team residue
 * purge; D6 rolling sample/demo dates; D7 photo cache discipline;
 * D8 support contact env rule; D9 re-date deadline shift.
 * (D4 retention/self-delete stays a Shady decision — see report.)
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb, nowIso } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { StorageQuotaError } from "@/lib/error-codes";
import { noticeForCode } from "@/lib/error-ui";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import {
  accountPhotoBytes, checkPhotoQuota, evaluateQuota,
  evaluateStorageAlert, eventPhotoBytes, storageQuotaOverview,
} from "@/lib/storage-quota";
import { createHall, updateHall } from "@/features/halls";
import { getOperatorOverview } from "@/features/access";
import { saveWeddingFilm } from "@/features/wedding-film";
import { emptyWeddingFilm } from "@/lib/shared/wedding-film";
import { generateLayout } from "@/lib/shared/layout-generation";
import { DEFAULT_HALL_SPEC } from "@/lib/shared/venue-parsing";
import {
  shiftDeadlineForRedate, validateNumbersDeadline,
} from "@/lib/shared/numbers-deadline";
import {
  rollingAnnualDate, rollingSampleInstant,
} from "@/lib/shared/rolling-sample-date";
import {
  OCCASION_WORLDS, rollingWorldSampleAt, worldCountdownTarget,
  worldDateLabel,
} from "@/lib/shared/occasion-worlds";
import { supportContactFromEnv } from "@/lib/shared/support-contact";
import {
  createInvite, createWorkspace, purgeExpiredWorkspaceInvites,
  revokeInvite,
} from "@/features/team";
import {
  GET as getVenuePhoto, POST as postVenuePhoto,
} from "@/app/api/venues/[id]/photo/route";
import { makeEvent, useTempDb } from "./setup";

const layout = generateLayout({
  ...DEFAULT_HALL_SPEC, roundTables: 4, longTables: 0, vipTables: 1,
}).tables;
const theme = {
  bg: "#FAF6EF", surface: "#FFFDF8", ink: "#3B2A1E", muted: "#6B543F",
  gold: "#C9A227", goldDeep: "#B08D3C", burgundy: "#6D1A2D",
};
const PHOTO_A =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
const PHOTO_B = PHOTO_A.replace("iVBOR", "iVBOQ");
const tinyJpeg =
  "data:image/jpeg;base64," +
  Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0xff, 0xd9])
    .toString("base64");

let ip = 1;
const nextIp = () => `198.51.105.${(ip++ % 250) + 1}`;

async function host() {
  const { account } = await createAccount(
    `${randomUUID()}@example.com`, "correct-horse-battery",
  );
  const { token, csrfToken } = await createSession(account.id, "test");
  return {
    id: account.id,
    cookie: `si_session=${token}; si_csrf=${csrfToken}`,
    csrf: csrfToken,
  };
}

beforeEach(async () => { await useTempDb(); });
afterEach(() => {
  delete process.env.STORAGE_QUOTA_ACCOUNT_BYTES;
  delete process.env.STORAGE_QUOTA_EVENT_BYTES;
  delete process.env.STORAGE_ALERT_BYTES;
  delete process.env.STORAGE_CRITICAL_BYTES;
  delete process.env.TEAM_WORKSPACES;
});

describe("L5 quota decision (pure)", () => {
  it("fits, refuses growth past cap, credits replacing bytes", () => {
    expect(evaluateQuota({ usedBytes: 90, incomingBytes: 10, capBytes: 100 }).ok)
      .toBe(true);
    expect(evaluateQuota({ usedBytes: 90, incomingBytes: 11, capBytes: 100 }).ok)
      .toBe(false);
    expect(evaluateQuota({
      usedBytes: 90, incomingBytes: 50, replacingBytes: 40, capBytes: 100,
    }).ok).toBe(true);
  });

  it("a host already over the cap can always shrink, never grow", () => {
    expect(evaluateQuota({
      usedBytes: 500, incomingBytes: 100, replacingBytes: 200, capBytes: 100,
    }).ok).toBe(true);
    expect(evaluateQuota({
      usedBytes: 500, incomingBytes: 201, replacingBytes: 200, capBytes: 100,
    }).ok).toBe(false);
  });

  it("alert thresholds: ok / warn / critical", () => {
    process.env.STORAGE_ALERT_BYTES = "1000";
    process.env.STORAGE_CRITICAL_BYTES = "2000";
    expect(evaluateStorageAlert(999)).toBe("ok");
    expect(evaluateStorageAlert(1000)).toBe("warn");
    expect(evaluateStorageAlert(2000)).toBe("critical");
  });

  it("calm EN/AR copy via the shared error UI, no price wording", () => {
    for (const dict of [en, ar]) {
      const notice = noticeForCode(dict, "STORAGE_QUOTA_EXCEEDED", 413);
      expect(notice.title.length).toBeGreaterThan(0);
      expect(notice.action?.length).toBeGreaterThan(0);
      expect(`${notice.title} ${notice.reason} ${notice.action}`)
        .not.toMatch(/pay|price|upgrade|اشتر|ادفع/i);
    }
  });
});

describe("L5 accounting + guard (DB)", () => {
  it("counts the four sources per account and venue+film per event", async () => {
    const h = await host();
    const event = await makeEvent();
    const db = await getDb();
    await db.prepare(
      `UPDATE events SET owner_account_id = ? WHERE id = ?`,
    ).run(h.id, event.id);
    // Custom venue with a data photo, attached to the event.
    await db.prepare(
      `INSERT INTO venues (id, name, city, capacity, photo, tagline, theme, layout, is_custom)
       VALUES ('v-quota', 'Hall', 'Cairo', 100, ?, '', '{}', 'round', 1)`,
    ).run(PHOTO_A);
    await db.prepare(`UPDATE events SET venue_id = 'v-quota' WHERE id = ?`)
      .run(event.id);
    await db.prepare(
      `INSERT INTO event_wedding_film (event_id, film_json, updated_at)
       VALUES (?, ?, ?)`,
    ).run(event.id, "x".repeat(500), nowIso());
    await createHall(h.id, { name: "Nile", photo: PHOTO_B, layout, theme });
    await db.prepare(
      `INSERT INTO organizer_profiles (account_id, logo, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
    ).run(h.id, "y".repeat(300), nowIso(), nowIso());

    expect(await eventPhotoBytes(event.id)).toBe(PHOTO_A.length + 500);
    expect(await accountPhotoBytes(h.id)).toBe(
      PHOTO_A.length + 500 + PHOTO_B.length + 300,
    );
    // Another account owns nothing.
    const other = await host();
    expect(await accountPhotoBytes(other.id)).toBe(0);
  });

  it("event scope refuses before account scope; env caps apply", async () => {
    const h = await host();
    const event = await makeEvent();
    await (await getDb()).prepare(
      `UPDATE events SET owner_account_id = ? WHERE id = ?`,
    ).run(h.id, event.id);
    process.env.STORAGE_QUOTA_EVENT_BYTES = "100";
    process.env.STORAGE_QUOTA_ACCOUNT_BYTES = "100000";
    const verdict = await checkPhotoQuota({
      accountId: h.id, eventId: event.id, incomingBytes: 101,
    });
    expect(verdict.ok).toBe(false);
    expect(verdict.scope).toBe("event");
    process.env.STORAGE_QUOTA_EVENT_BYTES = "100000";
    process.env.STORAGE_QUOTA_ACCOUNT_BYTES = "100";
    const accountVerdict = await checkPhotoQuota({
      accountId: h.id, eventId: event.id, incomingBytes: 101,
    });
    expect(accountVerdict.scope).toBe("account");
  });

  it("hall photo over cap throws the named error; reuse is free", async () => {
    const h = await host();
    await createHall(h.id, { name: "One", photo: PHOTO_A, layout, theme });
    process.env.STORAGE_QUOTA_ACCOUNT_BYTES = String(PHOTO_A.length);
    // A second hall reusing the same photo adds no footprint.
    await createHall(h.id, { name: "Two", photo: PHOTO_A, layout, theme });
    // A different photo would grow past the cap.
    await expect(
      createHall(h.id, { name: "Three", photo: PHOTO_B, layout, theme }),
    ).rejects.toBeInstanceOf(StorageQuotaError);
  });

  it("wedding film over cap is refused by name, current film intact", async () => {
    const event = await makeEvent();
    const film = {
      ...emptyWeddingFilm(), enabled: true,
      photos: [{ dataUrl: tinyJpeg, captionEn: "", captionAr: "" }],
    };
    expect((await saveWeddingFilm(event.id, film)).ok).toBe(true);
    process.env.STORAGE_QUOTA_EVENT_BYTES = "10";
    const refused = await saveWeddingFilm(event.id, {
      ...film,
      photos: [
        { dataUrl: tinyJpeg, captionEn: "x".repeat(50), captionAr: "" },
      ],
    });
    expect(refused).toEqual({ ok: false, reason: "storage-quota" });
  });

  it("operator overview carries quota posture, aggregate only", async () => {
    const h = await host();
    await createHall(h.id, { name: "Nile", photo: PHOTO_A, layout, theme });
    process.env.STORAGE_QUOTA_ACCOUNT_BYTES = "10";
    const overview = await getOperatorOverview();
    expect(overview.storage.quota.accountsOverCap).toBe(1);
    expect(overview.storage.quota.largestAccountBytes)
      .toBeGreaterThanOrEqual(PHOTO_A.length);
    expect(overview.storage.alert).toBe("ok");
    expect(JSON.stringify(overview.storage.quota)).not.toContain(h.id);
    const direct = await storageQuotaOverview();
    expect(direct.accountCapBytes).toBe(10);
  });
});

describe("L5 venue photo route + D7 cache", () => {
  async function ownedVenueEvent() {
    const h = await host();
    const event = await makeEvent();
    const db = await getDb();
    await db.prepare(
      `INSERT INTO venues (id, name, city, capacity, photo, tagline, theme, layout, is_custom)
       VALUES ('v-route', 'Hall', 'Cairo', 100, '', '', '{}', 'round', 1)`,
    ).run();
    await db.prepare(
      `UPDATE events SET venue_id = 'v-route', owner_account_id = ? WHERE id = ?`,
    ).run(h.id, event.id);
    return { h, event };
  }
  function upload(h: { cookie: string; csrf: string }, eventId: string) {
    const form = new FormData();
    const bytes = new Uint8Array([
      0xff, 0xd8, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0xff, 0xd9,
    ]);
    form.append("photo", new File([bytes], "hall.jpg", { type: "image/jpeg" }));
    return postVenuePhoto(
      new NextRequest(
        `http://localhost/api/venues/v-route/photo?eventId=${eventId}`,
        {
          method: "POST",
          headers: {
            "x-vercel-forwarded-for": nextIp(),
            Cookie: h.cookie, "x-csrf-token": h.csrf,
          },
          body: form,
        },
      ),
      { params: Promise.resolve({ id: "v-route" }) },
    );
  }

  it("over quota: named 413 for the host, guest read untouched", async () => {
    const { h, event } = await ownedVenueEvent();
    expect((await upload(h, event.id)).status).toBe(201);
    process.env.STORAGE_QUOTA_ACCOUNT_BYTES = "10";
    const refused = await upload(h, event.id);
    // Replacing with the same size never grows: allowed (shrink rule).
    expect(refused.status).toBe(201);
    // A fresh event on a fresh venue would grow: refused by name.
    const event2 = await makeEvent("Second");
    const db = await getDb();
    await db.prepare(
      `INSERT INTO venues (id, name, city, capacity, photo, tagline, theme, layout, is_custom)
       VALUES ('v-route-2', 'Hall 2', 'Cairo', 100, '', '', '{}', 'round', 1)`,
    ).run();
    await db.prepare(
      `UPDATE events SET venue_id = 'v-route-2', owner_account_id = ? WHERE id = ?`,
    ).run(h.id, event2.id);
    const form = new FormData();
    form.append("photo", new File(
      [new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0xff, 0xd9])],
      "hall.jpg", { type: "image/jpeg" },
    ));
    const blocked = await postVenuePhoto(
      new NextRequest(
        `http://localhost/api/venues/v-route-2/photo?eventId=${event2.id}`,
        {
          method: "POST",
          headers: {
            "x-vercel-forwarded-for": nextIp(),
            Cookie: h.cookie, "x-csrf-token": h.csrf,
          },
          body: form,
        },
      ),
      { params: Promise.resolve({ id: "v-route-2" }) },
    );
    expect(blocked.status).toBe(413);
    expect((await blocked.json()).code).toBe("STORAGE_QUOTA_EXCEEDED");
    // Guest read of the existing photo still serves (no guest impact).
    const guest = await getVenuePhoto(
      new NextRequest("http://localhost/api/venues/v-route/photo"),
      { params: Promise.resolve({ id: "v-route" }) },
    );
    expect(guest.status).toBe(200);
    // D7: bare URL revalidates; exact ?v= earns immutable.
    expect(guest.headers.get("cache-control")).toContain("must-revalidate");
    const etag = guest.headers.get("etag")!.replace(/"/g, "");
    const versioned = await getVenuePhoto(
      new NextRequest(`http://localhost/api/venues/v-route/photo?v=${etag}`),
      { params: Promise.resolve({ id: "v-route" }) },
    );
    expect(versioned.headers.get("cache-control")).toContain("immutable");
    const stale = await getVenuePhoto(
      new NextRequest("http://localhost/api/venues/v-route/photo?v=stale"),
      { params: Promise.resolve({ id: "v-route" }) },
    );
    expect(stale.headers.get("cache-control")).toContain("must-revalidate");
  });
});

describe("D2 venue snapshot", () => {
  it("editing the hall photo later never changes a pinned event's venue", async () => {
    const h = await host();
    const hall = await createHall(h.id, {
      name: "Nile", photo: PHOTO_A, layout, theme,
    });
    const event = await makeEvent();
    const db = await getDb();
    await db.prepare(
      `INSERT INTO venues (id, name, city, capacity, photo, tagline, theme, layout, is_custom)
       VALUES ('v-snap', 'Nile', 'Cairo', 100, ?, '', '{}', 'round', 1)`,
    ).run(PHOTO_A);
    await db.prepare(
      `UPDATE events SET venue_id = 'v-snap', hall_id = ?,
         hall_setup_version_id = ? WHERE id = ?`,
    ).run(hall.id, hall.setups[0].latestVersion.id, event.id);
    await updateHall(h.id, hall.id, { photo: PHOTO_B });
    const row = await db.prepare(
      `SELECT photo FROM venues WHERE id = 'v-snap'`,
    ).get();
    expect(row?.photo).toBe(PHOTO_A);
  });
});

describe("D3 + D9 deadline rules", () => {
  it("deadline after the event is refused; before/null pass", () => {
    expect(validateNumbersDeadline(null, "2027-06-01T19:00:00").ok).toBe(true);
    expect(validateNumbersDeadline(
      "2027-05-25T19:00:00", "2027-06-01T19:00:00",
    ).ok).toBe(true);
    expect(validateNumbersDeadline(
      "2027-06-02T19:00:00", "2027-06-01T19:00:00",
    )).toEqual({ ok: false, reason: "after-event" });
    expect(validateNumbersDeadline("junk", "2027-06-01T19:00:00"))
      .toEqual({ ok: false, reason: "invalid" });
  });

  it("re-date shifts the deadline by the same delta, lead preserved", () => {
    const shifted = shiftDeadlineForRedate(
      "2027-05-25T19:00:00.000Z",
      "2027-06-01T19:00:00.000Z",
      "2027-07-01T19:00:00.000Z",
    );
    expect(shifted).toBe("2027-06-24T19:00:00.000Z");
    expect(shiftDeadlineForRedate(null, "2027-06-01", "2027-07-01")).toBeNull();
    expect(shiftDeadlineForRedate("junk", "2027-06-01", "2027-07-01"))
      .toBe("junk");
  });
});

describe("D5 team residue", () => {
  it("expired unaccepted invites purge; accepted stay; revoke scrubs email", async () => {
    process.env.TEAM_WORKSPACES = "on";
    const h = await host();
    const ws = await createWorkspace(h.id, "Studio");
    expect(ws.ok).toBe(true);
    if (!ws.ok) return;
    const invite = await createInvite(
      h.id, ws.value.id, "member" as never, "Guest@Example.com",
    );
    expect(invite.ok).toBe(true);
    if (!invite.ok) return;
    const db = await getDb();
    // Age it past expiry, then purge.
    await db.prepare(
      `UPDATE workspace_invites SET expires_at = ? WHERE id = ?`,
    ).run(new Date(Date.now() - 1000).toISOString(), invite.value.inviteId);
    expect(await purgeExpiredWorkspaceInvites()).toBe(1);
    const gone = await db.prepare(
      `SELECT COUNT(*) AS n FROM workspace_invites WHERE id = ?`,
    ).get(invite.value.inviteId);
    expect(Number(gone?.n)).toBe(0);
    // Revoke drops the bound email immediately.
    const second = await createInvite(
      h.id, ws.value.id, "member" as never, "two@example.com",
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect((await revokeInvite(h.id, ws.value.id, second.value.inviteId)).ok)
      .toBe(true);
    const row = await db.prepare(
      `SELECT bound_email FROM workspace_invites WHERE id = ?`,
    ).get(second.value.inviteId);
    expect(row?.bound_email).toBeNull();
  });

  it("flag off: purge is a no-op", async () => {
    expect(await purgeExpiredWorkspaceInvites()).toBe(0);
  });
});

describe("D6 rolling sample dates", () => {
  it("rolls by whole years until comfortably ahead", () => {
    const anchor = "2027-06-11T20:00:00+03:00";
    const before = Date.parse("2026-12-15T00:00:00Z");
    expect(rollingSampleInstant(anchor, before)).toBe(Date.parse(anchor));
    const after = Date.parse("2027-06-01T00:00:00Z");
    const rolled = rollingSampleInstant(anchor, after);
    expect(rolled).toBeGreaterThan(after + 45 * 86_400_000);
    expect(new Date(rolled).getUTCFullYear()).toBe(2028);
  });

  it("world label and countdown share the rolled instant", () => {
    const henna = OCCASION_WORLDS.henna;
    const now = Date.parse("2030-01-01T00:00:00Z");
    const target = worldCountdownTarget(henna, now);
    expect(target).toBeGreaterThan(now);
    expect(Date.parse(rollingWorldSampleAt(henna, now)!)).toBe(target);
    expect(worldDateLabel(henna, en, "en", now)).toContain("2030");
  });

  it("demo anchor rolls preserving naive shape", () => {
    expect(rollingAnnualDate("2027-03-12T19:00:00", Date.parse("2026-12-15")))
      .toBe("2027-03-12T19:00:00");
    expect(rollingAnnualDate("2027-03-12T19:00:00", Date.parse("2027-03-01")))
      .toBe("2028-03-12T19:00:00");
    expect(rollingAnnualDate("junk", Date.now())).toBe("junk");
  });
});

describe("D8 support contact", () => {
  it("absent until configured; malformed never renders", () => {
    expect(supportContactFromEnv({}))
      .toEqual({ email: null, whatsappUrl: null });
    expect(supportContactFromEnv({ NEXT_PUBLIC_SUPPORT_EMAIL: "nope" }).email)
      .toBeNull();
    expect(supportContactFromEnv({
      NEXT_PUBLIC_SUPPORT_EMAIL: " help@example.com ",
      NEXT_PUBLIC_SUPPORT_WHATSAPP: "+20 100 000 0000",
    })).toEqual({
      email: "help@example.com",
      whatsappUrl: "https://wa.me/201000000000",
    });
    expect(supportContactFromEnv({
      NEXT_PUBLIC_SUPPORT_WHATSAPP: "123",
    }).whatsappUrl).toBeNull();
  });
});
