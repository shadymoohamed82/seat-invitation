# Photo pipeline — what happens to a couple photo

Judge-photo round, 2026-12-17; all-inputs slice A, 2026-12-17
(every image format). Shady asked: are couple/user photos
compressed, what actually happens, and what if people upload in
other formats — a big platform handles every case, calmly, never
silent breakage.

## The journey (today)

1. **Pick.** Every photo/logo input offers the same picker list
   (`PHOTO_ACCEPT` / `LOGO_ACCEPT`): JPEG, PNG, WebP, GIF, AVIF,
   BMP, TIFF, SVG, ICO, HEIC/HEIF (+ sequences), by MIME and by
   extension. Files up to 25 MB are accepted *before* compression
   — a modern phone photo is 3–8 MB, and the old 5 MB gate refused
   exactly the photos this pipeline exists to shrink.
2. **Sniff, don't trust.** The file's magic bytes decide the
   format (`src/lib/shared/image-format.ts`, pure and tested) —
   content wins over name and declared MIME. A PNG named `.jpg`,
   a `.jfif`, an uppercase `.TIFF`, a WhatsApp/Files share with no
   MIME at all: all open. A PDF named `.jpg` is refused calmly
   before any decoder runs.
3. **Bomb guard.** Header dimensions (PNG/GIF/BMP/WebP/ICO/JPEG
   SOF/TIFF IFD/AVIF-HEIC `ispe`) are read before decode: direct
   decode to 64 MP, scaled decode for real 200 MP phone photos,
   refusal above 300 MP / 65535 px edge — a decompression bomb
   never reaches a full-size canvas.
4. **Decode on the device** (`image-decode.ts`):
   `createImageBitmap` first (EXIF orientation honoured — all 8
   values, mirrored included — and animated formats keep their
   first frame deterministically), `HTMLImageElement` fallback
   for engines/formats the bitmap path rejects. SVG rasterizes
   through `<img>`, where script cannot execute and external
   resources cannot load; raw SVG is never stored as a photo.
5. **Downscale, never upscale:** longest edge capped at 1600 px
   (a retina phone hero needs ~1290; the rest is crop/focal
   headroom). Small photos keep their size. (SVG is the one
   exception: vector artwork rasterizes crisply at 1600 px.)
6. **Re-encode from pixels** — WebP first (~25–35% smaller than
   JPEG at equal quality), JPEG where the browser cannot encode
   WebP. Safari's `toBlob` cannot encode WebP and silently returns
   PNG, so the encoder verifies `blob.type` and falls back; a
   substituted format is never accepted. Transparent sources are
   drawn on white, not black. Whatever arrived, the stored photo
   is WebP/JPEG — the server contract (JPEG/PNG/WebP only,
   metadata stripped again in `photo-storage.ts`) never changes.
7. **Budget ladder** (couple photos: 180 KB each, max 7 + cover):
   quality is spent before pixels — 1600px q0.85 → 1600px q0.75 →
   1400px q0.75 → … → 640px q0.55. If no rung fits, the smallest
   result is kept and the server quota (6 MiB/event, 25 MiB/
   account) remains the hard, calmly-answered bound. The photo is
   never refused for being detailed.
8. **Privacy:** re-encoding from pixels strips EXIF/GPS on the
   device; the server strips JPEG/WebP metadata again as defence
   in depth. Guests never receive the couple's location metadata.
9. **Store:** DB data URL today (~120–250 KB per photo); the R2
   switch (`photo-storage.ts`, flag OFF) is owned by the maturity
   slice and untouched here.

Venue/hall photos use the same decode/encode at 1600px q0.82,
inside the server's 2 MB cap. Organizer logos accept the same
source formats (animated keeps its first frame, HEIC where the
browser decodes it), letterboxed to a transparent PNG under the
existing square/min-size/aspect gates; a clean SVG logo stays
vector, hardened below.

## Format matrix

