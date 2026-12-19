import Link from "next/link";
import { Sparkles } from "lucide-react";
import { agentToolsEnabled } from "@/lib/agent-registry";
import type { Lang } from "@/lib/i18n-core";
import { agentCopy } from "./agent-copy";

/**
 * Dashboard entry point to the organizer assistant (/agent).
 * Self-gating: renders nothing while the deterministic core is
 * explicitly off, so wiring it into the organizer home can
 * never surface a dead door. Server component — the home page
 * only has to mount it with the reader's language.
 *
 * Sequential wiring note: the organizer home files belong to
 * another slice this round, so this card ships ready to mount
 * rather than editing home here (named leftover, not a silent
 * collision).
 */
export default function AgentEntryCard({ lang }: { lang: Lang }) {
  if (!agentToolsEnabled()) return null;
  const copy = agentCopy[lang];
  return (
    <section className="chrome-card p-5" aria-labelledby="agent-entry-title">
      <div className="flex items-center gap-3">
        <Sparkles aria-hidden className="h-5 w-5 shrink-0" />
        <h2 id="agent-entry-title" className="text-base font-bold">
          {copy.entryTitle}
        </h2>
      </div>
      <p className="mt-2 text-sm leading-relaxed chrome-ink-2">
        {copy.entryWhat}
      </p>
      <Link
        href="/prepared#waiting"
        className="chrome-btn-secondary mt-4 inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-bold"
      >
        {copy.entryAction}
      </Link>
    </section>
  );
}
