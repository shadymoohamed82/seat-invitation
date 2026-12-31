/**
 * Agent design studio — a different invitation design when the
 * couple does not like ours, deterministic-first, zero model cost.
 *
 * How the best do it (studied 2026-12-17, never copied): invitation
 * catalogues win on a few curated, genuinely different worlds, not
 * recolours; AI design generators stay premium only when bound to
 * machine-readable tokens + a component/pattern allowlist, with
 * deterministic checks (palette, WCAG contrast) rejecting anything
 * off-system — "AI proposes, determinism disposes". So here the
 * agent never free-forms CSS: it composes complete proposals from
 * named creativity patterns inside the Arch identity guardrails
 * (evergreen / champagne-foil family, arch radius, EN+AR type
 * pairing), each pattern a different opening ritual, layout,
 * motif, name typography and measured 60-30-10 allocation
 * (Waheed: emotion before features, one distinct element — the
 * names — one next step, choice diet of 2–3, calm real imagery).
 *
 * A proposal is inert data. It never executes, sends or applies:
 * `requiresHumanAction` is always true, `autoApply` always false,
 * and the only path to a live invitation is the organizer's own
 * approval through the existing settings path (theme override /
 * design choice). No guest PII, no price, no lock, no internal
 * feature state in any copy. AGENT_TOOLS stays off; this library
 * is pure (no DB, model, clock or random): same input, same output.
 */
import {
  contrastRatio, eyebrowGold, type VenueTheme,
} from "@/lib/types";
import {
  WEDDING_DESIGNS, type WeddingDesignId,
} from "@/lib/shared/wedding-design";
import { AGENT_INTENTS } from "./agent-catalog";

export type DesignOccasion =
  | "wedding" | "engagement" | "katb-kitab" | "henna" | "birthday"
  | "graduation" | "baby" | "conference" | "company" | "other";
export type PaletteMood =
  | "warm" | "cool" | "garden" | "night" | "minimal" | "romantic";
export type Formality = "formal" | "relaxed" | "playful";

export interface DesignTaste {
  occasion: DesignOccasion;
  mood?: PaletteMood;
  formality?: Formality;
  /** Motif the couple asked for, if any (allowlisted values). */
  motif?: DesignMotif;
  language?: "en" | "ar" | "bilingual";
  /** The design they dislike: a catalogue id or a pattern id. */
  currentDesignId?: string | null;
  /** Choice diet: 2 or 3 alternatives, never a wall. */
  count?: 2 | 3;
}

export type DesignMotif =
  | "arch" | "botanical" | "line" | "winter" | "arch-window"
  | "foil-frame" | "marginalia" | "double-frame";
export type DesignRitual =
  | "tap-the-seal" | "scroll-letter" | "editorial-open"
  | "night-reveal" | "photo-first" | "names-full-bleed"
  | "manuscript-unfold" | "salon-card";
export type DesignLayout =
  | "centered-arch" | "letter-column" | "editorial-grid"
  | "night-arch" | "split-arch" | "full-bleed-names"
  | "manuscript-column" | "framed-card";

export interface DesignTokens {
  /** Complete VenueTheme for the existing settings path. */
  theme: VenueTheme;
  /** Accent colour safe as TEXT (derived, AA-checked). */
  accentText: string;
  /** Measured 60-30-10 allocation; accent never exceeds 10. */
  allocation: { ground: number; support: number; accent: number };
  archRadius: string;
  typePairing: {
    displayEn: string; displayAr: string; bodyEn: string;
    bodyAr: string;
    /** Arabic is a joining script: tracking is always zero. */
    arabicLetterSpacing: 0;
    arabicUppercase: false;
    rtl: true;
  };
  motion: "still" | "gentle" | "ceremonial";
  /** Every motion level ships its reduced-motion twin: still. */
  reducedMotion: "still";
}

