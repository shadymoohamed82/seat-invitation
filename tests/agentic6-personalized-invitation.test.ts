/**
 * Agentic6-B: the invitation is addressed to a named person.
 * Private link: wedding + occasion sealed covers and the company
 * masthead/film all read "For {name}" / "إلى {name}". General link:
 * anonymous sees no name; once they type theirs, the ceremony,
 * masthead and declined thanks address them (local state only,
 * never a URL). The name survives RSVP (ConfirmStep) → waiting /
 * declined → the QR entry card. Long/Arabic names wrap bidi-safely.
 * Privacy: the guest's name never enters OG/meta, and the invite
 * payload carries only this guest (seats carry no names).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf-8");
const FOR = 'dict.ceremonyForGuest.replace("{name}"';

describe("private link addressed in every shape", () => {
  it("wedding + occasion sealed covers and opened heroes name the guest", () => {
    for (const f of [
      "src/components/invite/WeddingCeremony.tsx",
      "src/components/invite/OccasionCeremony.tsx",
    ]) {
      // Wedding sealed cover extracted 2026-12-20; hero stays.
      const src = f.includes("Wedding")
        ? read(f) + read("src/components/invite/WeddingSealedEnvelope.tsx")
        : read(f);
      expect(src).toContain("data-sealed-addressee");
      expect(src).toContain(`${FOR}, guestName)`);
      expect(src).toContain("data-addressee"); // WorldClass39: opened hero addresses the guest, never a bare second hero
      // Samples pass no guestName: no fake name is ever invented.
      expect(src).toContain("guestName && (");
    }
    for (const f of [
      "src/components/invite/WeddingSampleCeremony.tsx",
      "src/components/invite/OccasionSampleCeremony.tsx",
    ]) {
      expect(read(f)).not.toContain("guestName");
    }
  });

  it("company masthead and the film cover address the guest too", () => {
    const screen = read("src/components/invite/InviteScreen.tsx");
    // Company/conference shape (no sealed cover) + film sealed/open.
    expect(screen.match(new RegExp(FOR.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))?.length).toBe(1); // Coherence36: one masthead addresses company guests
    expect(read("src/components/invite/InvitationMasthead.tsx")).toContain(`${FOR}, guestName)`);
    expect(read("src/components/invite/InvitationMasthead.tsx")).toContain("data-addressee"); // one masthead
    expect(screen).toContain("data-sealed-addressee");
    expect(en.ceremonyForGuest).toBe("For {name}");
    expect(ar.ceremonyForGuest).toBe("إلى {name}");
  });
});

describe("general link: anonymous clean, typed name addressed", () => {
  it("typed name flows to ceremony, masthead and declined thanks only", () => {
    const form = read("src/components/GeneralLinkForm.tsx");
    expect(form.match(/guestName=\{name\.trim\(\) \|\| undefined\}/g)?.length).toBe(3);
    expect(form).toContain("<GeneralDeclinedScreen guestName={name.trim()} />"); // Coherence36 unified states
    expect(read("src/components/invite/InviteFlowStates.tsx")).toContain(`${FOR}, guestName)`);
    // The name is never put in a URL (analytics/history leak).
    expect(form).not.toMatch(/[?&]name=/);
    expect(form).not.toContain("encodeURIComponent(name");
    const masthead = read("src/components/invite/InvitationMasthead.tsx");
    expect(masthead).toContain("guestName && (");
    expect(masthead).toContain(`${FOR}, guestName)`);
  });
});

describe("name survives RSVP to the entry card", () => {
  it("confirm, waiting, declined and ticket all carry the name", () => {
    expect(read("src/components/invite/ConfirmStep.tsx")).toContain(`${FOR}, guest.name)`);
    const status = read("src/components/invite/StatusScreens.tsx");
    expect(status).toContain(`${FOR}, guestName)`);
    // Design44: waiting carries the name on the EntryCard ticket
    // itself (awaitingApproval), fed the real guest — stronger
    // than the old greeting line it replaced.
    expect(status).toContain("<EntryCard");
    expect(status).toContain("guest={guest}");
    expect(status).toContain("awaitingApproval");
    expect(read("src/components/InviteFlow.tsx")).toContain("guestName={guest.name}");
    const card = read("src/components/invite/EntryCard.tsx");
    expect(card).toContain("<SansDigits text={guest.name} />");
    // The card never shows another guest: no list of names on it.
    expect(card).not.toContain("guests.map");
  });
});

describe("long and Arabic names cannot break layout", () => {
  it("every guest-name render is bidi-auto and cannot break layout", () => {
    for (const f of [
      "src/components/invite/InviteScreen.tsx",
      "src/components/invite/EntryCard.tsx",
      "src/components/invite/StatusScreens.tsx",
      "src/components/invite/ConfirmStep.tsx",
      "src/components/invite/InvitationMasthead.tsx",
    ]) {
      const src = read(f);
      expect(src, f).toContain('dir="auto"');
      expect(src, f).toContain("[overflow-wrap:anywhere]");
    }
    // Ceremony names (design lane C, plan §3.8): Arabic names
    // never break mid-word — they scale (clamp) and balance, with
    // break-words as the overflow guard instead of anywhere.
    for (const f of [
      "src/components/invite/WeddingCeremony.tsx",
      "src/components/invite/OccasionCeremony.tsx",
    ]) {
      const src = read(f);
      expect(src, f).toContain('dir="auto"');
      expect(src, f).toContain("break-words");
      expect(src, f).not.toContain("[overflow-wrap:anywhere]");
    }
  });
});

describe("privacy: no name in meta, no other guest in payload", () => {
  it("private invite metadata carries event only, never the guest", () => {
    const page = read("src/app/invite/[token]/page.tsx");
    const meta = page.slice(page.indexOf("generateMetadata"), page.indexOf("export default"));
    expect(meta).not.toContain("guest.name");
    expect(meta).not.toContain("firstName");
    // Design43: title/description come from the one sharePreview
    // builder fed the event name only — still never the guest.
    expect(meta).toContain("sharePreview({");
    expect(meta).toContain("eventName: event.name");
    const general = read("src/app/invite/general/[eventId]/page.tsx");
    expect(general).not.toContain("guest.name");
  });

  it("invite payload is this guest only; seats carry no names", () => {
    const payload = read("src/features/guests/invite-payload.ts");
    expect(payload).toContain("guest: Guest;");
    expect(payload).not.toContain("listGuests");
    const types = read("src/lib/types.ts");
    const seatView = types.slice(types.indexOf("interface SeatView"), types.indexOf("GuestView"));
    expect(seatView).not.toContain("name");
  });
});
