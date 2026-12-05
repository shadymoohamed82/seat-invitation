"use client";

/**
 * Language provider — English (primary) + Arabic, full RTL.
 *
 * The server layout renders <html lang dir> from the cookie, so the first
 * paint is already in the right direction. The toggle updates the cookie
 * and the document attributes immediately, then refreshes server data.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { dirOf, getDict, LANG_COOKIE, type Dict, type Lang } from "@/lib/i18n";

interface LangContextValue {
  lang: Lang;
  dict: Dict;
  setLang: (lang: Lang) => void;
}

const LangContext = createContext<LangContextValue>({
  lang: "en",
  dict: getDict("en"),
  setLang: () => {},
});

export function useLang(): LangContextValue {
  return useContext(LangContext);
}

export function LanguageProvider({
  initialLang,
  children,
}: {
  initialLang: Lang;
  children: ReactNode;
}) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const router = useRouter();

  const setLang = useCallback(
    (next: Lang) => {
      if (next === lang) return;
      setLangState(next);
      document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; SameSite=Lax`;
      document.documentElement.lang = next;
      document.documentElement.dir = dirOf(next);
      router.refresh();
    },
    [lang, router],
  );

  // Keep document attributes in sync if the server-rendered value changes.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
  }, [lang]);

  const value = useMemo(
    () => ({ lang, dict: getDict(lang), setLang }),
    [lang, setLang],
  );
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function LanguageToggle() {
  const { lang, setLang, dict } = useLang();
  return (
    <button
      type="button"
      onClick={() => setLang(lang === "en" ? "ar" : "en")}
      className="shrink-0 whitespace-nowrap rounded-full border border-current px-3 py-1 text-xs font-semibold tracking-widest opacity-80 transition hover:opacity-100"
      aria-label={dict.switchLanguage}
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
