/**
 * Design43 lane B — private-link share card + studio confirm framing.
 * 1. Private handover shows the SAME card each guest's own link
 *    carries (sharePreview via studioShareCard, /og-seal.png);
 *    guest name never on the card; organizer sends each link
 *    themselves; no send button / auto-send in the card.
 * 2. Private-link OG metadata uses the one sharePreview builder
 *    (no duplicated title/description logic to drift).
 * 3. Studio confirm (share step + publish action): in-world
 *    framing per occasion, ONE world-colour action (gold is the
 *    wedding world's accent only), honest what-happens-next per
 *    link/reply dial, account asked only at save/publish.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { studioConfirmFrame } from "@/components/studio/confirm-frame";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const client = read("src/components/studio/StudioClient.tsx")
  + read("src/components/studio/StudioConfirm.tsx");
const share = read("src/components/studio/StudioShare.tsx");
const card = read("src/components/studio/StudioShareCard.tsx");
const tokenPage = read("src/app/invite/[token]/page.tsx");

describe("1 · private-link share card, honest", () => {
  it("private handover renders the share card; card copy is link-mode aware", () => {
    const privateBranch = share.slice(share.indexOf("if (!share)"));
    expect(privateBranch).toContain("<StudioShareCard");
    expect(privateBranch).toContain('linkMode="private"');
    expect(card).toContain("studioShareCardPrivateWhat");
    expect(card).not.toMatch(/wa\.me|fetch\(|onClick/);
    // Studio preview is private-aware before publish too.
    expect(client).toContain("linkMode={draft.linkMode}");
  });

  it("private copy: same card per own link, name inside not on card, sends themselves", () => {
    const en = getDict("en");
    expect(en.studioShareCardPrivateWhat).toMatch(/each guest's own link/i);
    expect(en.studioShareCardPrivateWhat).toMatch(/name is not on the card/i);
    expect(en.studioShareCardPrivateWhat).toMatch(/send it yourself/i);
    expect(en.studioShareCardPrivateWhat).toMatch(/nothing is ever sent for you/i);
  });

  it("private OG metadata reuses sharePreview, guest name never in meta", () => {
    expect(tokenPage).toContain(
      'import { sharePreview } from "@/lib/shared/couple-hub"',
    );
    const meta = tokenPage.slice(
      tokenPage.indexOf("generateMetadata"),
      tokenPage.indexOf("export default"),
    );
    expect(meta).toContain("sharePreview({");
    expect(meta).not.toContain("guest.name");
  });
});

describe("2 · confirm framing: world colour, honest next, account last", () => {
  const base = { linkMode: "general", pickMode: "instant", signedIn: true } as const;

  it("accent is the occasion world's own; gold belongs to wedding only", () => {
    for (const occasion of ["wedding", "engagement", "birthday", "graduation"] as const) {
      const frame = studioConfirmFrame({ ...base, occasion });
      expect(frame.accent).toBe(OCCASION_WORLDS[occasion].palette.accent);
      expect(frame.onAccent).toBe(OCCASION_WORLDS[occasion].palette.ground);
    }
    expect(studioConfirmFrame({ ...base, occasion: "birthday" }).accent)
      .not.toBe(OCCASION_WORLDS.wedding.palette.accent);
  });

  it("what-happens-next follows the dials actually chosen", () => {
    expect(studioConfirmFrame({ ...base, occasion: "wedding" }).nextKey)
      .toBe("studioNextGeneral");
    expect(studioConfirmFrame({ ...base, occasion: "wedding", linkMode: "private" }).nextKey)
      .toBe("studioNextPrivate");
    expect(studioConfirmFrame({ ...base, occasion: "wedding" }).secondKey)
      .toBe("studioNextReplyInstant");
    expect(studioConfirmFrame({ ...base, occasion: "wedding", pickMode: "approval" }).secondKey)
      .toBe("studioNextReplyApproval");
    // Signed out: second line is the account truth, not a reply promise.
    expect(studioConfirmFrame({ ...base, occasion: "wedding", signedIn: false }).secondKey)
      .toBe("studioNextAccount");
  });

  it("publish label never promises one link in private mode", () => {
    expect(studioConfirmFrame({ ...base, occasion: "wedding" }).publishKey)
      .toBe("studioPublish");
    expect(studioConfirmFrame({ ...base, occasion: "wedding", linkMode: "private" }).publishKey)
      .toBe("studioPublishPrivate");
    expect(getDict("en").studioPublishPrivate).not.toMatch(/link/i);
  });

  it("studio renders the frame with exactly one primary per state", () => {
    expect(client).toContain("studioConfirmFrame");
    expect(client).not.toContain("data-studio-confirm"); // Product41: confirm block deleted, publish bar is the one surface
    // Two source primaries, mutually exclusive branches:
    // sign-in-to-save XOR publish. Share's primary is WhatsApp.
    expect(client.match(/btn-primary/g)).toHaveLength(2);
    expect(client).toContain("signInHref ? (");
    expect(share).toContain("share.whatsappHref");
  });

  it("next/account copy is honest: organizer sends, nothing automatic, account at save", () => {
    const en = getDict("en");
    expect(en.studioNextGeneral).toMatch(/you send that link yourself/i);
    expect(en.studioNextGeneral).toMatch(/nothing is sent automatically/i);
    expect(en.studioNextPrivate).toMatch(/each person gets their own link/i);
    expect(en.studioNextPrivate).toMatch(/send yourself/i);
    expect(en.studioNextAccount).toMatch(/needed no account/i);
    expect(en.studioNextAccount).toMatch(/save and publish/i);
    expect(en.studioNextReplyApproval).toMatch(/waits for your word/i);
  });
});

describe("3 · EN/AR parity and purity for the new keys", () => {
  const keys = [
    "studioShareCardPrivateWhat", "studioConfirmTitle", "studioNextGeneral",
    "studioNextPrivate", "studioNextReplyInstant", "studioNextReplyApproval",
    "studioNextAccount", "studioPublishPrivate",
  ] as const;
  it("every key exists in both, EN no Arabic, AR Arabic no Latin", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    for (const k of keys) {
      expect(en[k], `en.${k}`).toBeTruthy();
      expect(ar[k], `ar.${k}`).toBeTruthy();
      expect(en[k]).not.toMatch(/[؀-ۿ]/);
      expect(ar[k]).toMatch(/[؀-ۿ]/);
      expect(ar[k]).not.toMatch(/[A-Za-z]/);
    }
  });
});