export interface DesignProposal {
  patternId: string;
  /** Catalogue id when the pattern is one we already ship. */
  catalogueId: WeddingDesignId | null;
  name: { en: string; ar: string };
  whyItFits: { en: string; ar: string };
  /** Plain-words differences from the disliked current design. */
  whatChanges: { en: string[]; ar: string[] };
  ritual: DesignRitual;
  layout: DesignLayout;
  motif: DesignMotif;
  nameStyle: "script" | "serif" | "modern";
  seal: "round" | "square";
  groundTone: "light" | "dark";
  /** Shape identity: two proposals sharing it are one design. */
  shapeSignature: string;
  tokens: DesignTokens;
  /** The one distinct element and the one next step (Waheed). */
  distinctElement: "couple-names";
  nextStep: "open-then-reply";
  requiresHumanAction: true;
  autoApply: false;
  applyVia: "organizer-approval-settings";
}

interface Pattern {
  id: string;
  catalogueId: WeddingDesignId | null;
  name: { en: string; ar: string };
  why: { en: string; ar: string };
  ritual: DesignRitual; layout: DesignLayout; motif: DesignMotif;
  nameStyle: DesignProposal["nameStyle"];
  seal: DesignProposal["seal"];
  groundTone: DesignProposal["groundTone"];
  allocation: DesignTokens["allocation"];
  motion: DesignTokens["motion"];
  theme: VenueTheme;
  moods: PaletteMood[]; formalities: Formality[];
  occasions: DesignOccasion[];
}

const TYPE: DesignTokens["typePairing"] = {
  displayEn: "Cormorant Garamond", displayAr: "Amiri",
  bodyEn: "Inter", bodyAr: "IBM Plex Sans Arabic",
  arabicLetterSpacing: 0, arabicUppercase: false, rtl: true,
};
const catalogue = (id: WeddingDesignId): VenueTheme =>
  WEDDING_DESIGNS.find((d) => d.id === id)!.theme;

/**
 * Named creativity patterns — our own worlds. The first four are
 * the shipped catalogue (so "different" is measured against them);
 * the rest are agent-only alternatives a couple can be offered
 * when none of the catalogue feels like theirs. Every pattern
 * differs in ritual + layout + motif, never colour alone.
 */
