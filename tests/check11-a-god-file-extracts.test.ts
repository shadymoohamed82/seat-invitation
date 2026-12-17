/**
 * Check11 slice A — god-file extractions, behaviour preserved.
 *
 * types.ts → types-theme.ts (colour derivation), host-accounts.ts →
 * host-passwords.ts (scrypt + reset-code crypto), TemplatePicker.tsx
 * → template-picker-helpers.ts (starter keys + select sequence).
 * Verbatim moves + re-exports: the ORIGINAL public surfaces keep
 * working, and the re-exported symbols are the very same functions
 * (identity, not copies), so no caller changed and none can drift.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as types from "@/lib/types";
import * as theme from "@/lib/types-theme";
import * as accounts from "@/lib/host-accounts";
import * as passwords from "@/lib/host-passwords";
import * as picker from "@/components/TemplatePicker";
import * as helpers from "@/components/template-picker-helpers";

function lines(rel: string): number {
  const text = readFileSync(join(process.cwd(), rel), "utf8");
  return text.endsWith("\n") ? text.split("\n").length - 1 : text.split("\n").length;
}

describe("extracted files leave the ratchet (≤600, caps deleted)", () => {
  it("all three originals and their siblings are ≤600 lines", () => {
    for (const rel of [
      "src/lib/types.ts",
      "src/lib/types-theme.ts",
      "src/lib/host-accounts.ts",
      "src/lib/host-passwords.ts",
      "src/components/TemplatePicker.tsx",
      "src/components/template-picker-helpers.ts",
    ]) {
      expect(lines(rel), rel).toBeLessThanOrEqual(600);
    }
  });

  it("ratchet names none of the three (2 legacy caps remain after agentic8 slice D, none raised)", () => {
    const ratchet = readFileSync(
      join(process.cwd(), "tests/eng-file-size-ratchet.test.ts"),
      "utf8",
    );
    expect(ratchet).not.toContain('"src/lib/types.ts"');
    expect(ratchet).not.toContain('"src/lib/host-accounts.ts"');
    expect(ratchet).not.toContain('"src/components/TemplatePicker.tsx"');
    const caps = ratchet.match(/"src\/[^"]+": \d+,/g) ?? [];
    expect(caps).toHaveLength(2);
  });
});

describe("types-theme (extracted from types.ts)", () => {
  it("re-exports are identical functions", () => {
    expect(types.hexToRgb).toBe(theme.hexToRgb);
    expect(types.mixHex).toBe(theme.mixHex);
    expect(types.relativeLuminance).toBe(theme.relativeLuminance);
    expect(types.contrastRatio).toBe(theme.contrastRatio);
    expect(types.eyebrowGold).toBe(theme.eyebrowGold);
    expect(types.toDarkTheme).toBe(theme.toDarkTheme);
  });

  it("colour math unchanged", () => {
    expect(types.hexToRgb("#C9A227")).toEqual([201, 162, 39]);
    expect(types.mixHex("#000000", "#FFFFFF", 0.5)).toBe("#808080");
    expect(types.contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    const dark = types.toDarkTheme(types.DEFAULT_EVENT_THEME);
    expect(dark.ink).toBe(types.DEFAULT_EVENT_THEME.bg);
    expect(types.contrastRatio(dark.ink, dark.bg)).toBeGreaterThanOrEqual(4.5);
    // effectiveTheme (stayed in types.ts) still derives via toDarkTheme.
    const viaEffective = types.effectiveTheme(
      { themeOverride: null },
      null,
      true,
    );
    expect(viaEffective).toEqual(dark);
  });
});

describe("host-passwords (extracted from host-accounts.ts)", () => {
  it("re-exports are identical functions", () => {
    expect(accounts.hashPassword).toBe(passwords.hashPassword);
    expect(accounts.verifyPassword).toBe(passwords.verifyPassword);
    expect(accounts.newResetCode).toBe(passwords.newResetCode);
  });

  it("scrypt round-trip, wrong + malformed hashes rejected", async () => {
    const stored = await accounts.hashPassword("correct horse battery");
    expect(stored).toMatch(/^scrypt\$v1\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    await expect(
      accounts.verifyPassword("correct horse battery", stored),
    ).resolves.toBe(true);
    await expect(accounts.verifyPassword("wrong password", stored)).resolves.toBe(false);
    await expect(accounts.verifyPassword("x", "not-a-hash")).resolves.toBe(false);
    // Tampered parameters are never honoured (Hard-A pin).
    const tampered = stored.replace("$16384$", "$2$");
    await expect(
      accounts.verifyPassword("correct horse battery", tampered),
    ).resolves.toBe(false);
  });

  it("reset codes keep the XXXX-XXXX-XXXX unambiguous shape", () => {
    for (let i = 0; i < 20; i += 1) {
      expect(accounts.newResetCode()).toMatch(
        /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}(-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}){2}$/,
      );
    }
  });
});

describe("template-picker-helpers (extracted from TemplatePicker.tsx)", () => {
  it("re-exports are identical functions", () => {
    expect(picker.builtinKeyFromId).toBe(helpers.builtinKeyFromId);
    expect(picker.starterNameKey).toBe(helpers.starterNameKey);
    expect(picker.starterDescKey).toBe(helpers.starterDescKey);
    expect(picker.createSelectSeq).toBe(helpers.createSelectSeq);
  });

  it("starter mapping + sequence guard unchanged", () => {
    expect(picker.builtinKeyFromId("builtin-wedding")).toBe("wedding");
    expect(picker.builtinKeyFromId("builtin-nope")).toBeNull();
    expect(picker.builtinKeyFromId("some-template")).toBeNull();
    expect(picker.starterNameKey("wedding")).toBe("starterWeddingName");
    expect(picker.starterDescKey("wedding")).toBe("starterWeddingDesc");
    const seq = picker.createSelectSeq();
    const first = seq.next();
    const second = seq.next();
    expect(seq.isCurrent(first)).toBe(false);
    expect(seq.isCurrent(second)).toBe(true);
  });
});
