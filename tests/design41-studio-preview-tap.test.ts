/**
 * Design41 — Studio Slice D, first clean increment: the preview
 * is the guest page you can touch (hall doc §3.5 S1, deletions
 * §3.7 item 5). Characterisation pinned before code:
 *  - preview renders the REAL guest renderer, sealed-first,
 *    nothing remembered (alwaysSealed), no reply verb in edit
 *    mode (Design42: guest-test mode only), no mascot, no auto-send;
 *  - what changes: the inert/aria-hidden wrapper dies, so the
 *    host taps the seal/object open exactly as a guest, and on
 *    the non-wedding worlds tapping a part (existing
 *    onPreviewTap) opens the Studio step that edits that part;
 *  - Design43 completed wedding parity: sealed opens as
 *    guests do, opened parts tap-to-edit in every world, and
 *    the one hint promises exactly that;
 *  - the publish button says what it does in plain words.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { studioStepForPreviewPart } from "@/components/studio/preview-tap";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const preview = read("src/components/studio/StudioPreview.tsx");
const client = read("src/components/studio/StudioClient.tsx")
  + read("src/components/studio/StudioConfirm.tsx")
  + read("src/components/studio/StudioDetails.tsx");

describe("tap a part → the step that edits it", () => {
  it("names land on the names step", () => {
    expect(studioStepForPreviewPart("names")).toBe("names");
  });
  it("photo, date/countdown, programme and place land on details", () => {
    // Cover photo, date, programme rows and place all live in
    // the details step — every reachable part lands somewhere
    // real, never a ghost editor.
    for (const part of ["photo", "countdown", "programme", "location"] as const) {
      expect(studioStepForPreviewPart(part)).toBe("details");
    }
  });
  it("story/music (unreachable in Studio: no such content) still map totally", () => {
    expect(studioStepForPreviewPart("story")).toBe("details");
    expect(studioStepForPreviewPart("music")).toBe("details");
  });
});

describe("preview = published, now touchable", () => {
  it("real guest renderer, sealed-first, nothing remembered", () => {
    expect(preview).toContain("<WeddingCeremony");
    expect(preview).toContain("<OccasionCeremony");
    expect(preview.match(/alwaysSealed/g)).toHaveLength(2);
  });
  it("the inert wrapper is gone — the seal tap works as guests do it", () => {
    expect(preview).not.toMatch(/\binert\b/);
    expect(preview).not.toContain('aria-hidden="true"');
  });
  it("all worlds' parts tap-to-edit via the ceremony prop", () => {
    // Design43: wedding ceremony included — both renderers.
    expect(preview.match(/onPreviewTap=\{guestTest \? undefined : onPreviewTap\}/g))
      .toHaveLength(2);
    expect(client).toContain("onPreviewTap={handlePreviewTap}");
    expect(client).toContain("studioStepForPreviewPart");
  });
  it("no fake reply and no auto-send inside the preview", () => {
    // Design42: the reply verb exists ONLY in the labelled
    // reply-as-guest test mode, landing on the test reply that
    // records nothing; edit mode still passes no reply at all.
    const replyHrefs = preview.match(/replyHref=\{[^}]+\}/g) ?? [];
    expect(replyHrefs).toHaveLength(2);
    for (const href of replyHrefs) {
      expect(href).toBe(
        'replyHref={guestTest ? "#studio-guest-test-reply" : undefined}',
      );
    }
    expect(preview + client).not.toMatch(/sendMessage|autoSend/);
  });
  it("programme is a visible labelled section, never a closed disclosure (Product41)", () => {
    expect(client).not.toContain("data-studio-programme-details");
    expect(client).toContain("studio-field-programme");
  });
});

describe("plain words, EN/AR parity and purity", () => {
  const en = getDict("en");
  const ar = getDict("ar");
  const keys = [
    "studioPreviewTapHint",
    "studioPublish",
  ] as const;
  it("both keys exist in both languages; open-only hint deleted", () => {
    // Design43: wedding taps parts too, so the open-only hint
    // and its key are gone in both languages.
    expect((en as unknown as Record<string, unknown>).studioPreviewOpenHint)
      .toBeUndefined();
    expect((ar as unknown as Record<string, unknown>).studioPreviewOpenHint)
      .toBeUndefined();
    for (const k of keys) {
      expect(en[k], `en.${k}`).toBeTruthy();
      expect(ar[k], `ar.${k}`).toBeTruthy();
    }
  });
  it("EN carries no Arabic, AR is Arabic", () => {
    for (const k of keys) {
      expect(en[k]).not.toMatch(/[\u0600-\u06FF]/);
      expect(ar[k]).toMatch(/[\u0600-\u06FF]/);
    }
  });
  it("one hint promises opening + part editing for every world", () => {
    // Design42: guest-test mode shows the test label instead.
    // Design43: edit mode is one honest hint, wedding included.
    expect(preview).toMatch(
      /guestTest\s*\? dict\.studioGuestTestWhat\s*: dict\.studioPreviewTapHint/,
    );
    expect(en.studioPreviewTapHint).toMatch(/open/i);
    expect(en.studioPreviewTapHint).toMatch(/edit/i);
  });
  it("publish button names the outcome, not the journey", () => {
    // Design43: label follows the link dial — general promises
    // the link, private never promises one link that won't exist.
    expect(client).toContain("dict[frame.publishKey]");
    expect(en.studioPublish).toMatch(/publish/i);
    expect(en.studioPublish).toMatch(/link/i);
    expect(en.studioPublishPrivate).toMatch(/publish/i);
    expect(en.studioPublishPrivate).not.toMatch(/link/i);
  });
});
