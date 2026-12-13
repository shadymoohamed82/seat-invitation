/**
 * Feature-boundaries row 7 — AI consolidation pins.
 *
 * Behaviour preservation: the public index keeps exporting the same
 * validator / budget / frame surface; only where the code lives
 * changes. Structure pins: index is a pure re-export surface, leaves
 * never import the index (no type-only cycle either), the frame and
 * kind/tone unions have ONE source in shared code (D-FB3), the test
 * seam is out of the public API, and no AI file is a god module.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  budgetCounterKey,
  chatFrameToSse,
  countWords,
  validateDraft,
} from "@/features/ai";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");
const lines = (p: string) => read(p).split("\n").length;

describe("row 7 — behaviour preserved through the public index", () => {
  it("validator + word count + budget key unchanged", () => {
    expect(countWords("one two three", "en")).toBe(3);
    const ok = validateDraft(
      "[Guest Name], you are warmly invited to our annual dinner.",
      "invitation",
      "en",
      { eventName: "Annual Dinner", venueName: null, dateText: null },
    );
    expect(ok.text).toContain("[Guest Name]");
    expect(budgetCounterKey(new Date("2026-12-13T10:00:00Z"))).toMatch(/2026-12-13/);
  });

  it("frame SSE encoding unchanged", () => {
    const sse = chatFrameToSse({ type: "text-delta", text: "hi" });
    expect(sse).toContain("text-delta");
    expect(sse).toContain("hi");
  });
});

describe("row 7 — structure", () => {
  it("ai/index.ts is a pure re-export surface (no implementations)", () => {
    const src = read("src/features/ai/index.ts");
    expect(lines("src/features/ai/index.ts")).toBeLessThanOrEqual(220);
    expect(src).not.toMatch(/^export (async )?function /m);
    expect(src).not.toMatch(/^export class /m);
  });

  it("server leaves exist and none is a god module", () => {
    for (const leaf of [
      "src/features/ai/validator.ts",
      "src/features/ai/prompt.ts",
      "src/features/ai/text-provider.ts",
      "src/features/ai/scope-context.ts",
      "src/features/ai/telemetry.ts",
    ]) {
      expect(lines(leaf), leaf).toBeLessThanOrEqual(600);
    }
  });

  it("chat/create leaves import nothing from ./index (cycle fully gone)", () => {
    for (const leaf of ["src/features/ai/chat.ts", "src/features/ai/create.ts"]) {
      expect(read(leaf), leaf).not.toMatch(/from "\.\/index"/);
    }
  });

  it("frame union has one source: shared ai-chat-frames (D-FB3)", () => {
    expect(read("src/features/ai/chat.ts")).not.toMatch(/interface ChatDoneFrame/);
    expect(read("src/lib/ai-chat-frames.ts")).toMatch(/interface ChatDoneFrame/);
    expect(read("src/lib/ai-chat-frames.ts")).toMatch(/AiPanelFrame = ChatFrame/);
  });

  it("kind/tone unions have one source: shared ai-types (D-FB3)", () => {
    expect(read("src/lib/ai-panel-types.ts")).not.toMatch(
      /AiPanelKind = "invitation"/,
    );
    expect(read("src/lib/ai-panel-types.ts")).toMatch(/AiPanelKind = AiKind/);
  });

  it("test seam narrowed out of the public index", () => {
    expect(read("src/features/ai/index.ts")).not.toContain("__setChatModelForTests");
    expect(read("src/features/ai/index.ts")).not.toContain("__setGuestQaProviderForTests");
  });

  it("assistant shell files are not god modules", () => {
    expect(lines("src/features/ai-assistant/provider.tsx")).toBeLessThanOrEqual(600);
    expect(lines("src/features/ai-assistant/panel.tsx")).toBeLessThanOrEqual(600);
    expect(lines("src/features/ai-assistant/proposal-card.tsx")).toBeLessThanOrEqual(600);
  });

  it("no AI file anywhere is a god module", () => {
    for (const f of [
      "src/features/ai/chat.ts",
      "src/features/ai/create.ts",
      "src/lib/ai-panel-stream.ts",
      "src/lib/ai-panel-actions.ts",
      "src/lib/ai-panel-exchange.tsx",
      "src/lib/ai-create-schema.ts",
      "src/lib/ai-create-resolve.ts",
      "src/lib/ai-create-merge.ts",
      "src/lib/ai-classify.ts",
      "src/lib/ai-proposal-parts.tsx",
    ]) {
      expect(lines(f), f).toBeLessThanOrEqual(600);
    }
  });
});
