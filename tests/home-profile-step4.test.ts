/**
 * Integration round, Step 4 — "Home/profile correctness".
 *
 * Proves, on a scratch SQLite database (never live):
 * - translateKnownMessage covers every server message the profile
 *   save can return (14 pre-existing O4 messages + 4 new server
 *   logo-gate messages), in EN and in AR — an uncovered message
 *   would read as the generic error in Arabic instead of the
 *   reason, which is exactly the F34 leak this step closes;
 * - the server-side logo gates (organizer-logo-server.ts) refuse
 *   the same logos the client refuses (too small, too wide, wrong
 *   type, unreadable) and accept a valid 256 px logo, an SVG and a
 *   3:1 logo — in upsertOrganizerProfile (the single server write
 *   path; the schema is shape-only) and end to end through PUT
 *   /api/organizer/profile, which stores nothing on refusal;
 * - the profile draft dirty check (profile-draft.ts): identical
 *   drafts are clean, any field edit is dirty;
 * - resolveChromePath (scripts/verify-screens.ts): CHROME_PATH
 *   wins when set; otherwise the newest cached Playwright
 *   Chromium with a binary is found (PLAYWRIGHT_BROWSERS_PATH
 *   first, then ~/.cache/ms-playwright), and a machine with no
 *   Chromium cache falls back to the legacy path. The cache tests
 *   build a FAKE cache in a temp HOME — nothing here asserts the
 *   real machine has Chromium installed (CI #127: the GitHub
 *   runner has no Playwright cache, which is what the old
 *   environment-coupled test tripped on).
 *
 * The HomeSignInForm reset mode itself is proved by the jsdom
 * render test (tests/home-signin-reset.test.ts): this file's
 * wrong-code refusal is at the route level in auth-matrix.test.ts
 * (POST /api/auth/reset, 403 WRONG_RESET_CODE).
 */
import { describe, expect, it, afterEach } from "vitest";
import { NextRequest } from "next/server";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import {
  __setDbForTests,
  closeDb,
} from "@/lib/db";
import { migrateDatabase } from "@/lib/migrations";
import { dicts, translateKnownMessage } from "@/lib/i18n";
import { createAccount, createSession } from "@/lib/host-accounts";
import {
  getOrganizerProfile,
  organizerProfileInputSchema,
  upsertOrganizerProfile,
} from "@/lib/organizer-profiles";
import {
  LOGO_SERVER_MESSAGES,
  validateLogoDataUrl,
} from "@/lib/organizer-logo-server";
import {
  draftFromProfile,
  profileDraftIsDirty,
} from "@/lib/profile-draft";
import { PUT as putProfileRoute } from "@/app/api/organizer/profile/route";
import { resolveChromePath } from "../scripts/verify-screens";

afterEach(async () => {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
});

async function freshDb(name: string): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `seat-step4-${name}-`));
  const file = path.join(dir, "test.db");
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = file;
  await migrateDatabase();
}

let ipCounter = 1;
function req(
  method: string,
  url: string,
  opts: { body?: unknown; session?: { token: string; csrf: string } } = {},
): NextRequest {
  const ip = `203.0.113.${(ipCounter++ % 250) + 1}`;
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": ip,
    "x-forwarded-for": ip,
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.session) {
    headers.Cookie = `si_session=${opts.session.token}; si_csrf=${opts.session.csrf}`;
    headers["x-csrf-token"] = opts.session.csrf;
  }
  return new NextRequest(new URL(url), {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

async function makeSession(email: string) {
  const { account } = await createAccount(email, "correct-horse-battery-staple");
  const { token, csrfToken } = await createSession(account.id, "Step4 device");
  return { id: account.id, session: { token, csrf: csrfToken } };
}

const PROFILE_URL = "http://localhost/api/organizer/profile";

/** Minimal PNG bytes (solid gold), built with node:zlib — no fixture file. */
function pngDataUrl(width: number, height: number): string {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const row = Buffer.alloc(1 + width * 4);
  for (let x = 0; x < width; x++) {
    row[1 + x * 4] = 201;
    row[2 + x * 4] = 162;
    row[3 + x * 4] = 39;
    row[4 + x * 4] = 255;
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const crcTable: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, sum]);
  };
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

/** Minimal JPEG bytes with a SOF0 segment carrying width/height. */
function jpegDataUrl(width: number, height: number): string {
  const sof = Buffer.alloc(19);
  sof[0] = 0xff;
  sof[1] = 0xc0;
  sof.writeUInt16BE(17, 2); // segment length
  sof[4] = 8; // precision
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  sof[9] = 3; // components
  const app0 = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ]);
  const jpeg = Buffer.concat([app0, sof, Buffer.from([0xff, 0xd9])]);
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}

