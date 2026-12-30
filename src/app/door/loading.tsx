/**
 * Door loading shape (Detail30, Lane E S2-5): header, the scan card,
 * typed-code line and guest rows at the door shell's own widths
 * (max-w-xl px-4), copy-free. /checkin 308-redirects here, so this
 * shape covers that arrival too.
 */
const B = ({ className = "" }: { className?: string }) => (
  <div aria-hidden="true" className={`skeleton ${className}`} />
);
export default function Loading() {
  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-4" aria-busy="true">
      <div className="flex min-h-12 items-center gap-2">
        <div className="min-w-0 flex-1">
          <B className="h-6 w-56 max-w-full rounded-full" />
          <B className="mt-2 h-3 w-40 rounded-full" />
        </div>
        <B className="h-11 w-11 shrink-0 rounded-full" />
        <B className="h-11 w-20 shrink-0 rounded-full" />
      </div>
      <B className="mt-4 h-56 w-full rounded-[2rem]" />
      <B className="mx-auto mt-4 h-11 w-48 rounded-full" />
      <div className="mt-6 space-y-2">
        <B className="h-14 w-full rounded-2xl" />
        <B className="h-14 w-full rounded-2xl" />
        <B className="h-14 w-full rounded-2xl" />
      </div>
    </main>
  );
}
