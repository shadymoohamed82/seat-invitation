/**
 * Paste-and-organize guest list (ATLAS W2-08) — deterministic first.
 *
 * The host pastes a messy WhatsApp/Notes list; the existing parser
 * (parse-guest-list) does the reading. This leaf adds what the review
 * card needs on top: meal hints matched ONLY against the event's own
 * options (EN or AR names, stored value is always the option itself),
 * duplicate flags in-list and against existing guests (flagged, never
 * merged), and an "uncertain" flag for rows the host must look at.
 *
 * Privacy (D-AI minimisation): phone numbers are captured locally by
 * the parser and reattached locally on save. If the host asks the AI
 * to tidy uncertain rows, ONLY those rows' redacted text is sent —
 * redactForModel strips phone-shaped runs (Latin + Arabic-Indic),
 * emails and entry codes before anything leaves the browser, and the
 * server redacts again. Names/event meal names only, never phones.
 */
import { parseGuestListText, type ParsedGuestRow } from "@/lib/shared/parse-guest-list";
import { normaliseDigits } from "@/lib/shared/normalise-digits";
import { normalizeSearchText } from "@/lib/shared/guest-filter";
import { canonicalPhone } from "@/lib/shared/input-normalize";

export type PasteFlag =
  | "duplicate-in-list"
  | "duplicate-existing"
  | "uncertain"
  | "ai-assisted";

export interface OrganizedRow extends ParsedGuestRow {
  /** Event meal option the paste hinted at, or null. Never invented. */
  meal: string | null;
  flags: PasteFlag[];
}

export interface OrganizeContext {
  mealOptions: string[];
  mealOptionsAr: string[];
  existing: { name: string; phone: string | null }[];
}

// The ONE folding (guest-filter): ة/ه, ي/ى, hamza, diacritics and
// Latin accents fold, so a re-import spelled فاطمه warns against
// the فاطمة already on the list instead of doubling her.
const fold = (s: string) => normalizeSearchText(s);

/** Last-10-digits phone key: 01012345678 ≡ +201012345678. */
function phoneKey(phone: string | null): string | null {
  if (!phone) return null;
  // Canonical first (010… ≡ +20 10… ≡ 0020…), last-10 fallback for
  // shapes canonicalPhone refuses but a human plainly meant.
  const canonical = canonicalPhone(phone);
  if (canonical) return canonical;
  const digits = normaliseDigits(phone).replace(/\D/g, "");
  return digits.length >= 7 ? digits.slice(-10) : null;
}

function matchMeal(
  text: string | null,
  ctx: OrganizeContext,
): { meal: string; rest: string | null } | null {
  if (!text) return null;
  const folded = fold(text);
  for (let i = 0; i < ctx.mealOptions.length; i++) {
    for (const label of [ctx.mealOptions[i], ctx.mealOptionsAr[i] ?? ""]) {
      if (!label.trim()) continue;
      const needle = fold(label);
      if (folded === needle) return { meal: ctx.mealOptions[i], rest: null };
      if (folded.startsWith(`${needle} `) || folded.endsWith(` ${needle}`)) {
        // Rest keeps the host's own casing ("Work", not "work").
        const rest = text
          .replace(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "")
          .replace(/\s+/g, " ")
          .trim();
        return { meal: ctx.mealOptions[i], rest: rest || null };
      }
    }
  }
  return null;
}

export function organizePaste(text: string, ctx: OrganizeContext): OrganizedRow[] {
  // Arabic comma is a separator too ("محمد علي، ٣، نباتي").
  const parsed = parseGuestListText(text.replace(/،/g, ","));
  const existingNames = new Set(ctx.existing.map((g) => fold(g.name)));
  const existingPhones = new Set(
    ctx.existing.map((g) => phoneKey(g.phone)).filter(Boolean),
  );
  const seenNames = new Set<string>();
  const seenPhones = new Set<string>();

  return parsed.map((row) => {
    const flags: PasteFlag[] = [];
    let group = row.group;
    let meal: string | null = null;
    const hit = matchMeal(group, ctx);
    if (hit) {
      meal = hit.meal;
      group = hit.rest;
    }
    const nameKey = row.name ? fold(row.name) : null;
    const pKey = phoneKey(row.phone);
    if (
      (nameKey && seenNames.has(nameKey)) ||
      (pKey && seenPhones.has(pKey))
    ) {
      flags.push("duplicate-in-list");
    }
    if (nameKey) seenNames.add(nameKey);
    if (pKey) seenPhones.add(pKey);
    if (
      (nameKey && existingNames.has(nameKey)) ||
      (pKey && existingPhones.has(pKey))
    ) {
      flags.push("duplicate-existing");
    }
    if (!row.name.trim() || row.warning) flags.push("uncertain");
    return { ...row, group, meal, flags };
  });
}

/**
 * Strip anything phone/code-shaped before text may reach a model.
 * Broader than stripPII on purpose: any 7+ digit run (spaced, dashed,
 * Arabic-Indic) goes, because a guest line never needs one — party
 * sizes are small numbers the parser already read locally.
 */
export function redactForModel(text: string): string {
  return normaliseDigits(text)
    .replace(/[^\s@]+@[^\s@]+\.[A-Za-z]{2,}/g, "[removed]")
    .replace(/\b[A-Za-z]{2}-[A-Za-z0-9]{4}-[A-Za-z0-9]{2}\b/g, "[removed]")
    .replace(/\+?\d[\d\s\-().]{5,}\d/g, (m) =>
      m.replace(/\D/g, "").length >= 7 ? "[removed]" : m,
    )
    .replace(/\s+/g, " ")
    .trim();
}

export interface ModelPayload {
  mealOptions: string[];
  lines: { index: number; text: string }[];
}

/** Only uncertain rows, redacted. Clean rows never leave the browser. */
export function buildModelPayload(
  rows: OrganizedRow[],
  mealOptions: string[],
): ModelPayload {
  return {
    mealOptions,
    lines: rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => row.flags.includes("uncertain"))
      .slice(0, 60)
      .map(({ row, index }) => ({ index, text: redactForModel(row.source) })),
  };
}

export interface AiSuggestion {
  index: number;
  name?: string;
  partySize?: number;
  group?: string | null;
  meal?: string | null;
}

/**
 * Merge model suggestions into review rows. The model proposes; code
 * disposes: meal must be an event option, party size is capped, the
 * locally captured phone is never touched, and every touched row is
 * flagged ai-assisted so the host sees what changed before saving.
 */
export function mergeAiSuggestions(
  rows: OrganizedRow[],
  suggestions: AiSuggestion[],
  mealOptions: string[],
): OrganizedRow[] {
  const byIndex = new Map(suggestions.map((s) => [s.index, s]));
  return rows.map((row, index) => {
    const s = byIndex.get(index);
    if (!s || !s.name?.trim()) return row;
    return {
      ...row,
      name: s.name.trim().slice(0, 120),
      partySize:
        typeof s.partySize === "number" && s.partySize >= 1
          ? Math.min(20, Math.floor(s.partySize))
          : row.partySize,
      group: s.group?.trim() ? s.group.trim().slice(0, 80) : row.group,
      meal: s.meal && mealOptions.includes(s.meal) ? s.meal : row.meal,
      flags: [
        ...row.flags.filter((f) => f !== "uncertain"),
        "ai-assisted" as PasteFlag,
      ],
    };
  });
}
