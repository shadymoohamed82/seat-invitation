/**
 * Slice C — AI strip in editor + settings. Entries follow the
 * server verdict (deputy/anon nothing, demo writing-only), drafts
 * land in their fields only on the host's approve tap, programme
 * suggestions become rows without erasing the other language, and
 * no placeholder/phone/code ever reaches an editor field.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  aiEditorEntries,
  cleanEditorDraft,
  parseProgrammeSuggestion,
} from "@/lib/shared/ai-editor";
import { aiPanelChipKeys } from "@/lib/shared/ai-journey";
import { classifyWritingRequest } from "@/lib/ai-classify";
import {
  dispatchAiPanelApprove,
  registerAiPanelApproveHandler,
} from "@/lib/ai-panel-bridge";
import { buildWritePrompt, validateDraft } from "@/features/ai";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const ALL = { writing: true, query: true, create: true, producer: true };
const read = (p: string) => readFileSync(p, "utf8");

describe("slice C editor/settings entries", () => {
  it("editor: invitation + story + programme + ask; occasion drops story; settings swaps in thank-you", () => {
    expect(aiEditorEntries({ variant: "editor", visible: true, capabilities: ALL }))
      .toEqual(["invitation", "story", "programme", "ask"]);
    expect(aiEditorEntries({ variant: "occasion", visible: true, capabilities: ALL }))
      .toEqual(["invitation", "programme", "ask"]);
    expect(aiEditorEntries({ variant: "settings", visible: true, capabilities: ALL }))
      .toEqual(["invitation", "thank-you", "ask"]);
  });
  it("demo writing-only (no ask); deputy/anon/no-writing renders nothing", () => {
    expect(aiEditorEntries({
      variant: "editor", visible: true, isDemo: true, capabilities: ALL,
    })).toEqual(["invitation", "story", "programme"]);
    expect(aiEditorEntries({ variant: "editor", visible: false, capabilities: ALL })).toEqual([]);
    expect(aiEditorEntries({ variant: "settings", visible: true, capabilities: undefined })).toEqual([]);
    expect(aiEditorEntries({
      variant: "editor", visible: true,
      capabilities: { ...ALL, writing: false },
    })).toEqual([]);
    expect(aiEditorEntries({
      variant: "editor", visible: true,
      capabilities: { ...ALL, query: false },
    })).toEqual(["invitation", "story", "programme"]);
  });
  it("settings panel chips name story + programme (demo: writing chips only)", () => {
    // S4 intentional change: with the design capability the teddy
    // design chip leads and thank-you leaves the chip row (still
    // askable, still in the editor strip) — five-chip choice diet.
    expect(aiPanelChipKeys({
      pageKind: "settings", capabilities: { ...ALL, design: true },
    })).toEqual([
      "aiPanelChipDesignLook",
      "aiPanelChipSettingsInvitation",
      "aiPanelChipEditorStory",
      "aiPanelChipEditorProgramme",
      "aiJourneyQueryChip",
    ]);
    expect(aiPanelChipKeys({ pageKind: "settings", capabilities: ALL })).toEqual([
      "aiPanelChipSettingsInvitation",
      "aiPanelChipEditorStory",
      "aiPanelChipEditorProgramme",
      "aiJourneyQueryChip",
    ]);
    const demo = aiPanelChipKeys({
      pageKind: "settings", isDemo: true,
      capabilities: { writing: true, query: false, create: false, producer: false },
    });
    expect(demo).not.toContain("aiJourneyQueryChip");
    expect(demo).toContain("aiPanelChipEditorStory");
  });
});

describe("slice C classification + prompt + validator", () => {
  it("chips classify to story/programme in both languages; free text too", () => {
    for (const [chip, lang, kind] of [
      [en.aiPanelChipEditorStory, "en", "story"],
      [en.aiPanelChipEditorProgrammeImprove, "en", "programme"],
      [ar.aiPanelChipEditorStoryRewrite, "ar", "story"],
      [ar.aiPanelChipEditorProgramme, "ar", "programme"],
    ] as const) {
      const out = classifyWritingRequest(chip, lang, "settings");
      expect(out.writing && out.kind).toBe(kind);
    }
    const free = classifyWritingRequest("write our story for the invitation", "en", "settings");
    expect(free.writing && free.kind).toBe("story");
    const prog = classifyWritingRequest("اقترح برنامج لليلة", "ar", "settings");
    expect(prog.writing && prog.kind).toBe("programme");
  });
  it("story/programme prompts carry names+event only — no placeholder, no guest data", () => {
    const facts = {
      eventName: "Layla & Omar", dateText: "Tuesday, June 1, 2027",
      timeText: "7:00 PM", venueName: null, venueCity: null,
      mealOptions: [], inviteText: null, organizerName: null,
      extraLine: null,
    };
    for (const kind of ["story", "programme"] as const) {
      const prompt = buildWritePrompt(kind, "warm", "en", facts);
      expect(prompt).toContain("Layla & Omar");
      expect(prompt).not.toContain("[Guest Name]");
      expect(prompt).not.toMatch(/\+?\d[\d\s-]{7,}\d/);
    }
    expect(buildWritePrompt("programme", "warm", "en", facts)).toContain("HH:MM");
    expect(buildWritePrompt("story", "warm", "en", facts)).toContain("invent no biography");
  });
  it("validator strips the placeholder from story/programme, keeps it on invitation", () => {
    const facts = { eventName: "Layla & Omar" };
    expect(validateDraft("[Guest Name] — Two hearts, one night.", "story", "en", facts).text)
      .toBe("Two hearts, one night.");
    expect(validateDraft("19:00 — Doors open\n20:00 — Dinner", "programme", "en", facts).text)
      .toContain("19:00");
    expect(validateDraft("Join us.", "invitation", "en", facts).text)
      .toContain("[Guest Name]");
  });
});

describe("slice C landing rules", () => {
  it("programme draft becomes rows; other language kept; cap + refusal", () => {
    const existing = [
      { time: "18:00", labelEn: "Old", labelAr: "الاستقبال" },
      { time: "19:00", labelEn: "Old two", labelAr: "العشاء" },
    ];
    expect(parseProgrammeSuggestion("19:00 — Doors open\n20:30 — Dinner", "en", existing))
      .toEqual([
        { time: "19:00", labelEn: "Doors open", labelAr: "الاستقبال" },
        { time: "20:30", labelEn: "Dinner", labelAr: "العشاء" },
      ]);
    const arRows = parseProgrammeSuggestion("١٩:٠٠ — الاستقبال", "ar", existing);
    expect(arRows?.[0]).toEqual({ time: "19:00", labelEn: "Old", labelAr: "الاستقبال" });
    const many = Array.from({ length: 9 }, (_, i) => `1${i}:00 — Moment ${i}`).join("\n");
    expect(parseProgrammeSuggestion(many, "en", [])).toHaveLength(6);
    expect(parseProgrammeSuggestion("  \n ", "en", existing)).toBeNull();
  });
  it("cleanEditorDraft removes either placeholder", () => {
    expect(cleanEditorDraft("[اسم الضيف] — قصتنا تبدأ هنا")).toBe("قصتنا تبدأ هنا");
  });
  it("bridge dispatch is innermost-first: editor claims thank-you over settings fallback", () => {
    const seen: string[] = [];
    const offOuter = registerAiPanelApproveHandler((kind) => {
      seen.push(`outer:${kind}`);
      return kind === "thank-you";
    });
    const offInner = registerAiPanelApproveHandler((kind) => {
      seen.push(`inner:${kind}`);
      return kind === "thank-you" || kind === "story";
    });
    try {
      expect(dispatchAiPanelApprove("thank-you", "thanks")).toBe(true);
      expect(seen).toEqual(["inner:thank-you"]);
      expect(dispatchAiPanelApprove("story", "once")).toBe(true);
    } finally {
      offOuter();
      offInner();
    }
  });
});

describe("slice C surfaces + copy", () => {
  it("strip mounted in editor, occasion ceremony and hidden-settings; landing in both shells", () => {
    const editor = read("src/components/settings/InvitationEditor.tsx");
    // Merge: one editor, strip context follows the variant —
    // occasion promises no story field.
    expect(editor).toContain('variant={occasion ? "occasion" : "editor"}');
    const film = read("src/components/settings/WeddingFilmSection.tsx");
    expect(film).toContain('variant="settings"');
    expect(film).toContain('variant="editor"'); // legacy rich editor
    // Landing: import + legacy shell here, import + call in slice
    // A's extracted InvitationEditorShell (wedding + occasion).
    expect(film.match(/useAiEditorLanding/g)).toHaveLength(2);
    const shell = read("src/components/settings/InvitationEditorShell.tsx");
    expect(shell.match(/useAiEditorLanding/g)).toHaveLength(2);
    expect(shell).toContain("fields: { story: true, programme: true, thankYou: !occasion }"); // Coherence36 root 5 story parity
    const strip = read("src/components/ai-journey/AiEditorStrip.tsx");
    expect(strip).toContain("data-ai-editor-strip");
    expect(strip).toContain("min-h-11");
    // No auto-send: the strip only opens the panel / sends a chip to
    // the assistant; landing only writes a field on approve.
    expect(strip).not.toMatch(/fetch\(|hostFetch|PATCH|PUT/);
    const landing = read("src/components/settings/ai-editor-landing.ts");
    expect(landing).not.toMatch(/fetch\(|hostFetch/);
    expect(landing).toContain("parseProgrammeSuggestion");
  });
  it("new copy is language-pure in both dictionaries", () => {
    const keys = [
      "aiPanelChipEditorStory", "aiPanelChipEditorStoryRewrite",
      "aiPanelChipEditorProgramme", "aiPanelChipEditorProgrammeImprove",
      "aiPanelLoadingStory", "aiPanelLoadingProgramme",
      "aiPanelLandedStory", "aiPanelLandedProgramme", "aiEditorStripWhat",
    ] as const;
    for (const key of keys) {
      expect(en[key], `en ${key}`).not.toMatch(/[؀-ۿ]/);
      expect(ar[key], `ar ${key}`).not.toMatch(/[A-Za-z]/);
    }
  });
});
