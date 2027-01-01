"use client";

/**
 * Guest import section (feature-boundaries row 4D): paste / Excel upload
 * + parse trigger, extracted verbatim from GuestManager. State stays in
 * GuestManager; this section only renders and calls back. The file
 * input ref lived in GuestManager but was only used here, so it moved
 * with the section.
 */
import { useRef } from "react";
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice } from "@/components/ui";
import { translateKnownMessage } from "@/lib/i18n-client";
import { TriangleAlert } from "lucide-react";

export type GuestImportNotice = {
  title: string;
  reason?: string;
  action?: string;
};

export default function GuestImportSection({
  notice,
  onDismissNotice,
  fileName,
  skipped,
  text,
  onTextChange,
  onReview,
  onExcelFile,
  warnings,
}: {
  notice: GuestImportNotice | null;
  onDismissNotice: () => void;
  fileName: string | null;
  skipped: { name: string; reason: string }[];
  text: string;
  onTextChange: (value: string) => void;
  onReview: () => void;
  onExcelFile: (file: File | undefined) => void;
  warnings: string[];
}) {
  const { dict } = useLang();
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <>
      {/* Import */}
      <section className="mt-6 rounded-2xl border bg-[color-mix(in_srgb,var(--chrome-surface)_60%,transparent)] p-5" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
        <h2 className="text-base font-bold">{dict.pasteList}</h2>
        {notice && (
          <ErrorNotice
            title={notice.title}
            reason={notice.reason}
            action={notice.action}
            onDismiss={onDismissNotice}
          />
        )}
        {fileName && (
          <p className="mt-2 text-xs chrome-ink-2">
            {dict.file}: {fileName}
          </p>
        )}
        {skipped.length > 0 && (
          <div className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 p-4">
            <p className="text-sm font-semibold">
              {skipped.length} {skipped.length === 1 ? dict.skippedRowOne : dict.skippedRows}
            </p>
            <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
              {skipped.map((row, i) => (
                <li key={i}>
                  <span className="font-semibold">{row.name || "—"}</span> —{" "}
                  {translateKnownMessage(row.reason, dict)}
                </li>
              ))}
            </ul>
          </div>
        )}
        <label className="mt-4 block">
          <span className="sr-only">{dict.pasteList}</span>
          {/* The help text wraps in full (v1.2 — P1-2): it used to be cut
              off mid-sentence, so the host never saw the format. */}
          <span className="mt-1 block text-xs leading-relaxed chrome-ink-2">
            {dict.pasteHint}
          </span>
          <textarea
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            rows={6}
            dir="auto"
            placeholder={dict.pastePlaceholder}
            className="mt-2 w-full rounded-xl border bg-[var(--chrome-surface)] px-4 py-3"
            style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
          />
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onReview}
            className="btn-primary rounded-full px-5 py-2.5 text-sm font-bold"
          >
            {dict.parse}
          </button>
          {/* Paste is the way in; a file is the quiet alternative,
              not a second pill competing with Review. */}
          <button
            type="button"
            data-guest-upload-quiet
            onClick={() => fileRef.current?.click()}
            className="inline-flex min-h-11 items-center px-2 text-sm font-semibold underline underline-offset-4"
          >
            {dict.uploadExcel}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.xlsb,.ods,.csv,.tsv,.txt,.numbers,text/csv,text/tab-separated-values,text/plain"
            className="hidden"
            onChange={(e) => onExcelFile(e.target.files?.[0])}
          />
        </div>
        {warnings.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-amber-800">
            {warnings.map((w, i) => (
              <li key={i} className="flex items-start gap-1.5"><TriangleAlert aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{w}</span></li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
