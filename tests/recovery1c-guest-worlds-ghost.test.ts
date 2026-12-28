/**
 * REC-1 P1-C guest worlds / ghost-grep.
 * Guest invitation surfaces must never expose internal feature
 * state, price, lock or registration — in EN or AR — and every
 * occasion world must stay readable (muted text on its soft tier
 * >= 4.5:1) with a sealed ritual whose accessible name IS its
 * visible text (label-in-name, wedding envelope parity).
 * Keys are derived from the guest components themselves, so a new
 * guest string is covered the day it renders (F7 ghost class).
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dicts } from "@/lib/i18n";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";

const INVITE_DIR = join(process.cwd(), "src/components/invite");
const guestFiles = [
  ...readdirSync(INVITE_DIR)
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => join(INVITE_DIR, f)),
  join(process.cwd(), "src/components/InviteFlow.tsx"),
];
const sources = guestFiles.map((f) => readFileSync(f, "utf8"));

function guestDictKeys(): string[] {
  const keys = new Set<string>();
  for (const src of sources) {
    for (const m of src.matchAll(/\b(?:dict|d)\.([A-Za-z][A-Za-z0-9]*)/g)) {
      if (m[1] in dicts.en) keys.add(m[1]);
    }
  }
  return [...keys].sort();
}

const BANNED =
  /\b(price|EGP|paid|pay now|locked|register|sign up|create (an )?account|dashboard|draft|publish|module|preset|feature flag|funnel|activation|general link|private link|name-list|confirmation.only|no QR|without QR|not enabled|feature is off)\b|سعر|جنيه|مقفل|تسجيل حساب|إنشاء حساب|لوحة التحكم|مسودة|رابط عام|رابط خاص|بدون QR/i;

function luminance(hex: string): number {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe("P1-C ghost-grep: guest copy carries no internal state", () => {
  it("covers the real guest key set (derived, not hand-listed)", () => {
    expect(guestDictKeys().length).toBeGreaterThan(150);
  });

  it("no guest-rendered dict value names price/lock/registration/internal state (EN+AR)", () => {
    const offenders: string[] = [];
    for (const key of guestDictKeys()) {
      for (const lang of ["en", "ar"] as const) {
        const value = dicts[lang][key as keyof typeof dicts.en];
        if (typeof value === "string" && BANNED.test(value)) {
          offenders.push(`${lang}.${key}: ${value}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("no hardcoded guest-facing JSX text bypasses the dict", () => {
    const offenders: string[] = [];
    guestFiles.forEach((file, i) => {
      for (const m of sources[i].matchAll(/>([A-Za-z][A-Za-z ,.!?'-]{3,60})</g)) {
        offenders.push(`${file.split("/").pop()}: ${m[1].trim()}`);
      }
    });
    expect(offenders).toEqual([]);
  });

  it("language purity: AR guest values carry no Latin words, EN none Arabic", () => {
    const offenders: string[] = [];
    for (const key of guestDictKeys()) {
      const ar = dicts.ar[key as keyof typeof dicts.ar];
      const en = dicts.en[key as keyof typeof dicts.en];
      if (typeof ar === "string") {
        const latin = ar
          .replace(/QR|WhatsApp|Seat Invitation|\{[a-zA-Z]+\}|\.ics/g, "")
          .match(/[A-Za-z]{3,}/g);
        if (latin) offenders.push(`ar.${key}: ${latin.join(",")}`);
      }
      if (typeof en === "string" && /[\u0600-\u06FF]/.test(en)) {
        offenders.push(`en.${key}: ${en}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("P1-C occasion worlds stay readable and named by their visible text", () => {
  it("muted text >= 4.5:1 on BOTH ground and soft tier, every world", () => {
    const offenders: string[] = [];
    for (const [key, world] of Object.entries(OCCASION_WORLDS)) {
      const { muted, soft, ground } = world.palette;
      if (ratio(muted, soft) < 4.5) {
        offenders.push(`${key} muted/soft ${ratio(muted, soft).toFixed(2)}`);
      }
      if (ratio(muted, ground) < 4.5) {
        offenders.push(`${key} muted/ground ${ratio(muted, ground).toFixed(2)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("sealed occasion button has no aria-label diverging from visible text", () => {
    const src = readFileSync(join(INVITE_DIR, "OccasionCeremony.tsx"), "utf8");
    const sealed = src.slice(src.indexOf("data-occasion-sealed") - 400, src.indexOf("data-occasion-sealed") + 400);
    expect(sealed).not.toMatch(/aria-label=\{/);
  });

  it("waiting-approval screen shows the request only — no entry code/QR", () => {
    const src = readFileSync(join(INVITE_DIR, "WaitingForApproval.tsx"), "utf8");
    expect(src).not.toMatch(/entryCode|qr|Qr|QR/);
  });

  it("studio preview renders the same ceremony components guests get (parity feed)", () => {
    const preview = readFileSync(
      join(process.cwd(), "src/components/studio/StudioPreview.tsx"),
      "utf8",
    );
    expect(preview).toContain('from "@/components/invite/OccasionCeremony"');
    expect(preview).toContain('from "@/components/invite/WeddingCeremony"');
  });
});
