/**
 * Design42 — Studio Slice D remainder (hall doc §3.5 S0/S4,
 * deletions §3.7 items 1/6 partial):
 *  1. World picker: four distinct closed objects (arch+seal /
 *     ribbon / candles-on-tier / folio+rosette), never renamed
 *     cards; switching world keeps names/date/place/text/photo/
 *     programme — ritual, palette, typography only.
 *  2. Reply-as-guest test: sealed→open→reply through the SAME
 *     guest renderer, clearly labelled a test, records nothing,
 *     sends nothing. Edit preview still has no reply verb.
 *  3. WhatsApp share card: exactly the OG card guests see
 *     (sharePreview title/description + /og-seal.png), from the
 *     draft's real publish data; host sends manually, no fake
 *     send button, no automatic sending ever.
 *  4. Merge: ONE world picker serves welcome Q0 and the occasion
 *     step (two hand-rolled grids die); welcome no longer lands
 *     the host back on the names question it just asked.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  defaultStudioDraft,
  repickStudioOccasion,
  STUDIO_OCCASIONS,
} from "@/lib/shared/studio-draft";
import { worldObjectKind, sealInitials } from "@/components/studio/world-picker";
import { studioShareCard } from "@/components/studio/share-card";
import { guestTestReply, GUEST_TEST_IDLE } from "@/components/studio/guest-test";
import { formatEventDate, getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const client = read("src/components/studio/StudioClient.tsx");
const preview = read("src/components/studio/StudioPreview.tsx");

describe("1 · world picker: distinct objects, data survives the switch", () => {
  it("each launch occasion is its own closed object, not a renamed card", () => {
    const kinds = STUDIO_OCCASIONS.map((o) => worldObjectKind(o.id));
    expect(kinds).toEqual(["arch-seal", "ribbon", "candles", "folio"]);
    expect(new Set(kinds).size).toBe(4);
  });

  it("switching world keeps names, date, place, text, photo, programme", () => {
    const draft = {
      ...defaultStudioDraft("wedding", 1),
      name: "Ahmed & Mariam",
      date: "2027-06-18T19:00",
      place: "The Palm Court, Cairo",
      inviteText: "Come celebrate",
      coverPhoto: "data:image/jpeg;base64,x",
      program: [{ time: "19:00", label: "Arrival" }],
      linkMode: "private" as const,
      pickMode: "approval" as const,
    };
    for (const o of STUDIO_OCCASIONS) {
      const next = repickStudioOccasion(draft, o.id);
      expect(next.occasion).toBe(o.id);
      expect(next.name).toBe(draft.name);
      expect(next.date).toBe(draft.date);
      expect(next.place).toBe(draft.place);
      expect(next.inviteText).toBe(draft.inviteText);
      expect(next.coverPhoto).toBe(draft.coverPhoto);
      expect(next.program).toEqual(draft.program);
      expect(next.linkMode).toBe("private");
      expect(next.pickMode).toBe("approval");
    }
  });

  it("seal initials come from the host's own names, EN and AR", () => {
    expect(sealInitials("Ahmed & Mariam")).toBe("A·M");
    expect(sealInitials("أحمد ومريم")).toBe("أ·م");
    expect(sealInitials("Yasmin")).toBe("Y");
    expect(sealInitials("  ")).toBe("");
  });

  it("one picker component serves the occasion step; welcome deleted", () => {
    // Design43: StudioWelcome deleted whole — the occasion
    // step's picker IS the first question, nothing re-asks it.
    expect(client).toContain("StudioWorldPicker");
    expect(client).not.toContain("StudioWelcome");
    // The two hand-rolled occasion grids are gone.
    expect(client).not.toContain("data-studio-occasion={o.id}");
  });

  it("newcomer lands on step 1 (occasion), preset lands on names", () => {
    expect(client).toContain('initialOccasion ? "names" : "occasion"');
    expect(client).not.toMatch(/finishWelcome|welcomeOpen/);
  });
});

describe("2 · reply as a guest: same renderer, labelled test, records nothing", () => {
  it("reply state machine: idle → accepted/declined → reset, name kept", () => {
    const named = guestTestReply(GUEST_TEST_IDLE, { type: "name", name: "Sara" });
    expect(named).toEqual({ phase: "replying", name: "Sara" });
    expect(guestTestReply(named, { type: "accept" }).phase).toBe("accepted");
    expect(guestTestReply(named, { type: "decline" }).phase).toBe("declined");
    expect(guestTestReply(named, { type: "reset" })).toEqual(GUEST_TEST_IDLE);
    // A nameless accept still works — the test never blocks the host.
    expect(guestTestReply(GUEST_TEST_IDLE, { type: "accept" }).phase).toBe("accepted");
  });

  it("guest-test mode is the only preview path carrying a reply verb", () => {
    expect(preview).toContain("guestTest");
    // replyHref is passed only under the guestTest flag…
    expect(preview).toMatch(/guestTest \? "#studio-guest-test-reply" : undefined/);
    // …and part tap-to-edit is off while testing as a guest.
    expect(preview).toMatch(/onPreviewTap=\{guestTest \? undefined : onPreviewTap\}/);
  });

  it("the test surface fetches nothing and sends nothing", () => {
    const surface = read("src/components/studio/StudioGuestTest.tsx");
    expect(surface).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|wa\.me/);
    expect(surface).toContain("dict.studioGuestTestWhat");
    expect(read("src/components/studio/StudioPreviewColumn.tsx"))
      .toContain("StudioGuestTest");
    expect(client).toContain("StudioPreviewColumn");
  });
});

describe("3 · WhatsApp card = the real OG card, host sends manually", () => {
  const base = {
    name: "Ahmed & Mariam",
    sampleName: "Sample Names",
    date: "2027-06-18T19:00",
    lang: "en" as const,
    brand: "Seat Invitation",
  };

  it("title is the event name, image is the seal OG asset guests get", () => {
    const card = studioShareCard(base);
    expect(card.title).toBe("Ahmed & Mariam");
    expect(card.image).toBe("/og-seal.png");
  });

  it("description is the formatted date only — publish creates no venue, so no place is promised", () => {
    const card = studioShareCard(base);
    expect(card.description).toBe(
      formatEventDate(new Date("2027-06-18T19:00"), "en"),
    );
    expect(card.description).not.toContain("Palm");
  });

  it("sample name stands in until typed; no date yet = no invented description", () => {
    expect(studioShareCard({ ...base, name: "  " }).title).toBe("Sample Names");
    expect(studioShareCard({ ...base, date: "" }).description).toBeNull();
    expect(studioShareCard({ ...base, date: "not-a-date" }).description).toBeNull();
  });

  it("card preview carries no send button and no automatic sending", () => {
    const card = read("src/components/studio/StudioShareCard.tsx");
    expect(card).not.toMatch(/wa\.me|fetch\(|onClick/);
    expect(read("src/components/studio/share-card.ts")).toContain(
      'import { sharePreview } from "@/lib/shared/couple-hub"',
    );
    expect(client).toContain("StudioShareCard");
  });
});

describe("plain words, EN/AR parity and purity for the new keys", () => {
  const en = getDict("en");
  const ar = getDict("ar");
  const keys = [
    "studioWorldKeeps",
    "studioGuestTest",
    "studioGuestTestWhat",
    "studioGuestTestBack",
    "studioGuestTestName",
    "studioGuestTestAccept",
    "studioGuestTestDecline",
    "studioGuestTestAccepted",
    "studioGuestTestDeclined",
    "studioShareCardTitle",
    "studioShareCardWhat",
    "studioShareCardDateHint",
  ] as const;

  it("every key exists in both languages", () => {
    for (const k of keys) {
      expect(en[k], `en.${k}`).toBeTruthy();
      expect(ar[k], `ar.${k}`).toBeTruthy();
    }
  });

  it("EN carries no Arabic; AR is Arabic with no Latin words (WhatsApp brand aside)", () => {
    for (const k of keys) {
      expect(en[k]).not.toMatch(/[\u0600-\u06FF]/);
      expect(ar[k]).toMatch(/[\u0600-\u06FF]/);
      expect(ar[k].replace(/واتساب/g, "")).not.toMatch(/[A-Za-z]/);
    }
  });

  it("the test copy says plainly that nothing is saved or sent", () => {
    expect(en.studioGuestTestWhat).toMatch(/test/i);
    expect(en.studioGuestTestWhat).toMatch(/nothing is saved or sent/i);
    expect(en.studioShareCardWhat).toMatch(/send the link yourself/i);
  });
});
