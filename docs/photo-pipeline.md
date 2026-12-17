# Photo pipeline — what happens to a couple photo

Judge-photo round, 2026-12-17. Shady asked: are couple/user photos
compressed, and what actually happens? Answer, with the fixes from
that round included.

## The journey (today, after the fix)

1. **Pick.** The editor accepts JPG/PNG/WebP and now HEIC/HEIF
   (the iPhone default). Files up to 25 MB are accepted *before*
   compression — a modern phone photo is 3–8 MB, and the old 5 MB
   gate refused exactly the photos this pipeline exists to shrink.
2. **Decode on the device** with `createImageBitmap(file,
   { imageOrientation: "from-image" })`, so EXIF portrait shots
   come out upright, not sideways.
3. **Downscale, never upscale:** longest edge capped at 1600 px
   (a retina phone hero needs ~1290; the rest is crop/focal
   headroom). Small photos keep their size.
4. **Re-encode from pixels** — WebP first (~25–35% smaller than
   JPEG at equal quality), JPEG where the browser cannot encode
   WebP. Safari's `toBlob` cannot encode WebP and silently returns
   PNG, so the encoder verifies `blob.type` and falls back; a
   substituted format is never accepted. Transparent PNGs are
   drawn on white, not black.
5. **Budget ladder** (couple photos: 180 KB each, max 7 + cover):
   quality is spent before pixels — 1600px q0.85 → 1600px q0.75 →
   1400px q0.75 → … → 640px q0.55. If no rung fits, the smallest
   result is kept and the server quota (6 MiB/event, 25 MiB/
   account) remains the hard, calmly-answered bound. The photo is
   never refused for being detailed.
6. **Privacy:** re-encoding from pixels strips EXIF/GPS on the
   device; the server strips JPEG/WebP metadata again
   (`src/lib/photo-storage.ts`) as defence in depth. Guests never
   receive the couple's location metadata.
7. **Store:** DB data URL today (~120–250 KB per photo); the R2
   switch (`photo-storage.ts`, flag OFF) is owned by the maturity
   slice and untouched here.

Venue/hall photos use the same decode/encode at 1600px q0.82
(was 1200px JPEG-only), inside the server's 2 MB cap.

## Numbers (synthetic, honest bounds)

A generated 4032×3024 noise image (worst-case entropy — real
photos compress far better): original JPEG q90 = 4,507,563 bytes;
1600px JPEG q82 = 578,015; 1200px JPEG q82 = 306,958. Real couple
photos at 1600px typically land 120–250 KB and fit the 180 KB
budget at the first or second ladder rung.

## Library accounting

`browser-image-compression` (MIT) was evaluated and declined:
last release 2023, Web Worker bootstrapped from a `blob:` URL
(CSP friction), `uzip` dependency for WebP. Our need is one
decode, one ladder, two encoders — owned code in
`src/lib/photo.ts` + pure decisions in
`src/lib/shared/photo-compress.ts` (behaviour-tested in
`tests/judge-photo-compress.test.ts`).

## Known limits / leftovers

- HEIC decodes only where the browser supports it (Safari yes,
  Chrome no) — Chrome fails calmly with the existing EN/AR
  "could not process" copy. A WASM HEIC decoder was declined
  (megabytes of download for an edge case).
- Display P3 wide-gamut photos are converted to sRGB by canvas;
  slight saturation loss, standard for web upload.
- i18n dict text `photoTooBig` still says "over 5 MB" — the new
  message maps to it for calm AR; dict wording is a named
  leftover (dicts at cap this round).
- File-picker `accept` lists outside settings (create flow,
  HallBuilder) still omit HEIC — validation accepts it, the
  picker just doesn't offer it there yet.
