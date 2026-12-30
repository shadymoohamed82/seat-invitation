/**
 * Guest invitation loading shape (Detail30, Lane E S2-5): the sealed
 * arch card the guest is about to meet — cover, seal, names, date,
 * tap pill — instead of the generic arch card. Copy-free (shell
 * language may be unknown); .skeleton stills under reduced motion.
 */
const B = ({ className = "" }: { className?: string }) => (
  <div aria-hidden="true" className={`skeleton ${className}`} />
);
export default function Loading() {
  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6" aria-busy="true">
      <div className="flex justify-end gap-2">
        <B className="h-11 w-11 rounded-full" />
        <B className="h-11 w-20 rounded-full" />
      </div>
      <div className="mx-auto mt-6 flex w-full max-w-md flex-col items-center overflow-hidden border px-6 pb-12" style={{ borderRadius: "999px 999px 18px 18px", borderColor: "var(--gold-hairline)" }}>
        <B className="-mx-6 h-52 w-[calc(100%+3rem)] shrink-0" />
        <B className="relative z-10 -mt-9 h-[4.5rem] w-[4.5rem] rotate-45 rounded-2xl" />
        <B className="mt-7 h-3 w-40 rounded-full" />
        <B className="mt-4 h-14 w-72 max-w-full rounded-2xl" />
        <B className="mt-5 h-4 w-48 rounded-full" />
        <B className="mt-6 h-12 w-56 max-w-full rounded-full" />
      </div>
    </main>
  );
}
