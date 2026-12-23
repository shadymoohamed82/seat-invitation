/**
 * Cost lane (2026-12-23, Card D): audit found every AI generation
 * call already capped (create streamObject 1024, text provider
 * clamp, vision, organize/ask/query-phrasing scaled). The next
 * defect in the owned AI files: chat streamText sent a flat
 * maxOutputTokens=800 for every draft kind, although the
 * validated word caps differ 3x (thank-you 40 words vs note 120,
 * invitation additionally 200 chars). A 40-word draft could burn
 * the same worst-case output as a 120-word one.
 *
 * Cap sizing (recomputed from DRAFT_WORD_CAPS in ai-types):
 * 320 fixed (256 thinking/headroom — the query-phrasing
 * precedent — + 64 JSON wrapper/placeholder overhead) + 4 tokens
 * per allowed word (Arabic worst-case sizing assumption), never
 * above today's 800. Invitation is char-capped at 200, so
 * 256 + 200 (1 token/char worst) + JSON headroom = 512.
 *   invitation 512, reminder 520, thank-you 480,
 *   note 800 (320+480, at the old ceiling), story 680,
 *   programme 560.
 * This bounds worst-case output only; a model that would have
 * stopped earlier bills the same (no claimed saving per call).
 */
import { describe, expect, it } from "vitest";
import { runChatStream, type AiKind } from "@/features/ai";
import { mockChatModel } from "./chat-helpers";

const EXPECTED: Record<AiKind, number> = {
  invitation: 512,
  reminder: 520,
  "thank-you": 480,
  note: 800,
  story: 680,
  programme: 560,
};

describe("chat stream output-token cap per draft kind (cost bound)", () => {
  for (const [kind, cap] of Object.entries(EXPECTED) as [AiKind, number][]) {
    it(`${kind} sends maxOutputTokens=${cap} and still completes`, async () => {
      const mock = mockChatModel(["A warm short draft for the night."]);
      const out = await runChatStream(
        {
          prompt: "write",
          kind,
          language: "en",
          facts: { eventName: "Annual Dinner" },
          signal: new AbortController().signal,
          model: mock.model as never,
        },
        () => {},
        {
          strip: (t) => t,
          detect: () => false,
          validate: (raw) => ({ text: raw, sanitized: false }),
        },
      );
      expect(out.outcome).toBe("done");
      expect(mock.model.doStreamCalls).toHaveLength(1);
      const call = mock.model.doStreamCalls[0] as { maxOutputTokens?: number };
      expect(call.maxOutputTokens).toBe(cap);
    });
  }
});
