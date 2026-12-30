import type { ReactNode } from "react";

/**
 * Design42 S5 — one asset row on the account home. Calendar,
 * clients, team, repeat, templates and halls used to be stacked
 * serif cards below the occasions; now each is a hairline
 * disclosure row carrying its one true fact (next night, first
 * client, first hall…), opened only when wanted. Native
 * <details>: works server-rendered, no JS, legacy anchors
 * (#calendar #clients #team #repeat #my-halls #home-templates)
 * keep landing on the row. The same row is the one More
 * disclosure at the foot of the page.
 */
export default function HomeAssetRow({
  id,
  asset,
  title,
  fact,
  children,
}: {
  id?: string;
  asset: string;
  title: string;
  /** One true fact with its unit, or the next thing by name. */
  fact?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details
      id={id}
      data-home-asset={asset}
      className="group scroll-mt-8 border-t"
      style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold">{title}</span>
          {fact ? (
            <span className="chrome-ink-2 block truncate text-sm">{fact}</span>
          ) : null}
        </span>
        <span
          aria-hidden
          className="chrome-ink-2 motion-safe:transition-transform group-open:rotate-180"
        >
          ⌄
        </span>
      </summary>
      <div className="pb-6">{children}</div>
    </details>
  );
}
