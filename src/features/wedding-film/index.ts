/** Wedding film feature — public API (server-only store). Pure
 * rules live in @/lib/shared/wedding-film so client components can
 * use them without importing this barrel (1d lesson). */
export {
  getWeddingFilm,
  saveWeddingFilm,
  type SaveWeddingFilmResult,
} from "./store";
