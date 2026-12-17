/**
 * No image generation — Shady's decision (2026-12-17): "احنا مش
 * هنولد صور اصلا" (we are not generating images at all). The
 * Gemini image model has no free tier, and no paid model is
 * assumed, so the feature was removed entirely rather than left
 * as a panel that always refuses. Image generation stays on the
 * killed-ideas list (docs/leftovers-audit.md). Invitation pictures
 * are the host's own uploaded photo or the occasion picture —
 * this gate fails if a generation path creeps back in.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

const REMOVED_FILES = [
  "src/app/api/ai/image/route.ts",
  "src/components/GenerateArtwork.tsx",
  "src/features/ai/image-provider.ts",
  "docs/ai-image-generation.md",
  "tests/ai/image-generation.test.ts",
];

const FORBIDDEN = [
  "GenerateArtwork",
  "image-provider",
  "GEMINI_IMAGE_MODEL",
  "flash-image",
  "responseModalities",
  "/api/ai/image",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

describe("image generation is removed, not dormant", () => {
  it("the generation files do not exist", () => {
    for (const rel of REMOVED_FILES) {
      expect(existsSync(path.join(ROOT, rel)), rel).toBe(false);
    }
  });

  it("no source file references a generation path or paid image model", () => {
    for (const file of sourceFiles(path.join(ROOT, "src"))) {
      const text = readFileSync(file, "utf8");
      for (const token of FORBIDDEN) {
        expect(text, `${path.relative(ROOT, file)} contains ${token}`).not.toContain(token);
      }
    }
  });

  it("the invitation editor still offers the host's own cover photo", () => {
    const editor = readFileSync(
      path.join(ROOT, "src/components/settings/InvitationEditor.tsx"),
      "utf8",
    );
    expect(editor).toContain("editorCoverPhotoAdd");
    expect(editor).toContain("coverPhoto");
  });
});
