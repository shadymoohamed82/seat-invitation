/**
 * Studio world picker — pure core (Design42, hall doc §3.5 S0).
 * Each launch occasion is chosen as its CLOSED OBJECT — wedding
 * arch + seal, engagement ribbon, birthday candles on their
 * tier, graduation folio + rosette — never four renamed cards.
 * Switching world changes ritual/palette/typography only; the
 * draft's names/date/place stand (repickStudioOccasion).
 */
import type { StudioOccasion } from "@/lib/shared/studio-draft";

export type WorldObjectKind = "arch-seal" | "ribbon" | "candles" | "folio";

const KIND: Record<StudioOccasion, WorldObjectKind> = {
  wedding: "arch-seal",
  engagement: "ribbon",
  birthday: "candles",
  graduation: "folio",
};

export function worldObjectKind(occasion: StudioOccasion): WorldObjectKind {
  return KIND[occasion];
}

/**
 * Seal initials from the host's own names, exactly as typed —
 * "Ahmed & Mariam" → "A·M", "أحمد ومريم" → "أ·م" (the Arabic
 * conjunction و attached to the second name is not an initial).
 * One name → one initial; nothing typed → "" (the seal stays a
 * plain wax disc until the names are theirs).
 */
export function sealInitials(name: string): string {
  const words = name
    .split(/[\s&+]+/)
    .map((w) => w.trim())
    .filter((w) => w !== "" && w.toLowerCase() !== "and" && w !== "و");
  if (words.length === 0) return "";
  const initial = (word: string, second: boolean): string => {
    const chars = [...word];
    // «ومريم»: و is "and", the name starts after it.
    if (second && chars[0] === "و" && chars.length >= 3) return chars[1];
    return chars[0].toUpperCase();
  };
  const first = initial(words[0], false);
  return words.length > 1 ? `${first}·${initial(words[1], true)}` : first;
}