export const DESIGN_PATTERNS: readonly Pattern[] = [
  { id: "seal-envelope", catalogueId: "arch-ivory",
    name: { en: "Seal Envelope", ar: "ظرف الختم" },
    why: { en: "Ivory paper and a tap-the-seal opening; the classic house look.",
      ar: "ورق عاجي وفتح بلمسة الختم؛ الشكل الكلاسيكي للبيت." },
    ritual: "tap-the-seal", layout: "centered-arch", motif: "arch",
    nameStyle: "script", seal: "round", groundTone: "light",
    allocation: { ground: 60, support: 30, accent: 10 },
    motion: "ceremonial", theme: catalogue("arch-ivory"),
    moods: ["warm", "romantic"], formalities: ["formal"],
    occasions: ["wedding", "katb-kitab", "engagement"] },
  // Coherence36: decoupled from the wedding catalogue —
  // garden-dusk is now the Kosha night world, while this
  // pattern's copy promises a calm light letter. Its own
  // light garden theme, catalogueId null: confirming it
  // writes pattern identity, never a wedding designId.
  { id: "garden-letter", catalogueId: null,
    name: { en: "Garden Letter", ar: "رسالة الحديقة" },
    why: { en: "A calm letter that unrolls through botanical sprigs at dusk.",
      ar: "رسالة هادئة تنساب بين أغصان نباتية وقت الغروب." },
    ritual: "scroll-letter", layout: "letter-column",
    motif: "botanical", nameStyle: "serif", seal: "round",
    groundTone: "light",
    allocation: { ground: 70, support: 20, accent: 10 },
    motion: "gentle",
    theme: { bg: "#EFF3E4", surface: "#F8FAF0", ink: "#2C3A22",
      muted: "#47573A", gold: "#7A8A3B", goldDeep: "#55662A",
      burgundy: "#8A4A5A" },
    moods: ["garden", "cool"], formalities: ["relaxed", "formal"],
    occasions: ["wedding", "engagement", "birthday", "baby"] },
  // Coherence36: decoupled likewise — quiet-line is the Dusk
  // Bank wedding world; this pattern is paper-white editorial
  // in its own theme, catalogueId null.
  { id: "quiet-editorial", catalogueId: null,
    name: { en: "Quiet Editorial", ar: "تحرير هادئ" },
    why: { en: "Paper white, one hairline, names set plain and wide.",
      ar: "بياض ورقي وخط رفيع واحد وأسماء واضحة واسعة." },
    ritual: "editorial-open", layout: "editorial-grid",
    motif: "line", nameStyle: "modern", seal: "square",
    groundTone: "light",
    allocation: { ground: 80, support: 15, accent: 5 },
    motion: "still",
    theme: { bg: "#F7F5EF", surface: "#FDFBF6", ink: "#23272B",
      muted: "#4B5158", gold: "#8A7A4A", goldDeep: "#66582E",
      burgundy: "#7A3A44" },
    moods: ["minimal", "cool"], formalities: ["formal", "relaxed"],
    occasions: ["conference", "company", "graduation", "wedding"] },
  { id: "winter-night", catalogueId: "winter-arch",
    name: { en: "Winter Night", ar: "ليلة شتوية" },
    why: { en: "A candlelit evergreen night; foil hairlines on deep green.",
      ar: "ليل أخضر عميق بضوء الشموع وخطوط ذهبية رفيعة." },
    ritual: "night-reveal", layout: "night-arch", motif: "winter",
    nameStyle: "script", seal: "round", groundTone: "dark",
    allocation: { ground: 65, support: 25, accent: 10 },
    motion: "ceremonial", theme: catalogue("winter-arch"),
    moods: ["night", "romantic"], formalities: ["formal"],
    occasions: ["wedding", "company", "katb-kitab"] },
  { id: "courtyard-dawn", catalogueId: null,
    name: { en: "Courtyard Dawn", ar: "فجر الفناء" },
    why: { en: "Your photo first, framed in an arch window beside the words.",
      ar: "صورتكما أولا داخل نافذة مقوسة بجانب الكلمات." },
    ritual: "photo-first", layout: "split-arch", motif: "arch-window",
    nameStyle: "serif", seal: "square", groundTone: "light",
    allocation: { ground: 55, support: 35, accent: 10 },
    motion: "gentle",
    theme: { bg: "#F6EDE3", surface: "#FFF9F0", ink: "#402A1D",
      muted: "#6E4F38", gold: "#B07A2E", goldDeep: "#7C4A1E",
      burgundy: "#7A2E3F" },
    moods: ["warm", "romantic"], formalities: ["relaxed", "playful"],
    occasions: ["wedding", "engagement", "henna", "birthday"] },
  { id: "midnight-foil", catalogueId: null,
    name: { en: "Midnight Foil", ar: "ذهب منتصف الليل" },
    why: { en: "Names fill the screen on near-black; one foil frame, nothing else.",
      ar: "الأسماء تملأ الشاشة على سواد هادئ وإطار ذهبي واحد فقط." },
    ritual: "names-full-bleed", layout: "full-bleed-names",
    motif: "foil-frame", nameStyle: "modern", seal: "square",
    groundTone: "dark",
    allocation: { ground: 70, support: 20, accent: 10 },
    motion: "still",
    theme: { bg: "#171310", surface: "#211B16", ink: "#F3EAD9",
      muted: "#D8C9AE", gold: "#D9B84A", goldDeep: "#E7C873",
      burgundy: "#A63A50" },
    moods: ["night", "minimal"], formalities: ["formal"],
    occasions: ["wedding", "company", "conference", "graduation"] },
  { id: "olive-manuscript", catalogueId: null,
    name: { en: "Olive Manuscript", ar: "مخطوطة الزيتون" },
    why: { en: "A hand-written column with sprigs in the margin, read slowly.",
      ar: "عمود مكتوب بخط اليد وأغصان في الهامش يقرأ على مهل." },
    ritual: "manuscript-unfold", layout: "manuscript-column",
    motif: "marginalia", nameStyle: "serif", seal: "round",
    groundTone: "light",
    allocation: { ground: 75, support: 20, accent: 5 },
    motion: "gentle",
    theme: { bg: "#EFF1E4", surface: "#F8F9F0", ink: "#2E3620",
      muted: "#4C5738", gold: "#8A8A3B", goldDeep: "#5F6128",
      burgundy: "#6D3A2D" },
    moods: ["garden", "cool"], formalities: ["relaxed"],
    occasions: ["katb-kitab", "wedding", "baby", "engagement"] },
  { id: "rosewood-salon", catalogueId: null,
    name: { en: "Rosewood Salon", ar: "صالون الورد" },
    why: { en: "A framed salon card in deep rosewood; script names, candle warmth.",
      ar: "بطاقة صالون مؤطرة بلون وردي عميق وأسماء بخط مزخرف دافئ." },
    ritual: "salon-card", layout: "framed-card", motif: "double-frame",
    nameStyle: "script", seal: "round", groundTone: "dark",
    allocation: { ground: 60, support: 30, accent: 10 },
    motion: "ceremonial",
    theme: { bg: "#2A1218", surface: "#3A1A22", ink: "#F7E9DC",
      muted: "#E3C9B8", gold: "#D9B84A", goldDeep: "#E7C873",
      burgundy: "#C46A7E" },
    moods: ["romantic", "warm", "night"], formalities: ["formal", "playful"],
    occasions: ["henna", "wedding", "birthday", "engagement"] },
];

