# Wedding-film music — licence proof

The three bundled tracks are **original compositions created for this
product** (Wave 4, W4-04, 2026-12-13). No third-party recording,
sample, or catalogue track is used, so there is no external licence
to honour, no attribution duty, and no Content-ID risk. The product
may use, copy, and distribute these files commercially without
restriction (own work, dedicated to the product).

| Track | File | SHA-256 |
|---|---|---|
| Golden Hour — soft piano arpeggio | `public/music/golden-hour.mp3` | `d50e4162f352d834b8bf4b5580c40c7d8385a9e829bf4930320c0c31b2fecc59` |
| First Dance — gentle waltz | `public/music/first-dance.mp3` | `37a5f5091600ff7dc1b219811eb5d2193ec06fffe8a304d574d014f4ec4dfd2e` |
| Evening Garden — calm pad + melody | `public/music/evening-garden.mp3` | `91c134b719edbd43919277ee41d464154e39d225f48d04a3f72ff3992ded3870` |

## How they were made (reproducible)

`scripts/generate-wedding-music.py` — generic diatonic chord
progressions with original arpeggiation/waltz/pad patterns,
synthesised with the Python standard library (sine partials with
exponential decay), encoded to 64 kbps mono MP3 with ffmpeg.
Regenerating produces equivalent tracks; hashes above pin the
shipped files.

## Rules that stay

- Music is served as static files and **never stored in the DB**
  (one song ≈ 14 photos of free-tier storage).
- Host music **upload is not built**: it waits for object storage
  plus an explicit rights confirmation and takedown path.
- Playback starts only from the guest's seal tap (the browser's
  required gesture); no autoplay, no streaming embeds.
