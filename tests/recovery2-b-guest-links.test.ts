/**
 * Recovery2 B — guest management + shared/private links honesty.
 * Defects reproduced fail-first:
 * 1. Closed shared (general) link still offered sticky WhatsApp +
 *    copy sheet — host sends a link guests only hit "closed" on.
 * 2. Private guest with no token rendered a copyable /invite/ link.
 * 3. Excel import never flagged duplicate-existing / duplicate-in-list
 *    (paste path did) — re-importing a file silently doubled guests.
 * 4. Remove/undo showed "removed + Undo" even when the PATCH failed.
 */
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

import "@/lib/i18n";
import { getDict } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import LinksPanel from "@/components/dashboard/LinksPanel";
import { flagImportedRows } from "@/lib/shared/paste-organize";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");
const theme = { gold: "#c9a227" } as never;
const future = new Date(Date.now() + 60 * 86400_000).toISOString();

function render(lang: "en" | "ar", el: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, { initialLang: lang, initialDict: getDict(lang) }, el),
  );
}
const event = (o: object) => ({
  id: "ev1", name: "Sara & Omar", date: future, linkMode: "general",
  generalOpen: true, seatCap: null, generalLinkOpens: 0, ...o,
});
const panel = (lang: "en" | "ar", ev: object, guests: object[] = []) =>
  render(lang, React.createElement(LinksPanel, {
    event: ev, guests, waitingCount: 0, resends: [], theme,
    busy: false, hasSeating: false,
    onPatchSettings: () => {}, onInviteSent: () => {},
  } as never));

describe("shared link truthfulness", () => {
  it("open shared link still shares (characterisation)", () => {
    const html = panel("en", event({}));
    expect(html).toContain("wa.me");
    expect(html).toContain("/invite/general/");
  });
  it("closed shared link offers no WhatsApp/copy, says closed EN+AR", () => {
    for (const lang of ["en", "ar"] as const) {
      const html = panel(lang, event({ generalOpen: false }));
      expect(html).not.toContain("wa.me");
      expect(html).not.toContain("/invite/general/");
      expect(html).toContain(getDict(lang).generalLinkClosed);
    }
  });
  it("private guest without a token gets no empty /invite/ link", () => {
    const guest = {
      id: "g1", name: "No Token", status: "INVITED", source: "private",
      approved: true, accessRequest: null, mode: "choose", seats: [],
      isSample: false, isWalkin: false, waitlistAt: null, token: null, phone: null,
    };
    const html = panel("en", event({ linkMode: "private" }), [guest]);
    expect(html).toContain("No Token");
    expect(html).not.toContain("wa.me");
    expect(html).not.toMatch(/\/invite\/["<]/);
  });
});

describe("import duplicate flags (Excel = paste)", () => {
  const row = (name: string, phone: string | null = null) => ({
    name, partySize: 1, group: null, phone, warning: null, source: name,
  });
  it("flags existing (folded name + phone) and in-list duplicates", () => {
    const flagged = flagImportedRows(
      [row("فاطمه علي"), row("New Guest", "0100 123 4567"), row("New Guest"), row("Fresh Person")],
      [{ name: "فاطمة علي", phone: null }, { name: "Other", phone: "+201001234567" }],
    );
    expect(flagged[0].flags).toContain("duplicate-existing");
    expect(flagged[1].flags).toContain("duplicate-existing");
    expect(flagged[2].flags).toContain("duplicate-in-list");
    expect(flagged[3].flags).toEqual([]);
  });
  it("GuestManager Excel path uses the shared flagging", () => {
    expect(read("src/components/GuestManager.tsx")).toContain("flagImportedRows");
  });
});

describe("remove/undo honesty", () => {
  it("removed notice only after a successful remove; undo clears only on success", () => {
    const src = read("src/components/GuestManager.tsx");
    expect(src).toMatch(/const failed = await guestAction\(guestId, "remove"\);\s*if \(!failed\) setRemovedNotice/);
    expect(src).toMatch(/const failed = await guestAction\(removedNotice\.id, "restore"\);\s*if \(!failed\) setRemovedNotice\(null\)/);
  });
});
