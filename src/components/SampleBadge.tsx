"use client";

/**
 * The "Sample guest" badge (Living Demo, D-LD2).
 *
 * One shared badge for every surface that renders a sample guest
 * row — dashboard guests list, NonResponders, door + check-in
 * still-outside lists, check-in result cards, door search rows and
 * the door guest detail — so the label can never drift between
 * surfaces. Small and quiet on purpose (the creative direction:
 * "Keep the label boring and visible"): the existing muted pill
 * treatment — hairline gold border, inherited ink — the same shape
 * the group chip in GuestManager already uses. No new colour, no
 * new token pair: the text is the page's own ink on the row's own
 * background, which the existing pairs already cover in light and
 * dark.
 *
 * `className` is the leading margin in row context (the badge sits
 * after the name); centred cards pass "" so the badge sits truly
 * centred.
 */
import { useLang } from "@/components/LanguageProvider";

export default function SampleBadge({ className = "ms-2" }: { className?: string }) {
  const { dict } = useLang();
  return (
    <span
      className={`${className} inline-block rounded-full border px-2 py-0.5 text-xs`}
      style={{ borderColor: "#C9A22766" }}
    >
      {dict.sampleGuest}
    </span>
  );
}
