# AI image generation — diagnosis and honest state (2026-12-17)

Shady's complaint: the model does not produce images. Diagnosis
against base c675992 (code search over the whole repo):

## Root cause — there was no image path at all

- Zero hits for `responseModalities`, `imagen`, `flash-image`,
  `generateImage` or any image-generation code. The only
  `inlineData` in the repo is the *input* photo in
  `src/lib/shared/vision-gemini.ts`.
- Every Gemini call used the text/vision model
  (`gemini-3.5-flash-lite`) with `responseMimeType:
  application/json`, and every parser read only `parts[].text`.
  A text model cannot return an image, and an image part would
  have been silently dropped if one ever arrived.
- Image generation was on the killed-ideas list
  (`docs/leftovers-audit.md`, ai-engineer skill), so it was
  never built or wired into any screen. The persona imagery on
  the site is pre-generated files (`docs/imagery-licences.md`),
  not live model output.

So this was not a quota, flag or parsing bug in existing code —
the capability did not exist, and nothing told the host that.

## What this slice adds

- `src/features/ai/image-provider.ts` — dedicated image model
  `gemini-2.5-flash-image` (override `GEMINI_IMAGE_MODEL`),
  `responseModalities: ["IMAGE"]`, optional aspect ratio,
  `inlineData`/`inline_data` parsing with MIME + size
  validation, key in the `x-goog-api-key` header (never the
  URL). Typed failures: `NO_KEY`, `BAD_PROMPT`, `QUOTA`,
  `MODEL_UNAVAILABLE`, `SAFETY`, `NO_IMAGE` (text-only answer),
  `TIMEOUT`, `PROVIDER_ERROR`. No substitute/placeholder image
  is ever returned.
- `POST /api/ai/image` — host-only gate mirroring
  `/api/venues/vision` (signed-in account, or event host via
  `?eventId=` + "ai" action; anonymous/demo/deputy refused),
  rate-limited, budget-counted on success, returns the image
  for host confirmation; nothing is saved automatically.
- `src/components/GenerateArtwork.tsx` — describe → generate →
  preview → host taps "use". EN/AR copy keyed by the server's
  typed code. **Integration still needed:** mount it beside the
  photo field in the invitation editor (that surface is owned
  by another slice; this package deliberately does not touch
  editor files).
- `tests/ai/image-generation.test.ts` — request shape, parsing
  both spellings, and every failure mode above.

## The cost truth (decision for Shady)

`gemini-2.5-flash-image` has **no free API tier**: Google's
pricing is about **$0.039 per 1024px image**, and free-tier
projects are allocated image quota **limit 0**, which answers
429 `RESOURCE_EXHAUSTED`. Our current key is free-tier with no
billing linked (standing constant: no paid services assumed),
so live generation will answer `QUOTA` with copy that says
exactly that and points at the real alternatives — upload your
own photo, or keep the occasion picture.

To make generation actually produce images, one decision is
needed: link billing on the Google AI Studio project (then
each generated image costs ~4 cents, host-gated and
rate-limited here). No code change is needed after that; the
same path starts succeeding. Until Shady decides, the honest
fallback above is the behaviour — never a faked image.
