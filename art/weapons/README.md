# Weapons (TASK-003)

Own-work models of princely hunting and parade weapons, released as **CC0-1.0**. Each model is
built in Blender by a Python script next to its `.blend`, so it can be rebuilt and reviewed; the
saved `.blend` can still be edited by hand (then say so in the licence record and stop re-running
the script, or port the change into it).

| Model | Script | Source | Game file |
| --- | --- | --- | --- |
| Hirschfänger (hunting hanger) | `hirschfaenger.py` | `hirschfaenger.blend` | `public/assets/models/weapons/hirschfaenger.glb` |

## Rebuild

Blender 5.2 or newer, headless (no add-ons, no autoexec):

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P art/weapons/hirschfaenger.py -- \
  --blend art/weapons/hirschfaenger.blend --glb <tmp>/hirschfaenger.raw.glb [--render <dir>]
pnpm assets:pack <tmp>/hirschfaenger.raw.glb public/assets/models/weapons/hirschfaenger.glb --tex 1024
npx tsx scripts/assets/inspect-glb.ts public/assets/models/weapons/hirschfaenger.glb
```

The script writes the `.blend` (textures packed), a raw GLB with WebP textures (the pack step keeps
them as they are, so `cwebp` is not needed) and, with `--render`, two PNG renders (side and three-quarter view).
Then update `bytes` in `src/assets/manifests/weapons.ts`. `tests/weapons.test.ts` checks the
budget: at most 3,000 triangles (4,000 for a weapon longer than 1.2 m, such as a spear or a rifle),
at most two materials, textures at most 1024 px, under 500 KB, real size in metres, the longest
axis along +Z, the origin inside the model.

Axes in the game file (glTF): metres, +Z along the blade to the tip, +Y the spine (the edge points
down), X across the flats, origin in the middle of the grip (where the hand holds it).

## Hirschfänger

**What it is (FAKT):**
- In the 18th century the Hirschfänger became more delicate and got a shorter blade. Its hilt, often
  cast in brass and gilded, followed the taste of the time. The shell guard and the quillons were
  small, and a knuckle guard was often missing. Source: Deutsches Historisches Museum, „Jagdwaffen
  aus der Sammlung des DHM“, chapter „Jagdschwerter und Hirschfänger“,
  <https://www.dhm.de/archiv/magazine/jagdwaffen/HTMLs/schwerter_hirschfaenger.html>.
- A Hirschfänger in the Bayerisches Nationalmuseum (inv. W 2732, L. 83 cm) has a curved blade, a
  stag-antler grip and a brass shell above the grip with a stag and a hind on it. Source:
  <https://www.bayerisches-nationalmuseum.de/en/collection/00050248>.
- Sizes of hunting swords of the period, from public-domain records of The Metropolitan Museum of
  Art (Open Access): German, possibly Munich, about 1740, length 74.9 cm, blade 59 cm
  (<https://www.metmuseum.org/art/collection/search/22914>); German, Dresden, about 1750, 73.7 cm
  (<https://www.metmuseum.org/art/collection/search/24797>); German, Saxony, about 1750, 68 cm
  (<https://www.metmuseum.org/art/collection/search/898964>); French, Paris, about 1730, 64.4 cm,
  blade 52.4 cm (<https://www.metmuseum.org/art/collection/search/22923>).

**The model (FIKTION):** an original piece in the spirit of a German court Hirschfänger of about
1760 to 1780, not a copy of a museum piece. 0.69 m long, blade 0.55 m: single-edged, slightly
curved, with a fuller and a clipped point; a blued and gilt etched field with a vine on the upper
blade; small gilt brass S-shaped quillons with acorn ends; a small scallop shell on the outer side;
a stag-antler grip with three gilt studs on each side; a gilt pommel cap.

**References (public domain, links only; no image is in the repository):**
- The Met records above (all marked public domain, Open Access).
- „Hirschfänger“, illustration from Wendelin Boeheim, *Handbuch der Waffenkunde*, Leipzig 1890,
  public domain: <https://commons.wikimedia.org/wiki/File:Hirschfaenger_01.jpg>.
