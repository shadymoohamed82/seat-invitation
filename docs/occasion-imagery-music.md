# Occasion imagery + music defaults — provenance

Decision (market2 slice B, 2026-12-15): **text-only package, no new
binaries.** Existing own-generated photography and existing bundled
music are reused only where they honestly fit the occasion; where no
honest photo exists, the opening image is own code-generated SVG art
(`src/components/design/Atmosphere.tsx`), named as art — never a
borrowed wedding ballroom dressed as a baby shower. Quality holds for
couple occasions; for birthday/graduation/baby the SVG world is calm
and persona-true but is **not photography** — that gap stays named
below, not faked.

Rules that stay: imagery is static files or code, **never stored in the DB**; music is only the bundled royalty-free tracks, never DB
bytes, never a host-supplied URL, playback only from the guest's
seal tap (no autoplay). Suggestions are offered to the host in
Settings and applied only on their tap — an existing event's design
or music never changes silently.

| Occasion | Opening imagery | Provenance / licence | Suggested design | Suggested music |
|---|---|---|---|---|
| wedding | `/imagery/weddings.jpg` | Own generated, docs/imagery-licences.md | Arch Ivory | Golden Hour |
| engagement | `/imagery/weddings.jpg` (arched dusk room fits a couple occasion) | Own generated, docs/imagery-licences.md | Garden Dusk | Golden Hour |
| katb-kitab | `/imagery/weddings.jpg` | Own generated, docs/imagery-licences.md | Arch Ivory | Evening Garden |
| henna | `/imagery/weddings.jpg` + henna Atmosphere palette/motif underneath | Own generated photo + own SVG code | Garden Dusk | First Dance |
| birthday | Own SVG Atmosphere (bunting arcs, amber) — no photo | This code; zero external imagery | Garden Dusk | First Dance |
| graduation | Own SVG Atmosphere (rising steps, slate/bronze) — no photo | This code; zero external imagery | Quiet Line | Golden Hour |
| baby-shower | Own SVG Atmosphere (soft moon, blush) — no photo | This code; zero external imagery | Garden Dusk | Evening Garden |

Music licence proof for all three tracks: docs/music-licences.md
(original compositions made for this product; no third-party
recording, sample or catalogue track; no attribution duty).

SVG fallback: the Atmosphere art paints underneath every photo, so a
failed image leaves art, never a hole; for SVG-only occasions the art
is the image itself.

## Named gap — real per-occasion photography

Birthday, graduation and baby-shower photography does not exist yet.
Closing it needs own-generated or commissioned images (empty room /
table detail, no people, no text, no logos, ≤220 KB each like the
existing set) delivered as **binaries via browser upload** — the
push-files path is UTF-8 text only. Until then the SVG worlds above
are the honest opening image, and no surface captions them as a
photograph or a real venue.