/** Minimal WebP bytes: a VP8X chunk carrying canvas width/height. */
function webpDataUrl(width: number, height: number): string {
  const buf = Buffer.alloc(30);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(22, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8X", 12, "ascii");
  buf.writeUInt32LE(10, 16);
  buf.writeUIntLE(width - 1, 24, 3);
  buf.writeUIntLE(height - 1, 27, 3);
  return `data:image/webp;base64,${buf.toString("base64")}`;
}

const TINY_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const SVG_LOGO = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40" fill="#C9A227"/></svg>').toString("base64")}`;
const GIF_LOGO = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
const TRUNCATED_PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("Step 4: translateKnownMessage covers the profile save's server messages", () => {
  // Every English string the PUT route can hand the editor in
  // `error` (organizer-profiles.ts zod messages + the sanitize.ts
  // meal schemas + the allowlisted thrown default-hall message),
  // plus the four new server logo-gate messages. Each must render
  // as real in-language copy — never the English original in
  // Arabic, never the generic fallback.
  const MESSAGES: Array<{ text: string; enKey: string; arKey: string }> = [
    { text: "The brand colour must be a hex colour like #C9A227", enKey: "profileColourHex", arKey: "profileColourHex" },
    { text: "That colour is too dark on black — pick a brighter accent", enKey: "profileColourLow", arKey: "profileColourLow" },
    { text: "The English name must use English letters — Arabic text would show up in the English invitation.", enKey: "mealNameEnScript", arKey: "mealNameEnScript" },
    { text: "The Arabic name must use Arabic letters — English text would show up in the Arabic invitation.", enKey: "mealNameArScript", arKey: "mealNameArScript" },
    { text: "Contact is too long — at most 120 characters", enKey: "profileContactTooLong", arKey: "profileContactTooLong" },
    { text: "Logo is too large — at most 400,000 characters", enKey: "profileLogoTooLargeServer", arKey: "profileLogoTooLargeServer" },
    { text: "Logo must be an image data URL", enKey: "profileLogoNotDataUrl", arKey: "profileLogoNotDataUrl" },
    { text: "That default hall could not be found — pick it from the list.", enKey: "profileDefaultHallNotFound", arKey: "profileDefaultHallNotFound" },
    { text: "A meal option needs a name", enKey: "mealOptionNeedsName", arKey: "mealOptionNeedsName" },
    { text: "A meal option is too long — at most 40 characters", enKey: "mealOptionTooLong", arKey: "mealOptionTooLong" },
    { text: "The English meal name must use English letters — Arabic text would show up in the English invitation.", enKey: "mealOptionEnScript", arKey: "mealOptionEnScript" },
    { text: "An Arabic meal name is too long — at most 40 characters", enKey: "mealOptionArTooLong", arKey: "mealOptionArTooLong" },
    { text: "The Arabic meal name must use Arabic letters — English text would show up in the Arabic invitation.", enKey: "mealOptionArScript", arKey: "mealOptionArScript" },
    { text: "Too many meal options (max 8)", enKey: "mealOptionsTooMany", arKey: "mealOptionsTooMany" },
    { text: "That logo is too small — at least 256 px on the short side, or it turns blurry.", enKey: "profileLogoTooSmall", arKey: "profileLogoTooSmall" },
    { text: "That logo is too wide or too tall to read as a mark — a square-ish image works best.", enKey: "profileLogoTooWide", arKey: "profileLogoTooWide" },
    { text: "That file is not an image. Choose a PNG, JPG, WebP or SVG file.", enKey: "profileLogoWrongType", arKey: "profileLogoWrongType" },
    { text: "That image could not be read. Try another file.", enKey: "profileLogoUnreadable", arKey: "profileLogoUnreadable" },
  ];

  it("all 18 messages translate to the dict entry in both languages", () => {
    expect(MESSAGES).toHaveLength(18);
    for (const { text, enKey, arKey } of MESSAGES) {
      expect(translateKnownMessage(text, dicts.en)).toBe(
        (dicts.en as Record<string, string>)[enKey],
      );
      const ar = translateKnownMessage(text, dicts.ar);
      expect(ar).toBe((dicts.ar as Record<string, string>)[arKey]);
      expect(ar).not.toBe(text);
    }
  });

  it("the already-covered name message still maps (regression guard)", () => {
    expect(
      translateKnownMessage("Name is too long — at most 120 characters", dicts.ar),
    ).toBe(dicts.ar.guestNameTooLong);
  });
});

describe("Step 4: server-side logo gates (organizer-logo-server.ts)", () => {
  it("accepts a valid 256 px logo, a 3:1 logo, an SVG and a JPEG/WebP", () => {
    expect(validateLogoDataUrl(pngDataUrl(256, 256))).toBeNull();
    expect(validateLogoDataUrl(pngDataUrl(768, 256))).toBeNull(); // aspect exactly 3:1, short side 256
    expect(validateLogoDataUrl(pngDataUrl(512, 512))).toBeNull();
    expect(validateLogoDataUrl(SVG_LOGO)).toBeNull();
    expect(validateLogoDataUrl(jpegDataUrl(256, 256))).toBeNull();
    expect(validateLogoDataUrl(webpDataUrl(256, 256))).toBeNull();
  });

  it("refuses a too-small logo (the 1x1 test PNG the client would refuse)", () => {
    expect(validateLogoDataUrl(TINY_PNG)).toBe("too-small");
    expect(validateLogoDataUrl(pngDataUrl(100, 100))).toBe("too-small");
    expect(validateLogoDataUrl(jpegDataUrl(100, 100))).toBe("too-small");
    expect(validateLogoDataUrl(webpDataUrl(100, 100))).toBe("too-small");
  });

  it("refuses a too-wide logo (aspect over 3:1 either way)", () => {
    expect(validateLogoDataUrl(pngDataUrl(800, 256))).toBe("too-wide");
    expect(validateLogoDataUrl(pngDataUrl(256, 800))).toBe("too-wide");
    expect(validateLogoDataUrl(jpegDataUrl(800, 256))).toBe("too-wide");
    // A 400x100 logo is BOTH too small and too wide — the short-side
    // gate fires first, exactly like the client (organizer-logo.ts).
    expect(validateLogoDataUrl(pngDataUrl(400, 100))).toBe("too-small");
  });

  it("refuses a wrong-type logo and an unreadable one", () => {
    expect(validateLogoDataUrl(GIF_LOGO)).toBe("wrong-type");
    expect(validateLogoDataUrl(TRUNCATED_PNG)).toBe("unreadable");
    expect(validateLogoDataUrl("not-a-data-url")).toBe("unreadable");
    expect(validateLogoDataUrl("data:image/png,not-base64")).toBe("unreadable");
  });

  it("the server messages are the editor's dict sentences (in-language at render)", () => {
    expect(LOGO_SERVER_MESSAGES["too-small"]).toBe(dicts.en.profileLogoTooSmall);
    expect(LOGO_SERVER_MESSAGES["too-wide"]).toBe(dicts.en.profileLogoTooWide);
    expect(LOGO_SERVER_MESSAGES["wrong-type"]).toBe(dicts.en.profileLogoWrongType);
    expect(LOGO_SERVER_MESSAGES.unreadable).toBe(dicts.en.profileLogoUnreadable);
  });

  it("the schema is shape-only: cap and data-URL format, never byte decoding", () => {
    // Out-of-spec DIMENSIONS pass the schema — the gates live in
    // upsertOrganizerProfile (below), not here. A dimension check
    // in the schema would refuse an at-cap size probe whose bytes
    // are not a decodable image (organizer-profile.test.ts).
    expect(organizerProfileInputSchema.safeParse({ logo: TINY_PNG }).success).toBe(true);
    expect(organizerProfileInputSchema.safeParse({ logo: pngDataUrl(800, 256) }).success).toBe(true);
    expect(organizerProfileInputSchema.safeParse({ logo: pngDataUrl(256, 256) }).success).toBe(true);
    expect(organizerProfileInputSchema.safeParse({ logo: SVG_LOGO }).success).toBe(true);
    expect(organizerProfileInputSchema.safeParse({ logo: "" }).success).toBe(true);
    expect(organizerProfileInputSchema.safeParse({ logo: null }).success).toBe(true);
    const overCap = organizerProfileInputSchema.safeParse({ logo: `data:image/png;base64,${"A".repeat(400_000)}` });
    expect(overCap.success).toBe(false);
    if (!overCap.success) {
      expect(overCap.error.issues[0]?.message).toBe(
        "Logo is too large — at most 400,000 characters",
      );
    }
    expect(
      organizerProfileInputSchema.safeParse({ logo: "https://example.com/logo.png" }).success,
    ).toBe(false);
  });

  it("upsert refuses a too-small logo, a too-wide logo and garbage bytes with the dict message", async () => {
    await freshDb("logo-upsert");
    const { account } = await createAccount(`step4-upsert-${Date.now()}@example.com`, "correct-horse-battery-staple");
    await expect(
      upsertOrganizerProfile(account.id, { logo: TINY_PNG }),
    ).rejects.toThrow(
      "That logo is too small — at least 256 px on the short side, or it turns blurry.",
    );
    await expect(
      upsertOrganizerProfile(account.id, { logo: pngDataUrl(800, 256) }),
    ).rejects.toThrow(
      "That logo is too wide or too tall to read as a mark — a square-ish image works best.",
    );
    await expect(
      upsertOrganizerProfile(account.id, { logo: TRUNCATED_PNG }),
    ).rejects.toThrow("That image could not be read. Try another file.");
    // "A"-repeated bytes decode but are not an image at all.
    await expect(
      upsertOrganizerProfile(account.id, { logo: `data:image/png;base64,${"A".repeat(100)}` }),
    ).rejects.toThrow("That image could not be read. Try another file.");
    expect(await getOrganizerProfile(account.id)).toBeNull();
    // A valid 256 px logo still saves through the same path.
    const valid = pngDataUrl(256, 256);
    const saved = await upsertOrganizerProfile(account.id, { displayName: "Org", logo: valid });
    expect(saved.created).toBe(true);
    expect(saved.profile.logo).toBe(valid);
  });

  it("PUT refuses an out-of-spec logo (400) and stores nothing; a valid logo saves (201)", async () => {
    await freshDb("logo-put");
    const me = await makeSession(`step4-logo-${Date.now()}@example.com`);
    const refused = await putProfileRoute(
      req("PUT", PROFILE_URL, { body: { logo: TINY_PNG }, session: me.session }),
    );
    expect(refused.status).toBe(400);
    const refusedData = (await refused.json()) as { code?: string; error?: string };
    expect(refusedData.code).toBe("VALIDATION_FAILED");
    expect(refusedData.error).toBe(
      "That logo is too small — at least 256 px on the short side, or it turns blurry.",
    );
    expect(await getOrganizerProfile(me.id)).toBeNull();

    const wide = await putProfileRoute(
      req("PUT", PROFILE_URL, { body: { logo: pngDataUrl(800, 256) }, session: me.session }),
    );
    expect(wide.status).toBe(400);
    expect(await getOrganizerProfile(me.id)).toBeNull();

    const valid = pngDataUrl(256, 256);
    const saved = await putProfileRoute(
      req("PUT", PROFILE_URL, { body: { displayName: "Org", logo: valid }, session: me.session }),
    );
    expect(saved.status).toBe(201);
    expect((await getOrganizerProfile(me.id))?.logo).toBe(valid);
  });
});

describe("Step 4: profile draft dirty check (profile-draft.ts)", () => {
  it("an unchanged draft is clean; any edit is dirty", () => {
    const base = draftFromProfile(null);
    expect(profileDraftIsDirty(base, draftFromProfile(null))).toBe(false);
    expect(profileDraftIsDirty({ ...base, displayName: "Meridian" }, base)).toBe(true);
    expect(profileDraftIsDirty({ ...base, logo: TINY_PNG }, base)).toBe(true);
    expect(profileDraftIsDirty({ ...base, showOnInvitations: false }, base)).toBe(true);
    expect(
      profileDraftIsDirty({ ...base, meals: [{ en: "Meat", ar: "" }] }, base),
    ).toBe(true);
    expect(
      profileDraftIsDirty({ ...base, defaultDoorMode: "qr" }, base),
    ).toBe(true);
    // Editing a field back to its saved value is clean again.
    const edited = { ...base, displayName: "Meridian" };
    expect(profileDraftIsDirty({ ...edited, displayName: "" }, base)).toBe(false);
  });

  it("draftFromProfile loads a saved profile round-trip clean", () => {
    const profile = {
      accountId: "a",
      displayName: "Org",
      displayNameAr: null,
      organizationName: null,
      organizationNameAr: null,
      logo: null,
      colours: null,
      contact: null,
      contactWhatsapp: null,
      contactEmail: null,
      showOnInvitations: true,
      defaultVenueId: null,
      defaultMealOptions: null,
      defaultMealOptionsAr: null,
      defaultDoorMode: null,
      defaultLanguage: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    } as Parameters<typeof draftFromProfile>[0];
    expect(profileDraftIsDirty(draftFromProfile(profile), draftFromProfile(profile))).toBe(false);
  });
});

describe("Step 4: verify-screens resolves Chromium without the workaround", () => {
  const OLD_ENV = { ...process.env };

  afterEach(() => {
    process.env = { ...OLD_ENV };
  });

  // A fake Playwright cache under a temp dir — no assertion here
  // depends on the real machine's cache (the GitHub runner has
  // none, which is what failed CI #127: the old test asserted a
  // real Chromium exists under ~/.cache/ms-playwright).
  function makeFakeCache(
    root: string,
    versions: Array<{ name: string; withBinary: boolean }>,
  ): string {
    const cache = path.join(root, ".cache/ms-playwright");
    for (const v of versions) {
      const dir = path.join(cache, v.name, "chrome-linux");
      fs.mkdirSync(dir, { recursive: true });
      if (v.withBinary) fs.writeFileSync(path.join(dir, "chrome"), "");
    }
    return cache;
  }

  it("CHROME_PATH wins when set", () => {
    process.env.CHROME_PATH = "/tmp/fake-chrome";
    expect(resolveChromePath()).toBe("/tmp/fake-chrome");
  });

  it("without CHROME_PATH it finds the newest cached Chromium that has a binary", () => {
    delete process.env.CHROME_PATH;
    delete process.env.PLAYWRIGHT_BROWSERS_PATH;
    process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), "seat-step4-fakehome-"));
    // Newer chromium-1200 exists but has NO binary — the resolver
    // must skip it and pick chromium-1148, which does.
    const cache = makeFakeCache(process.env.HOME, [
      { name: "chromium-1148", withBinary: true },
      { name: "chromium-1200", withBinary: false },
    ]);
    expect(resolveChromePath()).toBe(
      path.join(cache, "chromium-1148/chrome-linux/chrome"),
    );
  });

  it("PLAYWRIGHT_BROWSERS_PATH wins over the default cache", () => {
    delete process.env.CHROME_PATH;
    process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), "seat-step4-fakehome-"));
    makeFakeCache(process.env.HOME, [{ name: "chromium-1148", withBinary: true }]);
    const customRoot = fs.mkdtempSync(path.join(os.tmpdir(), "seat-step4-pwpath-"));
    const customChromeDir = path.join(customRoot, "chromium-1200", "chrome-linux");
    fs.mkdirSync(customChromeDir, { recursive: true });
    fs.writeFileSync(path.join(customChromeDir, "chrome"), "");
    process.env.PLAYWRIGHT_BROWSERS_PATH = customRoot;
    expect(resolveChromePath()).toBe(path.join(customChromeDir, "chrome"));
  });

  it("with no Chromium cache at all it falls back to the legacy path", () => {
    delete process.env.CHROME_PATH;
    delete process.env.PLAYWRIGHT_BROWSERS_PATH;
    process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), "seat-step4-nohome-"));
    expect(resolveChromePath()).toBe(
      path.join(process.env.HOME, ".cache/ms-playwright/chromium-1255/chrome-linux64/chrome"),
    );
  });
});
