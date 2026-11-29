# Treasures (TASK-004)

Own-work models of surviving Karlsberg treasures, released as **CC0-1.0**. Each model is built in
Blender by a Python script next to its `.blend`, so it can be rebuilt and reviewed; the saved
`.blend` can still be edited by hand (then say so in the licence record and stop re-running the
script, or port the change into it). The models are original work after the museum pieces, not
scans; no museum photo is used.

| Model | Script | Source | Game file |
| --- | --- | --- | --- |
| Spazierstock (walking stick) of Duke Karl II. August | `spazierstock.py` | `spazierstock.blend` | `public/assets/models/treasures/spazierstock.glb` |

## Rebuild

Blender 5.2 or newer, headless (no add-ons, no autoexec):

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P art/treasures/spazierstock.py -- \
  --blend art/treasures/spazierstock.blend --glb <tmp>/spazierstock.raw.glb [--render <dir>]
pnpm assets:pack <tmp>/spazierstock.raw.glb public/assets/models/treasures/spazierstock.glb --tex 1024
npx tsx scripts/assets/inspect-glb.ts public/assets/models/treasures/spazierstock.glb
```

The script writes the `.blend` (textures packed, no UI), a raw GLB with WebP textures (the pack step
keeps them as they are) and, with `--render`, three PNG renders (the whole stick, its upper end, the
knob close up). Then update `bytes` in `src/assets/manifests/treasures.ts`.

**Budget** (the proposal in TASK-004, checked by `tests/treasures.test.ts`): a small object (the
walking stick, a pipe, a box) has at most 3,000 triangles, one material, WebP textures of at most
1024 px and stays under 500 KB. Real size in metres, no animation, no skin. The stove and frame
budgets of TASK-004 go into the test with the first such model.

**Axes** in the game file (glTF): metres, +Y up, origin at the base. The walking stick stands
upright with the knob at the top; its origin is in the middle of the knob, where the hand rests.

## Spazierstock

**What it is (FAKT):**
- **The piece:** a walking stick in the Munich Schatzkammer (Residenz München), no. 1130. German
  or Italian (?), about 1730; whale baleen, tortoiseshell, gold, mother-of-pearl; 90.2 cm long.
  The stick is a baleen drilled through at its upper end. The tortoiseshell knob has gold piqué
  work and inlaid ornaments and busts of gold and mother-of-pearl.
- **Its history:** a gift of Maria Amalia of Saxony to her husband, Duke Karl II. August of
  Pfalz-Zweibrücken. After his death in 1795 it went back to her, and she gave it as a keepsake to
  Count Kajetan von und zu Sandizell, the Bavarian royal high steward. Shortly before his death he
  gave it to King Maximilian II of Bavaria in 1863. The house treasure held nothing that recalled
  Karl August or his wife, so the king sent the stick to the Schatzkammer (decree of 13 August 1863).
- **Source:** „Raumbuch der Münchner Schatzkammer“ (Residenz München), room IX „Barock, Rokoko,
  Klassizismus“, no. 1130, pp. 267–268:
  <https://www.residenz-muenchen.de/deutsch/service/Raumbuch_Schatzkammer.pdf>.
- **Knob size for comparison:** the walking stick no. 1129 in the same room book (Paris (?), about
  1729; gold, emeralds, diamonds, cane) is 114 cm long; its gold knob is 6 cm high and 3 cm across
  (p. 267, same source). The room book gives no knob size for no. 1130.
- **Sticks of the period (Rijksmuseum, Amsterdam):** a thin stick (badine) of wood covered with
  tortoiseshell, about 1750–1775, is 91 cm long and 2 cm across, with a silver rim and a brass tip
  (BK-NM-12519); a tortoiseshell stick over wood with a gilt knob in relief has a metal tip
  (BK-KOG-621, 18th century, 110 cm). Records on the Commons file pages below.

**The model (FIKTION):** no free photo of the original is known, so the model follows the
room-book text.
- **The stick:** 0.902 m long. The baleen shaft is about 1.45 cm across at the top and 1.1 cm at
  the tip, near-black with fine lengthwise fibres.
- **The hole:** drilled through below the knob, with a small gold eyelet on each side.
- **The knob:** a turned tortoiseshell knob on a gold collar, together about 5.8 cm high, 2.9 cm across.
  Four oval gold-rimmed medallions with a mother-of-pearl bust in profile (no faces); gold piqué
  dots, gold bands and a festoon between them; a gold piqué rosette on the top.
- **The tip:** a brass ferrule (the room book names none; the Rijksmuseum sticks have metal tips).

**References (CC0, Rijksmuseum, on Wikimedia Commons; links only, no image is in the repository):**
- BK-NM-7544, tortoiseshell stick with a chased gilt copper knob, about 1700–1715:
  <https://commons.wikimedia.org/wiki/File:Wandelstok_van_schildpad_met_gedreven,_vergulde_koperen_knop,_BK-NM-7544.jpg>
- BK-KOG-621, wooden stick covered with tortoiseshell, gilt knob with mythological scenes in
  relief, metal tip, 18th century:
  <https://commons.wikimedia.org/wiki/File:Wandelstok_van_hout_waaromheen_schildpad_en_waarop_een_vergulde_knop,_versierd_met_mythologische_voorstellingen,_BK-KOG-621.jpg>
- BK-NM-12519, badine with a porcelain knob in a gilt rim, about 1750–1775:
  <https://commons.wikimedia.org/wiki/File:Dunne_stok_(badine)_van_hout_belijmd_met_schildpad_en_voorzien_van_een_knop_van_wit_porseleinen,_versierd_met_ornamentjes_van_bladgoud,_gezet_in_een_vergulde_rand,_BK-NM-12519.jpg>
