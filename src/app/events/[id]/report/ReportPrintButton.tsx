"use client";

/** Print / save-as-PDF via the browser — no PDF library, no service. */
export default function ReportPrintButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="btn-primary rounded-full px-5 py-3 text-sm font-bold tracking-wide"
    >
      {label}
    </button>
  );
}
