/**
 * Privacy plain promise surface (privacy slice C).
 *
 * The page makes promises a stranger will hold us to, so the test
 * pins the promise AND its honest edges: the never list, the
 * operator-visibility truth (counts + account lookup, never guest
 * names), AI minimization, and deletion that does not pretend to
 * be instant. It also guards language purity of the in-component
 * copy (EN English only, AR Arabic only) and the constants: no
 * price, no invented contact, no dict edits needed.
 *
 * Behaviour behind each sentence is audited in
 * docs/privacy-plain.md; this file pins that the words stay.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(
  path.join(process.cwd(), "src/app/privacy/page.tsx"),
  "utf8",
);

/** The COPY literal between its markers, split per language. */
function copyBlock(lang: "en" | "ar"): string {
  const start = src.indexOf(`  ${lang}: {`);
  expect(start).toBeGreaterThan(-1);
  const rest = src.slice(start);
  const end = rest.indexOf("\n  },");
  return rest.slice(0, end);
}

/** Quoted string contents of a block (copy lines only). */
function strings(block: string): string[] {
  return [...block.matchAll(/"([^"\n]+)"/g)].map((m) => m[1]);
}

describe("privacy plain promise", () => {
  it("leads with the promise: guests belong to the organizer", () => {
    expect(src).toContain("Your guests are yours. We don't know them.");
    expect(src).toContain("ضيوفك لك. نحن لا نعرفهم.");
    expect(src).toContain("never sell or rent guest or client data");
    expect(src).toContain("لا نبيع بيانات الضيوف أو العملاء");
    expect(src).toContain("We never message your guests");
    expect(src).toContain("Guests never need an account, and they never see prices");
  });

  it("states operator visibility honestly, never 'we see nothing'", () => {
    expect(src).toContain("finding your account by its email");
    expect(src).toContain("counts only — never guest names or phone numbers");
    expect(src).toContain("at most one hour");
    expect(src).toContain("There is no screen where we read your guest list");
    expect(src).not.toMatch(/we (can )?never see (anything|your data)/i);
    expect(src).not.toContain("لا نرى شيئاً");
  });

  it("AI minimization is stated plainly", () => {
    expect(src).toContain("Nothing is sent to an AI on its own");
    expect(src).toContain("never a guest's name, phone, code or reply");
    expect(src).toContain("Your guest list is never part of it");
  });

  it("deletion does not pretend to be instant or total", () => {
    expect(src).toContain("reviewed by a person before it runs");
    expect(src).toContain("a small marker with the occasion's name stays");
    expect(src).toContain("removing one guest keeps an undo copy");
    expect(src).toContain("deletion reaches them as they rotate — not instantly");
    expect(src).not.toMatch(/deleted (instantly|immediately|forever)/i);
    expect(src).not.toMatch(/permanently (deleted|erased) (at once|instantly)/i);
  });

  it("no price, no invented contact", () => {
    expect(src).not.toMatch(/\$\d|EGP|USD|per month|\/mo\b/);
    expect(src).not.toMatch(/[\w.]+@[\w.]+\.\w+/);
    expect(src).not.toMatch(/wa\.me|whatsapp\.com/i);
  });

  it("copy purity: EN has no Arabic, AR has no Latin", () => {
    for (const line of strings(copyBlock("en"))) {
      expect(line, line).not.toMatch(/[\u0600-\u06FF]/);
    }
    for (const line of strings(copyBlock("ar"))) {
      expect(line, line).not.toMatch(/[A-Za-z]/);
    }
  });

  it("both languages carry the same sections (summary first, then the seven)", () => {
    const keys = (block: string) =>
      [...block.matchAll(/^    (\w+):/gm)].map((m) => m[1]);
    expect(keys(copyBlock("en"))).toEqual(keys(copyBlock("ar")));
    // +summaryTitle/+summary (design transformation 2026-12-22 §3.5:
    // plain summary first); the seven detail sections are unchanged.
    expect(keys(copyBlock("en"))).toHaveLength(17);
  });

  it("one next step: the profile, where the controls live", () => {
    expect(src).toContain('action={{ href: "/home/profile"');
    expect(src.match(/action=\{\{/g)).toHaveLength(1);
  });
});
