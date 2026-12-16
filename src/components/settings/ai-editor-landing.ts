"use client";
/**
 * Where an approved editor draft lands (Slice C). The panel drafts;
 * only the host's approve tap reaches here, and it writes into the
 * exact field the strip promised — story into the story field of
 * the language being edited, a programme suggestion into programme
 * rows (the other language's labels kept), thank-you into the
 * thank-you field where that field exists. The editor shell's
 * autosave / the ceremony section's own save then carry it through
 * the normal manage-gated film PUT. Nothing is sent to guests.
 *
 * Invitation words keep their existing landing (SettingsForm's
 * invite field); this hook claims only story/programme/thank-you,
 * and only where the surface really has that field — an occasion
 * ceremony has no story/thank-you field, so it refuses and the
 * settings fallback owns the thank-you as before.
 */
import { useEffect, useRef } from "react";
import {
  registerAiPanelApproveHandler,
  registerAiPanelViewHandler,
} from "@/lib/ai-panel-bridge";
import {
  cleanEditorDraft,
  parseProgrammeSuggestion,
} from "@/lib/shared/ai-editor";
import { EDITOR_OPEN_EVENT } from "@/lib/shared/invitation-editor";
import type { WeddingFilm } from "@/lib/shared/wedding-film";

export function useAiEditorLanding(input: {
  lang: "en" | "ar";
  film: WeddingFilm;
  apply: (patch: Partial<WeddingFilm>) => void;
  /** Which fields this surface really shows the host. */
  fields: { story: boolean; programme: boolean; thankYou: boolean };
}): void {
  const ref = useRef(input);
  ref.current = input;

  useEffect(() => {
    const openSection = (part: "story" | "programme") => {
      window.dispatchEvent(
        new CustomEvent(EDITOR_OPEN_EVENT, { detail: part }),
      );
    };
    const unregisterApprove = registerAiPanelApproveHandler((kind, text) => {
      const { lang, film, apply, fields } = ref.current;
      if (kind === "story" && fields.story) {
        apply(
          lang === "ar"
            ? { storyAr: cleanEditorDraft(text) }
            : { storyEn: cleanEditorDraft(text) },
        );
        openSection("story");
        return true;
      }
      if (kind === "programme" && fields.programme) {
        const rows = parseProgrammeSuggestion(text, lang, film.program);
        if (!rows) return false;
        apply({ program: rows });
        openSection("programme");
        return true;
      }
      if (kind === "thank-you" && fields.thankYou) {
        apply(
          lang === "ar"
            ? { thankYouAr: cleanEditorDraft(text) }
            : { thankYouEn: cleanEditorDraft(text) },
        );
        return true;
      }
      return false;
    });
    const unregisterView = registerAiPanelViewHandler((kind) => {
      const { fields } = ref.current;
      const sectionId =
        kind === "story" && fields.story
          ? "editor-section-story"
          : kind === "programme" && fields.programme
            ? "editor-section-programme"
            : kind === "thank-you" && fields.thankYou
              ? "editor-section-cover"
              : null;
      if (!sectionId) return false;
      if (kind === "story" || kind === "programme") openSection(kind);
      const el =
        document.getElementById(sectionId) ??
        document.getElementById("settings-wedding-film");
      if (!el) return false;
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      window.setTimeout(() => {
        el.scrollIntoView({
          behavior: reduced ? "auto" : "smooth",
          block: "center",
        });
      }, 90);
      return true;
    });
    return () => {
      unregisterApprove();
      unregisterView();
    };
  }, []);
}
