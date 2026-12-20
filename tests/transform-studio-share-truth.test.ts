/**
 * Transform P1b — Studio ghost-copy removal + Share data-true.
 * Checks first: the share handover must match the link dial the
 * host actually chose (private = no general link handed out),
 * copy must not promise approval the reply dial did not choose,
 * and Studio must not offer section toggles for content it
 * cannot add (gallery/music live in the Settings editor).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sharePlan } from "@/lib/shared/studio-draft";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("share handover matches the chosen link dial", () => {
  it("general: one real guest link + manual WhatsApp", () => {
    const plan = sharePlan("general", "evt-1", "https://example.test", "Hi {link}");
    expect(plan?.guestLink).toBe("https://example.test/invite/general/evt-1");
    expect(plan?.whatsappHref).toContain("wa.me");
  });

  it("private: no general link exists to hand out", () => {
    expect(
      sharePlan("private", "evt-1", "https://example.test", "Hi {link}"),
    ).toBeNull();
  });

  it("StudioShare branches on linkMode; private goes to guests", () => {
    const share = read("src/components/studio/StudioShare.tsx");
    expect(share).toContain("linkMode");
    expect(share).toContain("/guests");
    const client = read("src/components/studio/StudioClient.tsx");
    expect(client).toContain("linkMode={draft.linkMode}");
  });
});

describe("no ghost copy in Studio", () => {
  it("general-link guide does not promise approval by itself", () => {
    expect(getDict("en").linkGeneralGuide.toLowerCase()).not.toContain("approve");
    expect(getDict("ar").linkGeneralGuide).not.toContain("توافق");
    expect(getDict("ar").linkGeneralGuide).not.toContain("تأكد كل");
  });

  it("Studio offers no gallery/music toggle it cannot fill", () => {
    const client = read("src/components/studio/StudioClient.tsx");
    expect(client).not.toContain("editorSectionGallery");
    expect(client).not.toContain("editorSectionMusic");
    // The Settings editor keeps them — content is added there.
    const editor = read("src/components/settings/InvitationEditor.tsx");
    expect(editor).toContain("editorSectionGallery");
    expect(editor).toContain("editorSectionMusic");
  });

  it("private handover copy exists in both languages, pure", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    expect(en.sharePrivateHandoverTitle.length).toBeGreaterThan(0);
    expect(ar.sharePrivateHandoverTitle.length).toBeGreaterThan(0);
    expect(/[؀-ۿ]/.test(en.sharePrivateHandoverTitle)).toBe(false);
    expect(/[A-Za-z]{3,}/.test(ar.sharePrivateHandoverTitle)).toBe(false);
  });
});
