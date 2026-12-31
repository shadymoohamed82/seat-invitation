/**
 * Invite35 union pins — the four lanes merged disjoint; these
 * guard the union-only work: fonts deduplicated flat and carried
 * as base64 text (snapshot-push), daytime-neutral ask copy,
 * sample dark parity, and the general-link reply form speaking
 * the Lane D chrome grammar. Lane behaviour itself is pinned by
 * the four invite35-*.test.ts files beside this one.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { INVITE_FONT_BASE64 } from "@/lib/fonts";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("invite35 union fonts", () => {
  it("19 unique fonts, flat, each module under the 600-line cap", () => {
    const names = Object.keys(INVITE_FONT_BASE64);
    expect(names).toHaveLength(19);
    // The five lane-overlap files live exactly once.
    for (const dupe of [
      "archivo-latin-900.woff2",
      "manrope-latin-500.woff2",
      "manrope-latin-700.woff2",
      "manrope-latin-800.woff2",
      "ibm-plex-sans-arabic-arabic-700.woff2",
    ]) {
      expect(names.filter((n) => n === dupe)).toHaveLength(1);
    }
    for (const name of names) {
      const mod = read(`src/lib/fonts/${name.replace(".woff2", "-b64.ts")}`);
      expect(mod.split("\n").length, name).toBeLessThan(600);
      expect(mod, name).toContain("SHA-256");
    }
    expect(fs.existsSync("public/fonts/wedding")).toBe(false);
  });

  it("materialised woff2 bytes are the checked-in base64 (sha)", () => {
    for (const [name, b64] of Object.entries(INVITE_FONT_BASE64)) {
      const decoded = Buffer.from(b64, "base64");
      // WOFF2 magic — a truncated/corrupted module fails here.
      expect(decoded.subarray(0, 4).toString("ascii"), name).toBe("wOF2");
      const onDisk = fs.readFileSync(`public/fonts/${name}`);
      const sha = (b: Buffer) =>
        crypto.createHash("sha256").update(b).digest("hex");
      expect(sha(onDisk), name).toBe(sha(decoded));
      const mod = read(`src/lib/fonts/${name.replace(".woff2", "-b64.ts")}`);
      expect(mod, name).toContain(sha(decoded));
    }
  });

  it("every CSS font url resolves to a checked-in font; wiring set", () => {
    const css =
      read("src/components/invite/wedding-ceremony.module.css") +
      read("src/components/invite/occasion-worlds.module.css");
    const urls = [...css.matchAll(/url\("\/fonts\/([^"]+\.woff2)"\)/g)].map(
      (m) => m[1],
    );
    expect(urls.length).toBeGreaterThanOrEqual(19);
    for (const u of urls) {
      expect(INVITE_FONT_BASE64[u], u).toBeTruthy();
    }
    // No checked-in font is dead weight: each is named by a CSS url.
    for (const name of Object.keys(INVITE_FONT_BASE64)) {
      expect(urls, name).toContain(name);
    }
    const pkg = JSON.parse(read("package.json"));
    for (const hook of ["prebuild", "predev", "pretest"]) {
      expect(pkg.scripts[hook], hook).toContain(
        "tsx scripts/write-invite-fonts.ts",
      );
    }
    expect(read(".gitignore")).toContain("public/fonts/*.woff2");
    expect(read("public/fonts/LICENSES.md")).toContain("OFL-1.1");
    expect(fs.existsSync("public/fonts/OFL.txt")).toBe(true);
  });
});

describe("invite35 union ask copy", () => {
  it("daytime-neutral in both languages (no evening/night)", () => {
    expect(en.askTitle).toBe("Ask about your invitation");
    expect(en.askPlaceholder).toBe("Ask about your invitation…");
    expect(en.askWhat).not.toMatch(/evening|night/i);
    expect(ar.askTitle).toBe("اسأل عن دعوتك");
    expect(ar.askPlaceholder).toBe("اسأل عن دعوتك…");
    expect(ar.askWhat).not.toContain("ليل");
    // Language purity: AR value carries no Latin words.
    expect(ar.askTitle).not.toMatch(/[A-Za-z]/);
    expect(ar.askWhat).not.toMatch(/[A-Za-z]/);
  });
});

describe("invite35 union sample dark parity", () => {
  it("wedding sample derives dark like the guest page + studio", () => {
    const src = read("src/components/invite/WeddingSampleCeremony.tsx");
    expect(src).toContain("resolvedTheme");
    expect(src).toContain("toDarkTheme(DEFAULT_EVENT_THEME)");
    expect(src).toContain("theme={incomingTheme}");
    expect(src).not.toContain("theme={design.theme}");
  });

  it("occasion sample invents no derivation the guest lacks", () => {
    const sample = read("src/components/invite/OccasionSampleCeremony.tsx");
    const guest = read("src/components/invite/OccasionCeremony.tsx");
    // Material worlds exact in both modes on the guest ceremony;
    // the sample renders the same component with no dark fork.
    expect(guest).not.toContain("toDarkTheme");
    expect(sample).not.toContain("toDarkTheme");
    expect(sample).toContain("<OccasionCeremony");
  });
});

describe("invite35 union general-link chrome grammar", () => {
  const src = read("src/components/GeneralLinkForm.tsx");

  it("reply form: chrome card/input/ink, vivid primary", () => {
    expect(src).toContain("chrome-card");
    expect(src).toContain("chrome-input");
    expect(src).toContain("chrome-ink-2");
    expect(src).toContain("chrome-btn-secondary");
    expect(src).toContain("night-cta-gold");
    expect(src).toContain("min-h-14");
    // Selected choice = ink border + vivid tint, never primary fill.
    expect(src).toContain("selectedChoice");
    expect(src).toContain("var(--vivid) 22%");
    expect(src).not.toContain("btn-gold");
  });

  it("no opacity-as-ink anywhere in the form", () => {
    const hits = src.match(/(?<!disabled:)opacity-(70|75|80)\b/g) ?? [];
    expect(hits).toEqual([]);
  });

  it("logic preserved: approval, already-replied, closed states", () => {
    expect(src).toContain("ALREADY_REPLIED");
    expect(src).toContain("REPLIES_CLOSED");
    expect(src).toContain("confirmDistinct");
    expect(src).toContain("generalOpen");
    expect(src).toContain("attending === null");
  });
});
