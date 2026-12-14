# Imagery licences — persona photography

All four images are **own generated** imagery, created for this
project on 2026-12-14 with Muse's image generation, art-directed
per persona (empty rooms, no people, no text, no logos). They are
representative rooms — **never** a real venue, and must never be
captioned or presented as one. No third-party photograph, stock
library, hotlink or external URL is used; nothing is stored in the
database. Files are static (`public/imagery/`) and served through
`next/image` (AVIF/WebP, responsive `sizes`, hero priority, rest lazy).

| File | Persona | Prompt summary | Size (1600×900) | SHA-256 |
|---|---|---|---|---|
| weddings.jpg | Weddings | arched windows at dusk, ivory linen, burgundy/blush roses, taper candles, gold chairs | 126,302 B | 4aa120b04662bf1f242f213d95d19cc3b32bdd3f104aefc4b5dd34d8112974be |
| halls.jpg | Halls & Parties / hero | grand ballroom, chandeliers, amber arches, champagne-gold settings | 208,170 B | 3cec0ae1d3b5b0ab85753d48fa8623f0d3cfda994a505d0762e1e3e9ebe8c2d2 |
| conferences.jpg | Conferences | empty premium conference hall, warm stage, blank screen, slate/wood | 166,779 B | 90d3dcb4eef8c976418610567f3bdf59983f906acc03880c7fb8be6ca628d172 |
| companies.jpg | Companies | black + champagne-gold annual dinner ballroom at night, candlelight | 177,902 B | 60ae331d1012fe82e795e2b847ef75a96f5ebc76327a25ff1cc5c3ebf5e43d13 |

Performance budget (enforced in tests/design-lead-slice2.test.ts):
each file ≤ 220 KB, whole set ≤ 800 KB (actual total 679,153 B).
Graceful failure: the own-SVG Atmosphere art paints underneath
every photo, so a failed image leaves art, never a hole.
Rejected during research: image-search results were commercial
venue/planner photography with no usable licence — not used.
