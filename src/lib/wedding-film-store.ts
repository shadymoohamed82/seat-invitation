/**
 * Retained shim (slice D1, feature boundaries): the film store
 * lives in src/features/wedding-film. This file is ONLY
 * re-exports from that feature's public index — nothing else
 * (scripts/check-feature-boundaries.mjs enforces the shape, R5).
 * Its caller is the events feature's duplicate.ts, which cannot
 * import the wedding-film index (R3: feature -> feature). Delete
 * when the checker gains an internal-module concept or duplicate
 * moves to a layer that may import both features.
 */
export { getWeddingFilm, saveWeddingFilm } from "@/features/wedding-film";
export type { SaveWeddingFilmResult } from "@/features/wedding-film";
