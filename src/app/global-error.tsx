"use client";

/**
 * Root-layout error boundary — the last resort. It replaces the
 * whole document, so it carries its own html/body and inline styles
 * (no stylesheet can be trusted at this point) and reads the language
 * cookie directly, rendering ONE language only. Same arch, same
 * cloud/night identity, same two ways out as error.tsx.
 */
import { useEffect, useState } from "react";

const COPY = {
  en: {
    brand: "Seat Invitation",
    title: "Something went wrong",
    body: "We couldn't complete that. Try again — if it keeps happening, refresh the page.",
    retry: "Try again",
    home: "Back to the home page",
  },
  ar: {
    brand: "دعوة المقعد",
    title: "حصلت مشكلة",
    body: "مقدرناش نكمّل اللي طلبته. حاول تاني — ولو اتكررت، حدّث الصفحة.",
    retry: "حاول تاني",
    home: "ارجع للصفحة الرئيسية",
  },
} as const;

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [lang, setLang] = useState<"en" | "ar">("en");
  // Dark-mode users must not crash onto a light page: read the same
  // stored theme next-themes writes (inline hexes are the token
  // values — no stylesheet can be trusted here, see header).
  const [dark, setDark] = useState(false);
  useEffect(() => {
    if (document.cookie.includes("seat-invitation-lang=ar")) setLang("ar");
    try {
      const stored = localStorage.getItem("theme");
      setDark(
        stored === "dark" ||
          (stored !== "light" &&
            window.matchMedia("(prefers-color-scheme: dark)").matches),
      );
    } catch {
      /* private mode — the light ground still renders */
    }
  }, []);
  const copy = COPY[lang];
  return (
    <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: dark ? "#0b1740" : "#eef6ff",
          fontFamily: "system-ui, sans-serif",
          padding: "1rem",
          boxSizing: "border-box",
        }}
      >
        <main
          role="alert"
          style={{
            maxWidth: "36rem",
            width: "100%",
            textAlign: "center",
            padding: "3rem 1.5rem",
            background: dark ? "#101d42" : "#ffffff",
            color: dark ? "#eef3ff" : "#06263f",
            border: dark ? "1px solid #263a75" : "1px solid #d4e2f2",
            borderRadius: "999px 999px 24px 24px",
            boxSizing: "border-box",
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: "0.6875rem",
              fontWeight: 600,
              letterSpacing: lang === "ar" ? 0 : "0.28em",
              textTransform: "uppercase",
              color: dark ? "#c8f542" : "#084a7a",
            }}
          >
            {copy.brand}
          </p>
          <h1 style={{ margin: "1rem 0 0", fontSize: "2.25rem", lineHeight: 1.15 }}>
            {copy.title}
          </h1>
          <p style={{ margin: "1rem auto 0", maxWidth: "24rem", fontSize: "0.875rem", lineHeight: 1.7, opacity: 0.92 }}>
            {copy.body}
          </p>
          <div style={{ marginTop: "2rem", display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={reset}
              style={{
                minHeight: "2.75rem",
                padding: "0.75rem 1.5rem",
                borderRadius: "999px",
                border: "1px solid #3f6212",
                background: "#c8f542",
                color: "#0a1a05",
                fontSize: "0.875rem",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {copy.retry}
            </button>
            <a
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                minHeight: "2.75rem",
                padding: "0.75rem 1.5rem",
                borderRadius: "999px",
                border: dark ? "1px solid #3d57a3" : "1px solid #a9c3de",
                color: dark ? "#eef3ff" : "#06263f",
                fontSize: "0.875rem",
                fontWeight: 700,
                textDecoration: "none",
                boxSizing: "border-box",
              }}
            >
              {copy.home}
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
