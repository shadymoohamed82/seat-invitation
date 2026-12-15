# Imagery licences — persona + occasion photography

All ten images are **own generated** imagery, created for this
project with Muse's image generation, art-directed per persona
(empty room / table detail, no people, no hands, no text, no
logos, one focal point, calm negative space, 60-30-10 palette per
world). They are representative scenes — **never** a real venue,
and must never be captioned or presented as one. No third-party
photograph, stock library, hotlink or external URL is used;
nothing is stored in the database. Files are static
(`public/imagery/`) and served through `next/image` (AVIF/WebP,
responsive `sizes`, hero priority, rest lazy).

First set generated 2026-12-14 (persona doors). Occasion set
generated 2026-12-15 (market-gaps2 slice C) so every occasion
opens on its own world — no occasion borrows another persona's
room. Each occasion image was visually inspected before shipping:
no people, no hands, no text or writing, no signage, no logo.

| File | World | Prompt summary | Size (1600×900) | SHA-256 |
|---|---|---|---|---|
| weddings.jpg | Weddings | arched windows at dusk, ivory linen, burgundy/blush roses, taper candles, gold chairs | 126,302 B | 4aa120b04662bf1f242f213d95d19cc3b32bdd3f104aefc4b5dd34d8112974be |
| halls.jpg | Halls & Parties / hero | grand ballroom, chandeliers, amber arches, champagne-gold settings | 208,170 B | 3cec0ae1d3b5b0ab85753d48fa8623f0d3cfda994a505d0762e1e3e9ebe8c2d2 |
| conferences.jpg | Conferences | empty premium conference hall, warm stage, blank screen, slate/wood | 166,779 B | 90d3dcb4eef8c976418610567f3bdf59983f906acc03880c7fb8be6ca628d172 |
| companies.jpg | Companies | black + champagne-gold annual dinner ballroom at night, candlelight | 177,902 B | 60ae331d1012fe82e795e2b847ef75a96f5ebc76327a25ff1cc5c3ebf5e43d13 |
| engagement.jpg | Engagement | garden terrace at dusk, greenery arch, string lights, two chairs, rings + blush roses + taper candles on a round table | 173,809 B | 961c4d373bca8ee04581069dd8e52df35ceebcfc7f465bf72dab846d1cfcfc50 |
| katb-kitab.jpg | Katb kitab | ivory majlis, arched window daylight, open book with blank pages, two gold rings, white roses, brass lantern | 140,836 B | c67790617c1a0f004580dd1d0de78488cd82b0642a47b51f36a3a142d767bf7b |
| henna.jpg | Henna | brass tray with henna paste bowl + cone, marigolds and roses, candles, paisley cushions, lantern bokeh | 189,347 B | d434e7687be32ea4815db7f574de797b298b680e7678fe2ee91b145d51488b4c |
| birthday.jpg | Birthday | cream cake with slender gold candles, cream/terracotta balloons, fabric bunting, warm light | 99,232 B | 8d831feef95ba44cac80ca701bcf8d1a9436012aab1eba1833e1cf3f0adf6ae6 |
| graduation.jpg | Graduation | mortarboard + diploma scroll with bronze ribbon + laurel on a wooden table, arched windows, empty chairs | 120,919 B | 41c983e9da17e895df2c7904cfcdaf6e467dadb0f65944b6327d90f150b88d43 |
| baby-shower.jpg | Baby shower | knitted cream booties, crescent moon, blush roses, woven bassinet, cream balloons, soft daylight | 107,235 B | 7b51aabd87086ea8c8921ee37d6efb822cc9e8aff47c1b94b59a3d67f57f4743 |

Performance budget (enforced in tests/market-gaps2-imagery.test.ts):
each file ≤ 220 KB; the six occasion files ≤ 900 KB together
(actual 831,378 B); the whole ten-file set ≤ 1.6 MB (actual
1,510,531 B). A guest downloads only the one image their surface
shows, through `next/image` responsive variants — never the set.
Graceful failure: the own-SVG Atmosphere art paints underneath
every photo, so a failed image leaves art, never a hole.
Rejected during research: image-search results were commercial
venue/planner photography with no usable licence — not used.