| Source | Handling |
|---|---|
| JPEG (incl. `.jfif`, `image/pjpeg`, CMYK, grayscale) | Decode; CMYK/grayscale converted to sRGB by the decoder. EXIF orientation applied. |
| PNG / APNG | Decode; APNG keeps first frame. Transparency on white (photo) / kept (logo). |
| WebP (incl. animated) | Decode; animated keeps first frame. |
| GIF (incl. animated) | Decode; first frame kept — a photo slot is a still, animation is never stored. |
| AVIF / AVIS | Decode where the engine supports it (Chrome, Firefox, Safari 16+); otherwise calm refusal naming AVIF. Animated keeps first frame. |
| BMP | Decode (Chrome/Firefox/Safari). |
| TIFF / TIF | Decode where supported (Safari); elsewhere calm refusal naming TIFF with the export-as-JPG next step. |
| SVG | Photo: rasterized inertly via `<img>` at 1600 px, never stored raw; script-bearing SVG cannot execute there. Logo: stored as vector only when clean (no script/handlers/`javascript:`/foreignObject/external refs) and capped — enforced client AND server. |
| ICO | Decode (largest entry, ≤256 px, never upscaled). As a logo only a full 256 px entry passes the min-size gate. |
| HEIC / HEIF / HEICS / HEIFS | Decode where supported (Safari — where these files come from); elsewhere calm refusal naming HEIC/HEIF. No WASM decoder (see library accounting). |
| Empty / corrupt / truncated / wrong-content | Calm refusal naming the problem, before or at decode; never a crash, never silent. |
| No MIME / uppercase extension / wrong extension, right content | Sniff decides; opens. |
| Right extension, wrong content | Sniff refuses calmly. |
| Huge dimensions | Scaled decode (real 200 MP) or calm refusal (bomb headers), before any canvas. |
| RAW (DNG/CR2/CR3/NEF/ARW/…), PSD, XCF, AI, EPS, JPEG XL/2000, TGA, QOI | No browser decodes these. Calm refusal naming the format + "export as JPG or PNG first" — that IS the correct handling; a WASM RAW/PSD decoder is megabytes for an edge case. |
| `.svgz` (gzipped SVG) | Refused calmly as not-a-photo; export plain SVG or PNG. |

## Numbers (synthetic, honest bounds)

A generated 4032×3024 noise image (worst-case entropy — real
photos compress far better): original JPEG q90 = 4,507,563 bytes;
1600px JPEG q82 = 578,015; 1200px JPEG q82 = 306,958. Real couple
photos at 1600px typically land 120–250 KB and fit the 180 KB
budget at the first or second ladder rung.

## Library accounting

Checked 2026-12-17, study-never-copy, licences verified:
`browser-image-compression` (MIT) declined earlier (last release
2023, blob:-URL worker/CSP friction, `uzip` dependency).
`file-type` (MIT) is the canonical magic-byte detector but is
ESM-only, async, and detects 100+ formats we must refuse anyway;
the twelve image signatures are owned, tested code with zero
bundle cost. `heic2any` (MIT) declined again: ~340 KB gz of WASM
so Chrome can open HEIC, when Safari decodes natively and Chrome
now gets a calm refusal naming the format.

## Known limits / leftovers

- HEIC/TIFF/AVIF decode only where the browser supports them;
  elsewhere the refusal names the format and the next step, in
  English precisely and in Arabic via the existing dictionary
  sentences (no new dict keys — dicts at cap).
- Display P3 wide-gamut photos are converted to sRGB by canvas;
  slight saturation loss, standard for web upload.
- Dict wording leftovers (dicts at cap): `photoNotPhoto` /
  `profileLogoWrongType` still list only JPG/PNG/WebP(/SVG),
  `photoTooBig` / `profileLogoTooBig` still say 5 MB although
  both source caps are now 25 MB. English producer messages are
  precise; Arabic stays calm and in-language.
- A real TIFF renamed `.dng` is refused by name (DNG is a TIFF
  container no browser opens; the reverse rename is vanishingly
  rare). Content sniffing still wins for every decodable format.
