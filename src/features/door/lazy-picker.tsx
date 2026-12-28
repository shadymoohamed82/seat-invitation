"use client";

/**
 * Bundle margin (P1-F): the bare-door picker and the night door are
 * mutually exclusive — a door with an event never renders the
 * picker, so the picker must not ride the night door's first load
 * (148.8/150 gzip kB before this cut). React.lazy keeps the same
 * code split (the picker fetches its event list client-side, the
 * delayed skeleton shows while the chunk loads, never a blank
 * frame) while staying a plain React component the public barrel
 * renders anywhere — next/dynamic ssr:false never resolves
 * outside the Next runtime and broke the picker's behaviour tests.
 */
import { lazy, Suspense } from "react";
import { useLang } from "@/components/LanguageProvider";
import { DelayedLoading, SkeletonRows } from "@/components/shared/loading";

function PickerLoading() {
  const { dict } = useLang();
  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-8">
      <DelayedLoading>
        <SkeletonRows rows={3} label={dict.doorLoadingGuests} />
      </DelayedLoading>
    </main>
  );
}

const LazyDoorEventPicker = lazy(() =>
  import("./door-picker").then((m) => ({ default: m.DoorEventPicker })),
);

export function DoorEventPicker() {
  return (
    <Suspense fallback={<PickerLoading />}>
      <LazyDoorEventPicker />
    </Suspense>
  );
}
