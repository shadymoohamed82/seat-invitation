/**
 * Natural-language taste → structured design taste (S3 step 3).
 *
 * Deterministic-first, zero model cost (low-cost criterion): the
 * host writes what the night should feel like — "luxury white
 * and gold, formal" / «فخم أبيض وذهبي ورسمي» — and a small
 * bilingual keyword table reads mood, formality and motif into
 * the same DesignTaste the pattern engine already ranks by.
 * Unknown words are not an error and never invent a taste: the
 * ranking falls back to occasion-only, and the three directions
 * are still genuinely distinct (proposeDesigns guarantees it).
 * The taste text itself is never stored — it is read once, here,
 * and only the structured result ranks patterns. A model may
 * later CHOOSE among validated directions (sanitizeDesignChoice);
 * it never replaces this parser's allowlist.
 */
import type {
  DesignMotif, DesignOccasion, DesignTaste, Formality, PaletteMood,
} from "../agent-design";
import type { StudioOccasion } from "./studio-draft";

const MOODS: readonly (readonly [PaletteMood, readonly string[]])[] = [
  ["garden", ["garden", "green", "botanical", "flowers", "floral",
    "حديقة", "أخضر", "اخضر", "ورد", "زهور", "نبات"]],
  ["night", ["night", "dark", "black", "midnight", "candlelit",
    "ليل", "ليلي", "داكن", "أسود", "اسود", "شموع"]],
  ["minimal", ["minimal", "simple", "quiet", "clean", "plain",
    "بسيط", "هادي", "هادئ", "نظيف", "خفيف"]],
  ["romantic", ["romantic", "rose", "blush", "soft",
    "رومانسي", "وردي", "ناعم"]],
  ["cool", ["cool", "blue", "silver",
    "أزرق", "ازرق", "فضي", "بارد"]],
  // Warm last: gold/ivory words are common and must not swallow
  // a stronger garden/night/minimal signal in the same sentence.
  ["warm", ["warm", "gold", "golden", "ivory", "white", "luxury",
    "luxurious", "champagne", "دافئ", "ذهبي", "ذهب", "عاجي",
    "أبيض", "ابيض", "فخم", "فاخر"]],
];

const FORMALITIES: readonly (readonly [Formality, readonly string[]])[] = [
  ["formal", ["formal", "elegant", "classic", "luxury", "luxurious",
    "رسمي", "أنيق", "انيق", "كلاسيكي", "فخم", "فاخر"]],
  ["playful", ["playful", "fun", "colourful", "colorful", "joyful",
    "مرح", "مبهج", "ملون"]],
  ["relaxed", ["relaxed", "casual", "calm", "cosy", "cozy",
    "مريح", "هادي", "هادئ", "بسيط"]],
];

const MOTIFS: readonly (readonly [DesignMotif, readonly string[]])[] = [
  ["botanical", ["botanical", "flowers", "floral", "sprigs",
    "ورد", "زهور", "أغصان", "اغصان"]],
  ["arch-window", ["window", "photo first", "نافذة"]],
  ["foil-frame", ["frame", "framed", "إطار", "اطار"]],
  ["arch", ["arch", "قوس", "مقوس"]],
  ["line", ["line", "hairline", "خط"]],
];

function firstMatch<T extends string>(
  text: string,
  table: readonly (readonly [T, readonly string[]])[],
): T | undefined {
  for (const [value, words] of table) {
    if (words.some((w) => text.includes(w))) return value;
  }
  return undefined;
}

/**
 * Read one taste sentence. Occasion is the event's own (launch
 * four); the sentence only steers mood/formality/motif. Pure:
 * same text, same taste, on server and client alike.
 */
export function parseDesignTaste(
  text: string,
  occasion: StudioOccasion,
): DesignTaste {
  const lower = text.toLowerCase().slice(0, 400);
  const taste: DesignTaste = {
    occasion: occasion as DesignOccasion,
    count: 3,
  };
  const mood = firstMatch(lower, MOODS);
  if (mood) taste.mood = mood;
  const formality = firstMatch(lower, FORMALITIES);
  if (formality) taste.formality = formality;
  const motif = firstMatch(lower, MOTIFS);
  if (motif) taste.motif = motif;
  taste.language = /[\u0600-\u06FF]/.test(text) ? "ar" : "en";
  return taste;
}
