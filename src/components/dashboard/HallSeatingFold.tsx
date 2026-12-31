"use client";

/**
 * Rebuild38 — Today carries Needs-you and one primary; hall +
 * seating live behind this one fold, one tap away, never stacked.
 * Legacy hashes that target inside it (#vip, #dashboard-seating,
 * #place-hall, #hall) open it so old links land on visible work.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";

const OPEN_HASHES = new Set(["#vip", "#dashboard-seating", "#place-hall", "#hall", "#swap"]);

export default function HallSeatingFold({ children }: { children: ReactNode }) {
  const { dict } = useLang();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const openForHash = () => {
      if (OPEN_HASHES.has(window.location.hash)) setOpen(true);
    };
    openForHash();
    window.addEventListener("hashchange", openForHash);
    return () => window.removeEventListener("hashchange", openForHash);
  }, []);
  return (
    <details data-hall-seating-fold open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="chrome-border mt-6 border-t">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between py-2 text-sm font-bold [&::-webkit-details-marker]:hidden">
        {dict.hallSeatingFold}
        <span aria-hidden className="chrome-ink-2">⌄</span>
      </summary>
      {children}
    </details>
  );
}