export function shapeSignatureOf(p: {
  ritual: string; layout: string; motif: string;
  nameStyle: string; seal: string; groundTone: string;
}): string {
  return [p.ritual, p.layout, p.motif, p.nameStyle, p.seal,
    p.groundTone].join("|");
}
const signature = (p: Pattern) => shapeSignatureOf(p);

/** Axes that differ between two shapes (0–6). */
function shapeDistance(
  a: { ritual: string; layout: string; motif: string;
    nameStyle: string; seal: string; groundTone: string },
  b: typeof a,
): number {
  return (["ritual", "layout", "motif", "nameStyle", "seal",
    "groundTone"] as const).filter((k) => a[k] !== b[k]).length;
}

const AXIS_WORDS: Record<string, { en: string; ar: string }> = {
  ritual: { en: "a different opening moment", ar: "لحظة فتح مختلفة" },
  layout: { en: "a different layout", ar: "توزيع مختلف للصفحة" },
  motif: { en: "a different motif", ar: "زخرفة مختلفة" },
  nameStyle: { en: "your names set differently",
    ar: "أسماؤكما مكتوبة بشكل مختلف" },
  seal: { en: "a different seal shape", ar: "شكل ختم مختلف" },
  groundTone: { en: "light instead of dark, or the reverse",
    ar: "فاتح بدل داكن أو العكس" },
};

function toProposal(p: Pattern, current: Pattern | null): DesignProposal {
  const axes = current
    ? (Object.keys(AXIS_WORDS) as (keyof typeof AXIS_WORDS)[])
        .filter((k) => p[k as keyof Pattern] !== current[k as keyof Pattern])
    : Object.keys(AXIS_WORDS);
  return {
    patternId: p.id, catalogueId: p.catalogueId,
    name: p.name, whyItFits: p.why,
    whatChanges: {
      en: axes.map((k) => AXIS_WORDS[k].en),
      ar: axes.map((k) => AXIS_WORDS[k].ar),
    },
    ritual: p.ritual, layout: p.layout, motif: p.motif,
    nameStyle: p.nameStyle, seal: p.seal, groundTone: p.groundTone,
    shapeSignature: signature(p),
    tokens: {
      theme: { ...p.theme },
      accentText: eyebrowGold(p.theme),
      allocation: { ...p.allocation },
      archRadius: "999px 999px 24px 24px",
      typePairing: { ...TYPE },
      motion: p.motion, reducedMotion: "still",
    },
    distinctElement: "couple-names", nextStep: "open-then-reply",
    requiresHumanAction: true, autoApply: false,
    applyVia: "organizer-approval-settings",
  };
}

