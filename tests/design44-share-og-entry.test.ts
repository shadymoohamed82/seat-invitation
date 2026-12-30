/**
 * Design44 lane B — share/OG/entry-card honesty.
 * 1. OG image is occasion-true (wedding gold arch/seal, engagement
 *    plum ribbon, birthday teal candles, graduation navy folio);
 *    other/null keeps the brand seal. Preview image == crawler image
 *    (one builder). No guest name ever in the card.
 * 2. Crawler card language is deterministic from the event's own
 *    name script (a crawler sends no language cookie): Arabic name
 *    -> Arabic date, English name -> English date, same card for
 *    every requester, preview identical. Date pinned to Cairo so
 *    server TZ cannot shift the day.
 * 3. Public/general-link guest awaiting host approval gets the
 *    EntryCard ticket surface honestly: event + own name + party,
 *    NO fake seat, NO entry code, NO QR ghost, no "confirmed"
 *    words. Confirmation-only confirmed: no QR/code/perforation.
 *    QR only when the door is QR mode and the guest is confirmed.
 */
import * as React from "react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
(globalThis as unknown as { React: typeof React }).React = React;
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  ogCardForOccasion,
  ogCardSvg,
  shareCardLang,
  shareDateLabel,
} from "@/lib/shared/og-card";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import { publicShareMetadata } from "@/lib/shared/seo";
import { studioShareCard } from "@/components/studio/share-card";
import { getDict } from "@/lib/i18n";
import { DEFAULT_EVENT_THEME, type Event, type Guest } from "@/lib/types";
import EntryCard from "@/components/invite/EntryCard";

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");
const en = getDict("en");
/** renderToString escapes apostrophes; compare in rendered form. */
const esc = (t: string) => t.replace(/'/g, "&#x27;");

describe("1 · occasion-true OG image, one builder", () => {
  const cases = [
    ["wedding", "/og-wedding.png", "arch-seal"],
    ["engagement", "/og-engagement.png", "ribbon"],
    ["birthday", "/og-birthday.png", "candles"],
    ["graduation", "/og-graduation.png", "folio"],
  ] as const;

  it("each launch occasion gets its own image + motif + world palette", () => {
    const images = new Set<string>();
    for (const [occasion, image, motif] of cases) {
      const card = ogCardForOccasion(occasion);
      expect(card.image).toBe(image);
      expect(card.motif).toBe(motif);
      expect(card.accent).toBe(OCCASION_WORLDS[occasion].palette.accent);
      expect(card.ground).toBe("#0B1740"); // Identity33: one night field, occasion accent inside it
      images.add(card.image);
      const svg = ogCardSvg(occasion);
      expect(svg).toContain(`data-motif="${motif}"`);
      expect(svg).toContain(card.accent);
      expect(svg).toContain(card.ground);
      // Language-neutral, name-free artwork: no text element at all,
      // so no guest/event name can ever ride the image.
      expect(svg).not.toContain("<text");
    }
    expect(images.size).toBe(4);
    // Gold belongs to the wedding alone.
    expect(ogCardForOccasion("birthday").accent).not.toBe(
      ogCardForOccasion("wedding").accent,
    );
  });

  it("non-launch / unknown occasion keeps the brand seal, honestly", () => {
    for (const t of ["conference", "annual-dinner", "custom", null, undefined]) {
      expect(ogCardForOccasion(t).image).toBe("/og-seal.png");
    }
  });

  it("each occasion PNG exists, is a PNG, and is 1200x630", () => {
    for (const [, image] of cases) {
      const buf = fs.readFileSync(path.join(ROOT, "public", image));
      expect([...buf.subarray(0, 8)]).toEqual([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);
      expect(buf.readUInt32BE(16)).toBe(1200);
      expect(buf.readUInt32BE(20)).toBe(630);
      expect(buf.length).toBeGreaterThan(1000);
    }
  });

  it("publicShareMetadata carries the occasion image; default stays seal", () => {
    const card = publicShareMetadata(
      "ar", "Brand", "Title", "Desc", ogCardForOccasion("birthday").image,
    );
    expect(card.openGraph?.images).toEqual([
      { url: "/og-birthday.png", alt: "Brand", width: 1200, height: 630 },
    ]);
    expect(card.twitter?.images).toEqual(["/og-birthday.png"]);
    const plain = publicShareMetadata("en", "Brand", "Title", "Desc");
    expect(plain.openGraph?.images).toEqual([
      { url: "/og-seal.png", alt: "Brand", width: 1200, height: 630 },
    ]);
  });

  it("studio preview image == crawler image for the occasion", () => {
    const base = {
      name: "Sara Birthday", sampleName: "Sample", date: "2027-05-31T19:00",
      lang: "en" as const, brand: "Seat Invitation",
    };
    expect(studioShareCard({ ...base, occasion: "birthday" }).image)
      .toBe(ogCardForOccasion("birthday").image);
    expect(studioShareCard({ ...base, occasion: "graduation" }).image)
      .toBe("/og-graduation.png");
    expect(studioShareCard(base).image).toBe("/og-seal.png");
    // The handover preview passes its real occasion through.
    const share = read("src/components/studio/StudioShare.tsx");
    expect(share.match(/occasion=\{occasion\}/g)?.length).toBe(2);
  });

  it("both invite metadata builders use the occasion image", () => {
    for (const p of [
      "src/app/invite/[token]/page.tsx",
      "src/app/invite/general/[eventId]/page.tsx",
    ]) {
      const meta = read(p).slice(
        read(p).indexOf("generateMetadata"),
        read(p).indexOf("export default"),
      );
      expect(meta).toContain("ogCardForOccasion(event.eventType).image");
      expect(meta).not.toContain("guest.name");
    }
  });
});

describe("2 · crawler card date language, deterministic", () => {
  it("language follows the event name's own script, not a cookie", () => {
    expect(shareCardLang("أحمد ومريم")).toBe("ar");
    expect(shareCardLang("Ahmed & Mariam")).toBe("en");
    expect(shareCardLang("حفل تخرج Sara")).toBe("ar");
    expect(shareCardLang("Sara حفل")).toBe("en");
    // No letters at all: platform default language (Arabic-first).
    expect(shareCardLang("2027")).toBe("ar");
    expect(shareCardLang("")).toBe("ar");
  });

  it("Arabic name -> Arabic date, English name -> English date", () => {
    const iso = "2027-06-18T19:00:00+03:00";
    const ar = shareDateLabel(iso, shareCardLang("أحمد ومريم"));
    expect(ar).toMatch(/[\u0600-\u06FF]/);
    expect(ar).not.toContain("June");
    const enLabel = shareDateLabel(iso, shareCardLang("Ahmed & Mariam"));
    expect(enLabel).toContain("June 18, 2027");
    expect(enLabel).not.toMatch(/[\u0600-\u06FF]/);
  });

  it("day is pinned to Cairo, never the server's timezone", () => {
    // 00:30 Cairo on the 19th is still the 18th in UTC.
    expect(shareDateLabel("2027-06-19T00:30:00+03:00", "en"))
      .toContain("June 19, 2027");
    // A draft wall-clock value labels its own wall date, so the
    // studio preview matches the published card exactly.
    expect(shareDateLabel("2027-06-18T19:00", "en"))
      .toBe(shareDateLabel("2027-06-18T19:00:00+03:00", "en"));
  });

  it("preview date language == crawler date language, UI lang aside", () => {
    const arCard = studioShareCard({
      name: "أحمد ومريم", sampleName: "Sample", date: "2027-06-18T19:00",
      lang: "en", brand: "Brand", occasion: "wedding",
    });
    expect(arCard.description).toMatch(/[\u0600-\u06FF]/);
    const enCard = studioShareCard({
      name: "Ahmed & Mariam", sampleName: "Sample", date: "2027-06-18T19:00",
      lang: "ar", brand: "Brand", occasion: "wedding",
    });
    expect(enCard.description).toContain("June 18, 2027");
  });

  it("invite metadata reads no language cookie (same card for all)", () => {
    for (const p of [
      "src/app/invite/[token]/page.tsx",
      "src/app/invite/general/[eventId]/page.tsx",
    ]) {
      const src = read(p);
      const meta = src.slice(
        src.indexOf("generateMetadata"),
        src.indexOf("export default"),
      );
      expect(meta).not.toContain("LANG_COOKIE");
      expect(meta).toContain("shareCardLang(event.name)");
      expect(meta).toContain("shareDateLabel(event.date, lang)");
    }
  });
});

function fixture(over: {
  event?: Partial<Event>;
  guest?: Partial<Guest>;
  props?: Record<string, unknown>;
} = {}) {
  const event = {
    name: "Ahmed & Mariam",
    date: "2027-06-18T19:00:00+03:00",
    eventType: "wedding",
    doorMode: "qr",
    mealOptions: [],
    mealOptionsAr: [],
    ...over.event,
  } as Event;
  const guest = {
    name: "Sara Ahmed",
    partySize: 2,
    meal: null,
    isVip: false,
    entryCode: "K7QX2M",
    accessRequest: null,
    ...over.guest,
  } as Guest;
  return renderToString(
    createElement(EntryCard, {
      guest,
      event,
      venue: null,
      theme: DEFAULT_EVENT_THEME,
      seatsSummary: "",
      qrUrl: "data:image/png;base64,iVBORw0KGgo=",
      token: "tok",
      hasSeating: false,
      ...over.props,
    }),
  );
}

describe("3 · public-link guest gets an honest ticket surface", () => {
  it("awaiting approval: ticket with name/party, no seat/code/QR/confirmed", () => {
    const html = fixture({
      props: { awaitingApproval: true, seatsSummary: "T-01 · Seat 1" },
    });
    expect(html).toContain("entry-ticket");
    expect(html).toContain("Ahmed &amp; Mariam");
    expect(html).toContain("Sara Ahmed");
    expect(html).toContain(esc(en.waitingApprovalTitle));
    expect(html).toContain(esc(en.waitingApprovalWhy));
    // Nothing fake, nothing premature:
    expect(html).not.toContain("K7QX2M");
    expect(html).not.toContain("data:image/png");
    expect(html).not.toContain("T-01");
    expect(html).not.toContain("data-ticket-perforation");
    expect(html).not.toContain(esc(en.youAreIn));
    expect(html).not.toContain(esc(en.showAtDoor));
    expect(html).not.toContain(esc(en.ticketKeepScreenshot));
  });

  it("confirmation-only confirmed: no QR ghost, no code, no stub", () => {
    const html = fixture({ event: { doorMode: "name-list" } });
    expect(html).toContain(esc(en.youAreIn));
    expect(html).toContain(esc(en.ticketConfirmedSimple));
    expect(html).not.toContain("data:image/png");
    expect(html).not.toContain("K7QX2M");
    expect(html).not.toContain("data-ticket-perforation");
  });

  it("QR door confirmed: QR + code; name-list door: code line, no QR", () => {
    const qr = fixture();
    expect(qr).toContain("data:image/png");
    expect(qr).toContain("K7QX2M");
    expect(qr).toContain(esc(en.showAtDoor));
    const nameList = fixture({
      event: { eventType: "annual-dinner", doorMode: "name-list", mealOptions: ["Meat"] },
      guest: { meal: "Meat" },
    });
    expect(nameList).not.toContain("data:image/png");
    expect(nameList).toContain("K7QX2M");
  });

  it("QR mode with no real code yet renders no QR skeleton ghost", () => {
    const html = fixture({
      guest: { entryCode: null },
      props: { qrUrl: null },
    });
    expect(html).not.toContain("data:image/png");
    expect(html).not.toContain(en.entryCode);
  });

  it("waiting screen reuses EntryCard; flow passes the real guest", () => {
    const status = read("src/components/invite/StatusScreens.tsx");
    const waiting = status.slice(status.indexOf("export function WaitingScreen"));
    expect(waiting).toContain("<EntryCard");
    expect(waiting).toContain("awaitingApproval");
    expect(waiting).toContain('seatsSummary=""');
    expect(waiting).toContain("qrUrl={null}");
    const flow = read("src/components/InviteFlow.tsx");
    const call = flow.slice(flow.indexOf("<WaitingScreen"));
    expect(call.slice(0, 400)).toContain("guest={guest}");
    expect(call.slice(0, 400)).toContain("token={token}");
  });
});
