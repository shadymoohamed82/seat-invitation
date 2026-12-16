"use client";

/**
 * Host focal-point picker (slice B): tap or drag on the photo
 * itself, the crop follows live, guests honour the same point.
 * One quiet gold marker, no sliders, no jargon (Waheed: one
 * distinct element, calm tactile direct manipulation). Keyboard:
 * arrows nudge the point (Shift = bigger step), physical
 * directions — a photo never mirrors in Arabic.
 */
import { useRef } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import {
  focalFromPointer,
  focalObjectPosition,
  focalOf,
  isFocalCentred,
  nudgeFocal,
  type PhotoFocal,
} from "@/lib/shared/photo-focal";
import type { WeddingPhoto } from "@/lib/shared/wedding-film";

export default function PhotoFocalPicker({
  photo,
  aspectClass = "aspect-[4/5]",
  badge,
  onChange,
}: {
  photo: WeddingPhoto;
  aspectClass?: string;
  /** e.g. "Opening photo" on the cover (first) photo. */
  badge?: string;
  onChange: (focal: PhotoFocal) => void;
}) {
  const { dict } = useLang();
  const frameRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const { x, y } = focalOf(photo);

  const applyPointer = (clientX: number, clientY: number) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    onChange(focalFromPointer(rect, clientX, clientY));
  };

  return (
    <div>
      <div
        ref={frameRef}
        role="slider"
        tabIndex={0}
        aria-label={dict.photoFocalLabel}
        aria-valuetext={`${x}%, ${y}%`}
        data-focal-picker
        className={`relative w-full cursor-crosshair touch-none select-none overflow-hidden rounded-xl outline-offset-2 ${aspectClass}`}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          applyPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (dragging.current) applyPointer(e.clientX, e.clientY);
        }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerCancel={() => { dragging.current = false; }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 10 : 2;
          const moves: Record<string, [number, number]> = {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, -step],
            ArrowDown: [0, step],
          };
          const move = moves[e.key];
          if (!move) return;
          e.preventDefault();
          onChange(nudgeFocal(photo, move[0], move[1]));
        }}
      >
        <Image
          src={photo.dataUrl}
          alt=""
          width={288}
          height={360}
          unoptimized
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          style={{ objectPosition: focalObjectPosition(photo) }}
        />
        {/* The point itself: one gold ring, visible on any photo. */}
        <span
          aria-hidden
          data-focal-marker
          className="pointer-events-none absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-[0_0_0_2px_rgba(0,0,0,0.35)]"
          style={{
            left: `${x}%`,
            top: `${y}%`,
            borderColor: "var(--chrome-gold, #c9a24b)",
            background: "rgba(255,255,255,0.18)",
          }}
        >
          <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow" />
        </span>
        {badge && (
          <span className="pointer-events-none absolute start-2 top-2 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
            {badge}
          </span>
        )}
      </div>
      <p className="mt-1.5 text-[11px] leading-snug chrome-ink-3">{dict.photoFocalHint}</p>
      {!isFocalCentred(photo) && (
        <button
          type="button"
          className="min-h-11 text-xs font-semibold underline chrome-ink-2"
          onClick={() => onChange({ focalX: undefined, focalY: undefined })}
        >
          {dict.photoFocalReset}
        </button>
      )}
    </div>
  );
}