function score(p: Pattern, t: DesignTaste): number {
  let s = 0;
  if (t.mood && p.moods.includes(t.mood)) s += 4;
  if (t.formality && p.formalities.includes(t.formality)) s += 3;
  if (t.motif && p.motif === t.motif) s += 3;
  if (p.occasions.includes(t.occasion)) s += 2;
  return s;
}

/**
 * Rebuild one allowlisted pattern's proposal server-side, by id
 * only. The design API accepts a pattern id + confirm hash and
 * reconstructs the exact proposal here — a client-supplied
 * proposal object (theme, copy, shape) is never trusted, so the
 * hash the host confirmed can only ever bind to a pattern this
 * catalogue actually ships. Null for an unknown id.
 */
export function proposalForPattern(
  patternId: string,
  currentDesignId?: string | null,
): DesignProposal | null {
  const pattern = DESIGN_PATTERNS.find((p) => p.id === patternId);
  if (!pattern) return null;
  const current = DESIGN_PATTERNS.find(
    (p) => p.id === currentDesignId || p.catalogueId === currentDesignId,
  ) ?? null;
  return toProposal(pattern, current);
}

/**
 * 2–3 distinct alternatives to the disliked design, ranked by the
 * couple's stated taste. Deterministic: score, then pattern order.
 * A pick must differ from the current design and from every other
 * pick in at least 3 of 6 shape axes — a recolour can never pass.
 */
export function proposeDesigns(taste: DesignTaste): DesignProposal[] {
  const count = taste.count === 2 ? 2 : 3;
  const current = DESIGN_PATTERNS.find((p) =>
    p.id === taste.currentDesignId
    || p.catalogueId === taste.currentDesignId) ?? null;
  const ranked = DESIGN_PATTERNS
    .map((p, i) => ({ p, i, s: score(p, taste) }))
    .filter(({ p }) => p !== current)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map(({ p }) => p);
  const picked: Pattern[] = [];
  for (const p of ranked) {
    if (picked.length >= count) break;
    if (current && shapeDistance(p, current) < 3) continue;
    if (picked.some((q) => shapeDistance(p, q) < 3)) continue;
    const proposal = toProposal(p, current);
    if (!reviewDesignProposal(proposal, taste.currentDesignId).ok) {
      continue;
    }
    picked.push(p);
  }
  return picked.map((p) => toProposal(p, current));
}

const HEX = /^#[0-9A-Fa-f]{6}$/;
const ARABIC = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;
/** Guest copy never exposes price, lock or internal feature state. */
const FORBIDDEN_COPY =
  /(price|lock|register|qr|no hall|no seat|سعر|قفل|تسجيل)/i;
export const AA_TEXT = 4.5;

