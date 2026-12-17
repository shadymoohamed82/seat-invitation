"use client";

/**
 * Generate invitation artwork with the image model (imagefix
 * slice, 2026-12-17) — one description, one button, the result
 * shown for the host to accept or discard. Nothing is saved or
 * sent automatically: `onUse` fires only on the host's tap.
 *
 * Honest states, never a fake image: the image model has no
 * free Gemini tier, so until billing is linked on the Google
 * project the server answers QUOTA and this panel says so
 * plainly, pointing at the real alternatives (own photo /
 * occasion picture). Copy is keyed by the server's typed code
 * so EN stays English and AR stays Arabic.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { fetchWithTimeout } from "@/components/ui";
import { csrfHeaders } from "@/lib/host-client";

const COPY = {
  en: {
    title: "Generate a picture",
    hint: "Describe the artwork for your invitation — a scene, colours, a mood. No words or names in the picture; your text sits on top.",
    placeholder: "Ivory arch with white roses and gold light at dusk",
    button: "Generate picture",
    busy: "Generating… this can take a minute",
    use: "Use this picture",
    again: "Generate another",
    errors: {
      QUOTA:
        "Image generation is not available on the free Gemini tier, so nothing was generated. Upload your own photo or keep the occasion picture instead.",
      NO_KEY:
        "Image generation is not set up on this deployment yet. Upload your own photo or keep the occasion picture instead.",
      IMAGE_HOST_REQUIRED: "Sign in to your account and try again.",
      SAFETY: "That description was refused. Describe the scene differently and try again.",
      NO_IMAGE: "The model answered with words, not a picture. Try describing the scene again.",
      TIMEOUT: "That took too long and nothing was generated. Try again, or upload your own photo.",
      generic: "Image generation failed and nothing was generated. Upload your own photo or keep the occasion picture.",
    } as Record<string, string>,
  },
  ar: {
    title: "ولّد صورة",
    hint: "اوصف الصورة اللي عايزها لدعوتك — مشهد وألوان وإحساس. من غير كلمات أو أسماء جوّه الصورة، كلامك بيتحط فوقها.",
    placeholder: "قوس عاجي وورد أبيض ونور دهبي وقت الغروب",
    button: "ولّد الصورة",
    busy: "بيولّد… ممكن تاخد دقيقة",
    use: "استخدم الصورة دي",
    again: "ولّد واحدة تانية",
    errors: {
      QUOTA:
        "توليد الصور مش متاح في باقة Gemini المجانية، فما اتولّدش حاجة. ارفع صورتك بنفسك أو خلي صورة المناسبة زي ما هي.",
      NO_KEY:
        "توليد الصور لسه مش مفعّل على الموقع ده. ارفع صورتك بنفسك أو خلي صورة المناسبة زي ما هي.",
      IMAGE_HOST_REQUIRED: "سجّل دخولك لحسابك وحاول تاني.",
      SAFETY: "الوصف ده اترفض. اوصف المشهد بطريقة تانية وحاول تاني.",
      NO_IMAGE: "الموديل رد بكلام مش بصورة. حاول توصف المشهد تاني.",
      TIMEOUT: "الموضوع طول وما اتولّدش حاجة. حاول تاني، أو ارفع صورتك بنفسك.",
      generic: "توليد الصورة فشل وما اتولّدش حاجة. ارفع صورتك بنفسك أو خلي صورة المناسبة زي ما هي.",
    } as Record<string, string>,
  },
} as const;

export default function GenerateArtwork({
  eventId,
  onUse,
}: {
  /** Event context when editing an existing event; omit in creation. */
  eventId?: string;
  /** Host tapped "use" — receives a data URL for the photo field. */
  onUse: (dataUrl: string) => void;
}) {
  const { lang } = useLang();
  const copy = COPY[lang === "ar" ? "ar" : "en"];
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const url = eventId
        ? `/api/ai/image?eventId=${encodeURIComponent(eventId)}`
        : "/api/ai/image";
      const res = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: { ...csrfHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: prompt.trim(), aspect: "4:3" }),
        },
        75_000,
      );
      const data = (await res.json().catch(() => ({}))) as {
        image?: { dataUrl?: string };
        code?: string;
      };
      if (res.ok && data.image?.dataUrl) {
        setImage(data.image.dataUrl);
      } else {
        setImage(null);
        setError(copy.errors[data.code ?? ""] ?? copy.errors.generic);
      }
    } catch {
      setImage(null);
      setError(copy.errors.TIMEOUT);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border p-5">
      <h3 className="text-sm font-semibold">{copy.title}</h3>
      <p className="mt-1 text-sm opacity-70">{copy.hint}</p>
      <textarea
        className="mt-3 w-full rounded-xl border bg-white px-4 py-3 text-sm"
        rows={2}
        maxLength={1000}
        value={prompt}
        placeholder={copy.placeholder}
        onChange={(e) => setPrompt(e.target.value)}
      />
      <button
        type="button"
        className="mt-3 rounded-xl border px-4 py-2 text-sm font-semibold disabled:opacity-50"
        disabled={busy || !prompt.trim()}
        onClick={generate}
      >
        {busy ? copy.busy : image ? copy.again : copy.button}
      </button>
      {error ? (
        <p role="alert" className="mt-3 text-sm">
          {error}
        </p>
      ) : null}
      {image ? (
        <figure className="mt-4">
          {/* Generated data URL preview; host confirms before use. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="" className="w-full rounded-xl" />
          <button
            type="button"
            className="mt-3 rounded-xl border px-4 py-2 text-sm font-semibold"
            onClick={() => onUse(image)}
          >
            {copy.use}
          </button>
        </figure>
      ) : null}
    </section>
  );
}
