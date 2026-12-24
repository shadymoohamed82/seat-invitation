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
 *  - wedding has no onPreviewTap prop in the ceremony yet
 *    (forbidden lane this slice), so its hint promises only
 *    opening — never part editing it cannot do;
 *  - the publish button says what it does in plain words.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { studioStepForPreviewPart } from "@/components/studio/preview-tap";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const preview = read("src/components/studio/StudioPreview.tsx");
const client = read("src/components/studio/StudioClient.tsx");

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
  it("non-wedding parts tap-to-edit via the existing ceremony prop", () => {
    expect(preview).toContain("onPreviewTap={guestTest ? undefined : onPreviewTap}");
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
  it("programme tap also opens its disclosure inside details", () => {
    expect(client).toContain("data-studio-programme-details");
    expect(client).toMatch(/programme[\s\S]{0,200}\.open = true/);
  });
});

describe("plain words, EN/AR parity and purity", () => {
  const en = getDict("en");
  const ar = getDict("ar");
  const keys = [
    "studioPreviewTapHint",
    "studioPreviewOpenHint",
    "studioPublish",
  ] as const;
  it("all three keys exist in both languages", () => {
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
  it("wedding hint promises opening only; others promise part editing", () => {
    // Design42: guest-test mode shows the test label instead;
    // edit mode keeps wedding=open-only, others=part-editing.
    expect(preview).toMatch(/guestTest\s*\? dict\.studioGuestTestWhat/);
    expect(preview).toMatch(
      /occasion === "wedding"\s*\? dict\.studioPreviewOpenHint\s*: dict\.studioPreviewTapHint/,
    );
  });
  it("publish button names the outcome, not the journey", () => {
    expect(client).toContain("dict.studioPublish");
    expect(en.studioPublish).toMatch(/publish/i);
    expect(en.studioPublish).toMatch(/link/i);
  });
});
