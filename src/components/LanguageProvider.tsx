"use client";

/**
 * Language provider — English (primary) + Arabic, full RTL.
 *
 * The server layout renders <html lang dir> from the cookie, so the first
 * paint is already in the right direction. The toggle updates the cookie
 * and the document attributes immediately, then refreshes server data.
 *
 * S-16 (S3 split): the dictionaries no longer live in the client
 * bundle. Perf slice 2026-12-19: the active language's dict loads
 * through loadDict - its own cacheable static chunk, `use()`d here
 * so the first client render still matches the server HTML exactly
 * (no flash, no hydration mismatch), but the dict bytes no longer
 * ride inside every page's dynamic RSC payload (measured: 210,460 B
 * of the invitation HTML's 236,302 B, ~25 rps; the chunk is fetched
 * once and kept across pages/guests). The other language is
 * preloaded after first paint, so the toggle is a cache hit.
 * setLang waits for the chunk when the preload has not finished
 * yet rather than rendering untranslated - a toggle must never
 * flash the wrong language. initialDict remains as an explicit
 * override for tests that render the provider bare.
 */
import {
  createContext,
  use,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  parsePrefixedPublicPath,
  prefixedPublicPath,
} from "@/lib/shared/public-lang";
import {
  dicts,
  dirOf,
  LANG_COOKIE,
  loadDict,
  registerDict,
  type Dict,
  type Lang,
} from "@/lib/i18n-client";

interface LangContextValue {
  lang: Lang;
  dict: Dict;
  setLang: (lang: Lang) => void;
}

const LangContext = createContext<LangContextValue | null>(null);

export function useLang(): LangContextValue {
  const ctx = useContext(LangContext);
  if (ctx) return ctx;
  // S-16 FIX (bare renders): before the split the context carried a
  // real EN default, so step components rendered bare in tests
  // worked. The provider is always present in the app (layout.tsx),
  // but tests render steps bare — fall back to the REGISTERED
  // English dict (the server module registers both at import; the
  // provider registers its initialDict before any child renders, so
  // by render time the registry is populated). A render with nothing
  // registered at all is genuinely broken and still throws.
  const fallback = dicts.en ?? dicts.ar;
  if (!fallback) {
    throw new Error("useLang must be used inside <LanguageProvider>");
  }
  return { lang: "en", dict: fallback, setLang: () => {} };
}

export function LanguageProvider({
  initialLang,
  initialDict,
  children,
}: {
  initialLang: Lang;
  /** Test override only: the app layout passes nothing and the
   * active dict loads as a cacheable chunk via loadDict. */
  initialDict?: Dict;
  // Optional so React.createElement(Provider, props, ...children)
  // type-checks (LOAD's loading-phase2 tests render it that way);
  // the app always passes children.
  children?: ReactNode;
}) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  // `use()` may be conditional (React 19): with a test override in
  // hand there is nothing to load; without one, suspend until the
  // active language's chunk arrives - server-side this is a local
  // import, client-side Next preloads the chunk with the page.
  const loadedDict = initialDict ?? use(loadDict(initialLang));
  const [dict, setDict] = useState<Dict>(loadedDict);
  const router = useRouter();

  // Adopt a changed initialLang: after a toggle, router.refresh()
  // re-renders the layout with the new cookie language while this
  // provider stays mounted. Without reconciling, mount-time state
  // and the server-rendered language disagree (2026-12-20 crash).
  // Adjusting state during render is React's documented pattern
  // for prop-derived state; it re-renders before children paint.
  const [prevInitialLang, setPrevInitialLang] = useState<Lang>(initialLang);
  if (initialLang !== prevInitialLang) {
    setPrevInitialLang(initialLang);
    setLangState(initialLang);
    setDict(loadedDict);
  }

  // The count/plural helpers read dicts[lang] — register the active
  // language before any child renders (the provider renders before
  // its children, so this runs first). Idempotent: same object.
  registerDict(initialLang, loadedDict);

  const setLang = useCallback(
    (next: Lang) => {
      if (next === lang) return;
      // Transform6: on a prefixed public page the URL owns the
      // language — refreshing in place would re-render the same
      // language server-side and mix with the switched dict.
      // Navigate to the twin URL, query + hash preserved.
      const prefixed = parsePrefixedPublicPath(window.location.pathname);
      if (prefixed) {
        document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; SameSite=Lax`;
        router.push(
          (prefixedPublicPath(prefixed.path, next) ?? "/") +
            window.location.search +
            window.location.hash,
        );
        return;
      }
      // The other dict is preloaded after first paint (effect below),
      // so this is a cache hit in practice. If the preload has not
      // finished yet, wait for the chunk — never switch the state to
      // a language whose strings are not in hand.
      void loadDict(next).then((nextDict) => {
        setDict(nextDict);
        setLangState(next);
        document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; SameSite=Lax`;
        document.documentElement.lang = next;
        document.documentElement.dir = dirOf(next);
        router.refresh();
      });
    },
    [lang, router],
  );

  // Preload the other language after first paint, on idle — the
  // chunk (~20 kB) must never compete with the first load. The
  // toggle then switches without a fetch.
  useEffect(() => {
    const other: Lang = lang === "en" ? "ar" : "en";
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => {
        void loadDict(other);
      });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(() => {
      void loadDict(other);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [lang]);

  // Keep document attributes in sync if the server-rendered value changes.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
  }, [lang]);

  const value = useMemo(() => ({ lang, dict, setLang }), [lang, dict, setLang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function LanguageToggle() {
  const { lang, setLang, dict } = useLang();
  return (
    <button
      type="button"
      onClick={() => setLang(lang === "en" ? "ar" : "en")}
      className="shrink-0 whitespace-nowrap rounded-full border border-current min-h-11 px-4 py-2 text-xs font-semibold tracking-widest opacity-80 transition hover:opacity-100"
      // WCAG 2.5.3 Label in Name (axe gate 2026-12-22): the
      // accessible name must contain the visible "EN | عربي" so
      // voice-control users can speak what they see.
      aria-label={`EN | عربي — ${dict.switchLanguage}`}
    >
      {/* L-12(c): the toggle's chrome fades 200 ms on a language
          switch (keyed by lang so the fade replays). The page content
          itself is never delayed by this — it re-renders immediately;
          only the chrome softens. */}
      <span key={lang} className="lang-fade">
        EN | عربي
      </span>
    </button>
  );
}