/** Self-review: a proposal that fails must not be shown or applied. */
export function reviewDesignProposal(
  proposal: DesignProposal,
  currentDesignId?: string | null,
): { ok: boolean; issues: string[] } {
  const issues: string[] = [];
  const current = DESIGN_PATTERNS.find((p) =>
    p.id === currentDesignId || p.catalogueId === currentDesignId);
  if (current && (proposal.patternId === current.id
    || proposal.catalogueId === current.catalogueId
      && current.catalogueId !== null)) {
    issues.push("DUPLICATE_OF_CURRENT");
  }
  if (current && shapeDistance(proposal, current) < 3) {
    issues.push("SAME_SHAPE_RECOLOUR");
  }
  if (proposal.shapeSignature !== shapeSignatureOf(proposal)) {
    issues.push("SIGNATURE_MISMATCH");
  }
  const { theme, accentText, allocation, typePairing } = proposal.tokens;
  for (const [k, v] of Object.entries({ ...theme, accentText })) {
    if (!HEX.test(v)) issues.push(`BAD_HEX:${k}`);
  }
  if (issues.some((i) => i.startsWith("BAD_HEX"))) {
    return { ok: false, issues };
  }
  const pairs: [string, string, string][] = [
    ["ink/bg", theme.ink, theme.bg],
    ["ink/surface", theme.ink, theme.surface],
    ["muted/bg", theme.muted, theme.bg],
    ["muted/surface", theme.muted, theme.surface],
    ["accent/bg", accentText, theme.bg],
    ["accent/surface", accentText, theme.surface],
  ];
  for (const [label, fg, bg] of pairs) {
    if (contrastRatio(fg, bg) < AA_TEXT) {
      issues.push(`LOW_CONTRAST:${label}`);
    }
  }
  if (allocation.ground + allocation.support + allocation.accent !== 100
    || allocation.accent > 10 || allocation.ground < 55) {
    issues.push("ALLOCATION_NOT_60_30_10");
  }
  if (!proposal.name.en.trim() || ARABIC.test(proposal.name.en)
    || ARABIC.test(proposal.whyItFits.en)) issues.push("EN_NOT_PURE");
  if (!proposal.name.ar.trim() || !ARABIC.test(proposal.name.ar)
    || LATIN.test(proposal.name.ar)
    || LATIN.test(proposal.whyItFits.ar)) issues.push("AR_NOT_PURE");
  const copy = [proposal.name.en, proposal.name.ar,
    proposal.whyItFits.en, proposal.whyItFits.ar,
    ...proposal.whatChanges.en, ...proposal.whatChanges.ar].join(" ");
  if (FORBIDDEN_COPY.test(copy)) issues.push("FORBIDDEN_COPY");
  if (typePairing.arabicLetterSpacing !== 0
    || typePairing.arabicUppercase !== false || !typePairing.rtl) {
    issues.push("ARABIC_TYPOGRAPHY_UNSAFE");
  }
  if (proposal.tokens.reducedMotion !== "still") {
    issues.push("NO_REDUCED_MOTION");
  }
  if (!proposal.requiresHumanAction || proposal.autoApply) {
    issues.push("NOT_APPROVAL_BOUND");
  }
  return { ok: issues.length === 0, issues };
}

/** Set review: the offered alternatives must differ from each other. */
export function reviewDesignSet(
  proposals: readonly DesignProposal[],
  currentDesignId?: string | null,
): { ok: boolean; issues: string[] } {
  const issues: string[] = [];
  if (proposals.length < 2 || proposals.length > 3) {
    issues.push("CHOICE_DIET");
  }
  proposals.forEach((p) => {
    issues.push(...reviewDesignProposal(p, currentDesignId).issues
      .map((i) => `${p.patternId}:${i}`));
  });
  for (let i = 0; i < proposals.length; i++) {
    for (let j = i + 1; j < proposals.length; j++) {
      if (shapeDistance(proposals[i], proposals[j]) < 3) {
        issues.push(`TOO_SIMILAR:${proposals[i].patternId}`
          + `/${proposals[j].patternId}`);
      }
    }
  }
  return { ok: issues.length === 0, issues };
}

/**
 * Optional model fallback contract: a model may only CHOOSE among
 * already-validated proposals by id. Free-form CSS, colours or new
 * pattern ids are refused — determinism disposes.
 */
export function sanitizeDesignChoice(
  raw: unknown, proposals: readonly DesignProposal[],
): DesignProposal | null {
  if (!raw || typeof raw !== "object") return null;
  const id = (raw as { patternId?: unknown }).patternId;
  if (typeof id !== "string") return null;
  return proposals.find((p) => p.patternId === id) ?? null;
}

/** Deterministic intent: "we don't like this design, another one?"
 *  The pattern lives in agent-catalog.ts with every other intent,
 *  so brain, plan and design studio can never disagree. */
export function isDesignIntent(text: string): boolean {
  return AGENT_INTENTS.design.test(text.trim());
}
