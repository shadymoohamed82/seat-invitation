/**
 * Design42 — Invitation Slice C: scroll chapters + reply in-world,
 * plus the two cleanups (TemplatesSection deletion, dead hall dict).
 *
 * Before: occasion chapters were bare generic mt-12 sections under
 * four distinct closed objects; the reply verb was an outline pill;
 * the general-link reply card was one gold-bordered generic card for
 * every world (gold leaking into rose/teal/navy), attending buttons
 * under 44px, declined success plain text. TemplatesSection had zero
 * production importers since Design40 unmounted it; hallMomentStepInside
 * / hallMomentFromSeatSub had zero consumers outside their pin test.
 *
 * Pins: chapter frame/marker/photo-shape as composition DATA (never
 * four forked components), per-world reply verbs EN/AR script-pure,
 * one filled accent action per invitation (AA per world), no
 * preselected answer, error named in place, party count with its
 * unit echo, success check-draw (no confetti), dead surface gone.
 * RSVP logic untouched — presentation only.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { dicts } from "@/lib/i18n";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import {
  LAUNCH_WORLD_KEYS,
  WORLD_COMPOSITIONS,
} from "@/lib/shared/world-composition";
import { occasionCeremonyConfig } from "@/components/invite/occasion-ceremony-logic";

const read = (p: string) => readFileSync(p, "utf8");
const sections = read("src/components/invite/OccasionCeremonySections.tsx");
const occasion = read("src/components/invite/OccasionCeremony.tsx");
const occasionCss = read("src/components/invite/occasion-ceremony.module.css");
const wedding = read("src/components/invite/WeddingCeremony.tsx");
const general = read("src/components/GeneralLinkForm.tsx");
const confirm = read("src/components/invite/ConfirmStep.tsx");

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("Slice C — chapters are composition data, distinct per world", () => {
  it("chapter frame, marker and photo shape never repeat across the four worlds", () => {
    const all = LAUNCH_WORLD_KEYS.map((k) => WORLD_COMPOSITIONS[k]);
    for (const pick of [
      (c: (typeof all)[number]) => c.chapterFrame,
      (c: (typeof all)[number]) => c.chapterMarker,
      (c: (typeof all)[number]) => c.photoShape,
    ]) {
      expect(new Set(all.map(pick)).size).toBe(4);
    }
    expect(WORLD_COMPOSITIONS.wedding.chapterFrame).toBe("arch-paper");
    expect(WORLD_COMPOSITIONS.engagement.chapterFrame).toBe("ribbon-thread");
    expect(WORLD_COMPOSITIONS.birthday.chapterFrame).toBe("poster-tier");
    expect(WORLD_COMPOSITIONS.graduation.chapterFrame).toBe("folio-section");
  });

  it("sections render the frame from data — one component, data-chapter named", () => {
    expect(sections).toContain("worldComposition");
    expect(sections).toContain("data-chapter=");
    expect(sections).toContain("data-chapter-frame=");
    for (const cls of ["chapterRibbon", "chapterTier", "chapterFolio"]) {
      expect(sections).toContain(cls);
      expect(occasionCss).toContain(`.${cls}`);
    }
    // Graduation programme is a numbered order, not diamond bullets.
    expect(sections).toContain("progNumeral");
    // Photo shape follows the world (tilted print / framed / arch).
    for (const cls of ["photoTilt", "photoFramed", "photoArch"]) {
      expect(sections).toContain(cls);
      expect(occasionCss).toContain(`.${cls}`);
    }
    // Chapters never wait on animation: no opacity-0 gating here.
    expect(sections).not.toContain("opacity-0");
  });

  it("wedding chapters name themselves; reply is the one filled lime action", () => {
    for (const id of ["programme", "location", "gallery"]) {
      expect(wedding).toContain(`data-chapter="${id}"`);
    }
    // Identity34: the one filled action is the lime replyVerb
    // pill on every occasion; gold is the wedding seal only.
    expect(wedding).toMatch(/styles\.replyVerb[\s\S]{0,220}\{dict\.invitationReplyVerb\}/);
  });

  it("occasion reply verb is filled world accent, 44px; accent pairs stay AA for ritual text", () => {
    expect(occasion).toContain("data-reply-verb");
    expect(occasion).toContain("background: config.accentText");
    expect(occasion).toContain("min-h-11");
    for (const key of ["engagement", "birthday", "graduation"] as const) {
      const cfg = occasionCeremonyConfig(key);
      // The exact pair that renders: onAccentText on accentText.
      // Invite35 Violet Academic is dark ink on lavender, never
      // white-on-lavender; rose/poster keep white on deep accent.
      expect(contrast(cfg.onAccentText, cfg.accentText), key)
        .toBeGreaterThanOrEqual(4.5);
      expect(cfg.onAccentText, key).toBe(
        key === "graduation" ? "#1D1445" : "#FFFFFF",
      );
      // Accent text itself is AA on the world ground.
      expect(
        contrast(cfg.accentText, OCCASION_WORLDS[key].palette.ground),
        key,
      ).toBeGreaterThanOrEqual(4.5);
    }
    // Henna's light gold accent takes dark ink, never white.
    const henna = occasionCeremonyConfig("henna");
    expect(contrast(henna.onAccentText, henna.accentText)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("Slice C — reply in-world (presentation only, logic untouched)", () => {
  it("per-world reply verbs exist EN+AR, script-pure; wedding speaks formally", () => {
    for (const key of LAUNCH_WORLD_KEYS) {
      const { acceptKey, declineKey } = WORLD_COMPOSITIONS[key].reply;
      for (const k of [acceptKey, declineKey]) {
        expect(dicts.en[k], `en.${k}`).toBeTruthy();
        expect(dicts.ar[k], `ar.${k}`).toBeTruthy();
        expect(dicts.en[k]).not.toMatch(/[؀-ۿ]/);
        expect(dicts.ar[k]).not.toMatch(/[A-Za-z]/);
      }
    }
    expect(WORLD_COMPOSITIONS.wedding.reply.acceptKey).not.toBe(
      WORLD_COMPOSITIONS.birthday.reply.acceptKey,
    );
    // Invite35 copy voice: plain human words, exact in both
    // languages — the wedding accepts as a couple, warmly.
    expect(dicts.en[WORLD_COMPOSITIONS.wedding.reply.acceptKey])
      .toBe("We are coming");
    expect(dicts.ar[WORLD_COMPOSITIONS.wedding.reply.acceptKey])
      .toBe("جايين نفرح معاكم");
  });

  it("general-link reply card wears the world: frame data, accent, verbs, 44px", () => {
    expect(general).toContain('data-chapter="reply"');
    expect(general).toContain("worldComposition");
    expect(general).toContain("acceptKey");
    expect(general).toContain("declineKey");
    // Invite35 union: the reply form is chrome grammar — vivid
    // primary, selected choice ink+vivid tint, never btn-primary;
    // the chapter marker/accent stays the world's own.
    expect(general).toContain("replyAccent");
    expect(general).toMatch(/min-h-11[^"]*"[^>]*onClick=\{\(\) => setAttending\(true\)\}|onClick=\{\(\) => setAttending\(true\)\}[^>]*min-h-11/);
  });

  it("characterisation: no preselected answer, error in place, count with unit", () => {
    expect(general).toContain("useState<boolean | null>(null)");
    const rsvp = general.slice(general.indexOf('id="rsvp"'));
    expect(rsvp.indexOf("<ErrorNotice")).toBeGreaterThan(-1);
    expect(rsvp.indexOf("<ErrorNotice")).toBeLessThan(rsvp.indexOf("void register()"));
    expect(general).toContain("formatPartyEcho(partySize, lang)");
    expect(general).toContain("dict.chooseReplyFirst");
  });

  it("success is a drawn check in the world accent — no confetti anywhere", () => {
    expect(general).toContain("GeneralDeclinedScreen");
    const states = read("src/components/invite/InviteFlowStates.tsx");
    expect(states).toContain("data-reply-success");
    expect(states).toContain("checkDraw");
    expect(general.toLowerCase()).not.toContain("confetti");
    expect(occasionCss).toContain(".checkDraw");
    expect(occasionCss).toMatch(/prefers-reduced-motion[\s\S]*checkDraw/);
  });

  it("characterisation: ConfirmStep meal gate + named reason stay", () => {
    expect(confirm).toContain("dict.pickMealFirst");
    expect(confirm).toContain("disabled={busy || (hasMeals && !meal)}");
    expect(confirm).toContain('data-chapter="reply"');
  });

  it("accent stays ~10%: filled accent is the reply action only in sections", () => {
    expect(sections).not.toContain("background: accentText");
    // Invite35 Rose Garden accent, exact.
    expect(OCCASION_WORLDS.engagement.palette.accent).toBe("#9C1C4E");
  });
});

describe("Cleanups — dead surface and dead dict keys are gone", () => {
  it("TemplatesSection file deleted, zero production importers in src", () => {
    expect(existsSync("src/components/dashboard/TemplatesSection.tsx")).toBe(false);
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const p = join(dir, name);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
    const importers = walk("src").filter(
      (p) => /\.(ts|tsx)$/.test(p) && /from\s+["'][^"']*TemplatesSection["']/.test(read(p)),
    );
    expect(importers).toEqual([]);
  });

  it("dead hall keys deleted in EN+AR parity; live hall keys remain", () => {
    for (const k of ["hallMomentStepInside", "hallMomentFromSeatSub"]) {
      expect(dicts.en).not.toHaveProperty(k);
      expect(dicts.ar).not.toHaveProperty(k);
    }
    for (const k of ["hallMomentEyebrow", "hallMomentFromSeat", "hallArrivalStepInside"]) {
      expect(dicts.en[k as keyof typeof dicts.en]).toBeTruthy();
      expect(dicts.ar[k as keyof typeof dicts.ar]).toBeTruthy();
    }
  });
});
