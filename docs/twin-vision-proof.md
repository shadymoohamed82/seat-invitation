# Twin / vision proof record

Market-readiness gaps round (AUDIT-2251 §3.4/§3.6). This record
states exactly what is proven about hall-twin fidelity and vision
reading, what is not, and the one step only a real photo can settle.
The harness is `tests/twin-vision-proof.test.ts`; every fixture in
it is **synthetic** (own-generated specs, hand-written fake-provider
vision layouts). No real photograph is read by the harness, and
nothing in this record claims real-photo accuracy.

## What is proven (deterministic, synthetic)

1. **The twin draws what was requested.** Across the synthetic spec
   matrix — round halls 1–30, long-table grids 1–8, round+long
   mixes, the bottom-horizontal long beside 9–16 rounds,
   square/oval/mixed-kind halls, dance-floor clearings at 9–12,
   head tables, VIP rounds — the drawn table count, seat total,
   unique in-bounds positions, reading-order labels and the
   `validateCustomLayout` gate all match the requested spec
   (clearing halls draw requested-minus-cleared, with the floor).
2. **Reset redraws the requested hall, not just the drawn one.**
   `spec → generateLayout → tablesToSpec(tables, storedFeatures) →
   generateLayout` is table-for-table and feature-for-feature
   identical across the same matrix. Before this round that was
   false in four ways, each now fixed with a fail-before test:
   - mixed round sizes (`tableGroups`, e.g. 6×8 + 4×10 = 88 seats)
     homogenised to the first size on Reset (80 seats) — seat loss
     with no warning. Now reconstructed as groups in reading order.
   - a head table redrew as an anonymous vertical long table at
     the side, and the grid shifted up. Now recognised (named,
     horizontal, front-centre) and restored as a head table; the
     Settings editor caller no longer strips
     `orient/displayName/scale/hPct/accessible` before Reset.
   - a **declined** dance floor came back on Reset whenever the
     centre was clear, because it was inferred from the tables.
     Stored venue features now decide; inference remains only for
     legacy venues with no stored features. Stage position,
     screen, auction area and entrance position round-trip the
     same way.
   - vision seat clamping could change a count silently (a
     22-chair long table clamped to 20 with no warning), and
     `parseVisionLayout` turned a missing/invalid model confidence
     into `"clear"` — the one value that suppresses the host's
     check-this warning. Clamps now report the count the model
     actually showed; any defaulted model field (kind, seats,
     position, confidence) downgrades the table to `"guessed"`
     with a note naming the assumption.
3. **Vision honesty downstream of the model.** With synthetic
   fake-provider layouts: zone order is honoured inside a column
   (front lands before back), labels run in reading order, every
   clamped count produces a named warning, partial/guessed
   confidence, could-not-show items and people-in-photo all reach
   the warnings list, and the suggestion's spec counts equal the
   drawn tables. Long-table count clamping to 8 was already proven
   (`tests/vision-count-clamp.test.ts`).
4. **Description assumptions are labelled.** An unnamed field is
   reported assumed, a named field understood, in English and
   Arabic (`parseVenueDescription` + `assumedFields`).

## What is NOT proven

- **Real-photo fidelity.** Whether the twin matches a real hall
  photo — table count, shapes, arrangement, stage/dance-floor
  placement as they appear in a photograph — is **not** proven by
  anything here. Synthetic layouts only prove the pipeline honours
  whatever the model reports; they say nothing about whether the
  model reports the room correctly. Vision is never faked: no
  fixture in this round imitates a model reading a real photo.
- **Absolute zone depth.** Vision placement is coarse by design:
  the nine zone words set the order inside a column, not an
  absolute row — a photo showing only back tables draws them
  stacked from the front of their column. The host corrects exact
  spots in the editor; the gate refuses overlaps.
- **Mixed long/square/oval sizes on Reset** redraw at the first
  size (the spec has `tableGroups` for rounds only). Pinned by a
  named test so the loss is visible, not hidden; fixing it needs
  a spec-shape decision.
- **Stage/entrance absence.** The generator always draws a stage
  and an entrance; a vision hall with neither gains both on Reset.
  The vision screen box (35–65) also redraws at the spec geometry
  (30–70). Both are cosmetic, named here rather than silently
  "fixed" by inventing spec fields.
- **VIP names** (`vipNames`) are parsed from descriptions but not
  drawn onto tables; they do not survive Reset.
- 3D first-frame/camera (D-HT3) and on-phone frame rate remain
  Shady's phone pass, unchanged by this round.

## The step still owed: Shady's hall photo

Real-photo proof needs one real input only Shady can supply: his
own hall photo (the 8-long-table room), run through the live
vision path, with the drawn twin compared side by side against
the photo — table count, columns, aisle, stage/screen presence —
and the warnings read as a host would read them. Until that pass
is recorded, launch copy must not claim photo-accurate twins; it
may claim a host-checked suggestion with every assumption and
clamp named, which is what the code now guarantees.
