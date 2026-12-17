"use client";

/**
 * Wedding extras (Wave 3 Slice 2, W3-02): everything available,
 * nothing forced — and honest about what is not built yet.
 * - Seat-pick approval is OFFERED (the dial above); instant stays
 *   the wedding default, companies/conferences unchanged.
 * - Name-list door is an explained opt-in, never the default.
 * - Family-first invitation wording: one tap fills the invite
 *   text, fully editable after; never auto-filled.
 * - Couple photos (≤7) and royalty-free music arrive with the
 *   invitation film (Wave 4): named here as coming, with the
 *   storage/licence rules stated — no upload button is faked.
 *   Host music upload waits for file storage + rights confirmation;
 *   music is never stored in the database.
 */
import type { Dict } from "@/lib/i18n-client";

export default function WeddingExtras({
  dict,
  gold,
  onUseFamilyWording,
}: {
  dict: Dict;
  gold: string;
  onUseFamilyWording: () => void;
}) {
  const coming = [
    { title: dict.weddingPhotosTitle, body: dict.weddingPhotosBody },
    { title: dict.weddingMusicTitle, body: dict.weddingMusicBody },
  ];
  return (
    <div className="mt-4 rounded-2xl border p-4" style={{ borderColor: `${gold}55` }}>
      <h3 className="font-serif text-lg font-semibold">{dict.weddingExtrasTitle}</h3>
      <p className="mt-2 text-sm opacity-80">{dict.weddingApprovalNote}</p>
      <p className="mt-2 text-sm opacity-80">{dict.weddingNameListNote}</p>
      <div className="mt-3">
        <p className="font-serif text-base italic">“{dict.weddingFamilyWording}”</p>
        <p className="mt-1 text-xs opacity-70">{dict.weddingFamilyHint}</p>
        <button
          type="button"
          onClick={onUseFamilyWording}
          className="pill-action mt-2 rounded-full border px-4 py-2 text-sm font-semibold"
          style={{ borderColor: `${gold}88` }}
        >
          {dict.weddingFamilyUse}
        </button>
      </div>
      <ul className="mt-4 space-y-3">
        {coming.map((item) => (
          <li key={item.title}>
            <p className="text-sm font-bold">
              {item.title}{" "}
              <span
                className="ms-1 rounded-full border px-2 py-0.5 text-xs font-semibold"
                style={{ borderColor: `${gold}88` }}
              >
                {dict.weddingComingSoon}
              </span>
            </p>
            <p className="mt-1 text-sm opacity-80">{item.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
