---
id: TASK-004
aliases:
- TASK-004
title: '3D models: surviving Karlsberg treasures'
slug: 3d-models-surviving-karlsberg-treasures
status: todo
priority: 3
owner: ''
projects: []
customers: []
tags:
- feature
- community
- 3d
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-23
updated: 2026-11-29
---

# 3D models: surviving Karlsberg treasures

> **Running collection task.** It stays open until the owner closes it. Each contributor picks
> **one** object (or the gallery set), models it in Blender, opens a PR, and adds a line to
> "Models so far" below. Don't move it to `done` yourself; leave it in `todo`.

## Description

Duke Karl II. August filled the Karlsberg with treasures. Some were saved before the castle was
destroyed in 1793 and are in Munich today. This task collects 3D models of those pieces for the game.

**Historical facts below are per owner notes — verify before using in lore/codex.** Every fact used
in the game needs a source (`CONTRIBUTING.md`, "Facts and fiction").

### Model candidates (pick one)

- **Prunk-Spazierstock** (ornate walking stick with a precious decorated knob).
  Residenz München, Schatzkammer. *Per owner notes — verify before using in lore/codex.*
- **Öfen / Kandelaber von Hebe und Ceres** (two monumental neoclassical sculpture-stoves from the
  castle's former dining hall). Residenz München, state rooms. One stove per PR is fine.
  *Per owner notes — verify before using in lore/codex.*
- **Pfeifenköpfe und Tabakdosen** (pipe bowls and snuff / tobacco boxes in Meissen porcelain, gold
  and meerschaum; the owner's notes speak of a collection of 1,500+ pieces). Residenz / Bayerisches
  Nationalmuseum. A small set of 3–6 pieces per PR. *Per owner notes — verify before using in lore/codex.*

### Separate item: gallery-room set (Karlsberger Gemäldesammlung)

Per owner notes (verify before using in lore/codex): the Duke's own gallery on the Karlsberg held
2,000+ paintings (Rembrandt, Rubens, van Dyck) and formed the core of today's Alte Pinakothek.

- Make a set of **ornate picture frames** (3–4 sizes / styles, modular, one shared material).
- Pair them with **public-domain painting images** (Wikimedia Commons PD files or museum PD scans),
  each credited with title, painter, year, holding museum and source URL. Only paintings that were
  plausibly in the collection; say in the PR why.
- Images go through `pnpm assets:tex <in.jpg> public/assets/textures/gallery/<name>.webp --size 1024`.
- Existing CC0 frames to look at first: `public/assets/models/architecture/fancy_picture_frame_01.glb`, `_02.glb`.

Reference images: public-domain or CC0 only (e.g. Wikimedia Commons PD/CC0 files); list them in
the PR. Models are original work in the spirit of the object, not scans. Museums are named, not
linked (URLs not checked).

## Pipeline and conventions (same as TASK-003)

- **Rules:** `CONTRIBUTING.md` and `docs/ART-DIRECTION.md` §8 "Assets". Look: stylized modern game
  look (`docs/ART-DIRECTION.md` top), readable shapes, no photoreal scan detail.
- **Blender:** see `scripts/chars/README.md` (Blender 5.3.0). Hand modelling is fine.
- **Export and pack:** `pnpm assets:pack <raw.glb> public/assets/models/treasures/<name>.glb --tex 1024`
  (`scripts/assets/pack-gltf.ts`), check with `npx tsx scripts/assets/inspect-glb.ts <file.glb>`.
  The `treasures/` folder is new; the first PR creates it.
- **Source file (proposal):** `art/treasures/<name>.blend`, packed textures, no external or personal paths, under ~10 MB.
- **Manifest:** a new `src/assets/manifests/treasures.ts`, same shape as `src/assets/manifests/architecture.ts`.
- **Credits:** a record in `public/assets/LICENSES.json`; `tests/assets.test.ts` must pass.
  - **Sources:** own models are allowed since the first TASK-003 PR: the record's `source` is your
    `.blend` on GitHub (`OWN_WORK_SOURCE` in `src/assets/types.ts`, example `art/weapons/README.md`).
    Wikimedia / museum PD images are not on `ALLOWED_SOURCES` yet, so the first PR that uses one
    must add the source, with the owner's OK.
- **Budget (proposal, nothing official yet):**
  - small objects (walking stick, a pipe, a box): ≤ 3,000 triangles, one material, one 1024 px texture set, GLB < 500 KB;
  - a stove: ≤ 12,000 triangles, ≤ 2 materials, one 1024 px set (2048 only with the owner's OK), GLB < 1.5 MB;
  - a frame: ≤ 1,500 triangles each, frames share one material; each painting texture ≤ 1024 px WebP.
  Real-world scale in metres, +Y up, origin at the base (or the grip for the stick), no animation.

## Where it could appear in the game (optional ideas, not part of this task)

- Castle rooms (`src/systems/interiors/`, `props.ts`, `festsaal.ts`), a reconstructed dining hall
  with the two stoves, and a gallery room with the frames.
- A codex entry per object (`scripts/content-build/codex.mjs`, generated into `content/packs/codex.pack.json`;
  sourced facts, invented parts labelled FIKTION).
- Collectibles or quest items in the action-RPG style (collect quests from a quest giver, no quizzes),
  e.g. the Duke's lost walking stick as a quest item (`src/rpg/items.ts`, `content/quests/`), or
  pipe bowls as a collection (`COLLECTIONS` in `src/rpg/items.ts`). German names and texts.

## Acceptance Criteria (per model / per PR)
- [ ] One object (or one gallery set), original model; references PD/CC0 and listed in the PR
- [ ] `.blend` source committed (proposed `art/treasures/<name>.blend`)
- [ ] Packed GLB in `public/assets/models/treasures/<name>.glb` via `pnpm assets:pack` (painting textures in `public/assets/textures/gallery/`)
- [ ] Within the budget above (paste the `inspect-glb.ts` output in the PR)
- [ ] Record(s) in `public/assets/LICENSES.json` (every painting credited) and an entry in `src/assets/manifests/treasures.ts`; `pnpm test` passes
- [ ] Screenshot of the model in the PR (Blender render or in the game)
- [ ] Conventional Commit / PR title, e.g. `feat(content): add the Hebe stove model`
- [ ] A line added to "Models so far" below

## Plan: kniest94 - Claude Opus 5.5
_Status: approved 2026-11-29_

**Object:** the **Spazierstock** (walking stick) of Duke Karl II. August, Munich Schatzkammer no. 1130.
- **From the catalogue (FAKT):** German or Italian (?), about 1730; 90.2 cm long. The shaft is a whale baleen, drilled at the top end. The knob is tortoiseshell with gold piqué work and inlaid ornaments and busts of gold and mother-of-pearl.
- **History (FAKT):** a gift of his wife Maria Amalia of Saxony. After his death in 1795 it went back to her, then to Count Kajetan von Sandizell, who gave it to King Maximilian II in 1863. The king sent it to the Schatzkammer (decree of 13 August 1863), because the house treasure held nothing that recalled Karl August or his wife.
- **Source:** „Raumbuch der Münchner Schatzkammer“, room IX, no. 1130 (pp. 267–268), <https://www.residenz-muenchen.de/deutsch/service/Raumbuch_Schatzkammer.pdf>. The owner's note („Prunk-Spazierstock“, Residenz München, Schatzkammer) is confirmed.
- **What is FIKTION:** there is no free photo of the original, so the model follows the catalogue text. The knob's shape, the ornament layout, the busts as small medallions, the eyelets in the hole and a brass ferrule are FIKTION, after CC0 sticks of the period in the Rijksmuseum.

**Approach:** the same way as the Hirschfänger (TASK-003). A Python script builds the model headless in Blender (`art/treasures/spazierstock.py`), so it can be rebuilt and reviewed; the saved `.blend` can still be edited by hand.
- **One material, one texture set at 1024 px:** base colour (baleen, mottled tortoiseshell, gold piqué, mother-of-pearl, brass), plus metallic / roughness (gold and brass at metalness about 0.75, as in TASK-003).
- **The texture atlas:** most texels go to the knob; the long shaft gets a narrow strip.
- **Sizes:** the knob about 6 cm high and 3.2 cm across (FIKTION; for comparison, the gold knob of no. 1129 in the same room book is 6 cm × 3 cm). The shaft about 1.5 cm across at the top, 1.1 cm at the tip.
- **Axes (as the task asks):** metres, +Y up along the shaft with the knob at the top, the shaft axis at X = Z = 0, the origin in the middle of the knob (the grip, where the hand rests).
- **The game file:** `pnpm assets:pack` writes it into the new `public/assets/models/treasures/` folder, with a new manifest `src/assets/manifests/treasures.ts` (no eras: never fetched until something places it). Nothing in the game uses it yet; the task's ideas (a castle room, a codex entry, the Duke's lost walking stick as a quest item) stay follow-ups.

**Files to touch:**
- `art/treasures/spazierstock.py` (new): the Blender build script (geometry, UVs, texture, material, export, renders).
- `art/treasures/spazierstock.blend` (new): the saved source, packed textures, no UI and no local paths.
- `art/treasures/README.md` (new): how to rebuild, the budget and axes, the sourced facts, the references (links only).
- `public/assets/models/treasures/spazierstock.glb` (new): the packed model.
- `src/assets/manifests/treasures.ts` (new): `treasures.spazierstock`, kind `model`, area `interiors`, no eras.
- `public/assets/LICENSES.json`: the own-work record `karlsberg-quest.spazierstock` (CC0-1.0, author kniest94, source the `.blend` on GitHub, German name with FIKTION).
- `tests/treasures.test.ts` (new): every treasures model stays in the TASK-004 budget.
- `tests/glb-fixture.ts` (new) and `tests/weapons.test.ts`: the GLB reader and triangle count, shared by both budget tests.
- `docs/ART-DIRECTION.md` §8 and `CONTRIBUTING.md`: the second track `art/treasures/`.
- `docs/PRD.md`: changelog row.
- this task file: plan, progress, „Models so far“, and the facts checked so far for the candidates (the stick; the Hebe and Ceres pieces).

**Steps:**
- [x] 1. Facts and references in `art/treasures/README.md`:
  - the room-book entry no. 1130 (size, materials, history), and no. 1129 for the knob size;
  - CC0 Rijksmuseum sticks on Wikimedia Commons, licence checked per file, links only: BK-NM-7544 (tortoiseshell with a gilt knob, about 1700–1715), BK-KOG-621 (tortoiseshell over wood, gilt knob with reliefs, metal tip, 18th century), BK-NM-12519 (a badine with a porcelain knob in a gilt rim, about 1750–1775).
- [x] 2. The Blender script:
  - the parts: a baleen shaft, tapered and slightly irregular, with the drilled hole and gold eyelets; a lathe-turned tortoiseshell knob with a gold collar and cap; piqué dots and gold strips; mother-of-pearl bust medallions in gold rims; a brass ferrule;
  - the UV atlas, the painted texture set and one material;
  - output: the `.blend` (via `bpy.data.libraries.write`), a raw GLB with WebP textures, and Eevee renders (the whole stick, the knob close up).
- [x] 3. Pack to `public/assets/models/treasures/spazierstock.glb`, check `inspect-glb.ts` against the budget.
- [x] 4. The manifest `treasures.ts` and the licence record.
- [x] 5. Tests:
  - `tests/treasures.test.ts`: the small-object budget from this task, real size, +Y up with the stick's knob at the top, the origin inside, no animation or skin;
  - the GLB reading moves to `tests/glb-fixture.ts`, which `tests/weapons.test.ts` uses too.
- [x] 6. Look check: the Blender renders, and the model in the game on the real GPU (placed from the console, 1789 daylight), with screenshots.
- [x] 7. Docs:
  - `art/treasures/README.md`, `docs/ART-DIRECTION.md` §8, `CONTRIBUTING.md`, the `docs/PRD.md` changelog;
  - in this task, the facts checked so far. The stick is no. 1130. Hebe and Ceres survive as former stove crowns: bronze figures, partly gilt, designed by Johann Christian von Mannlich, Paris, about 1785, in room 100 of the Residenzmuseum. Their room-book entry does not name the Karlsberg.
- [x] 8. Gates and commit: `pnpm typecheck`, `pnpm test`, `pnpm validate`, `pnpm build`; e2e `art`.

**Test plan:**
- `pnpm exec vitest run tests/assets.test.ts tests/treasures.test.ts tests/weapons.test.ts`. The treasures test reads each treasures GLB and checks:
  - under 500 KB, at most 3,000 triangles, one material;
  - WebP textures at most 1024 px;
  - real size;
  - for the stick: the longest axis is Y, the knob is at the top, the origin is inside;
  - no animation and no skin.
- `npx tsx scripts/assets/inspect-glb.ts public/assets/models/treasures/spazierstock.glb`, with the output in the PR.
- e2e: `pnpm build && pnpm exec playwright test e2e/art.spec.ts --workers=1`. „Lizenzen & Quellen“ should list the new record. The `?q=high` test also times out on untouched `main` on this machine, so CI is the reference there.
- By hand:
  - run `pnpm dev`, open `http://localhost:5280/?debug&nosave&fresh&notitle&era=1789`;
  - run `kq.spawnAsset('treasures.spazierstock', …)` and lift it into view;
  - take screenshots of the whole stick and of the knob up close.
- Before screenshots: none, the model is new.

**Risks:**
- **No free photo of the original:** the knob is FIKTION after the catalogue text. The README and the PR say so.
- **The thin stick (0.9 m by 1.5 cm)** can flicker or vanish at a distance, and the busts are only a few texels across. Check it in the game, not only in Blender; the busts become simple medallions, with no faces.
- **Tortoiseshell is translucent.** The single opaque material fakes that in the texture.
- **Blender version:** 5.2.1 on this machine; `scripts/chars/README.md` names 5.3.0 (as in TASK-003).

**Open questions:**
- **Object:** the walking stick (recommended), a Hebe or Ceres stove crown, pipe bowls, or the gallery frames?
- **Cord:** the catalogue names no cord or tassel through the hole. Leave it out (recommended), or add one as FIKTION?
- **Origin:** in the middle of the knob (recommended; the task says „the grip“), or at the tip, so the stick stands on the floor?

## Progress: kniest94 - Claude Opus 5.5

- Branch: `feat/task-004-spazierstock`
- 2026-11-29: plan approved with the defaults (the walking stick, no cord, the origin in the middle of the knob).
- 2026-11-29: step 1 done - facts and references in `art/treasures/README.md`: the room-book entry no. 1130 (about 1730, baleen, tortoiseshell, gold, mother-of-pearl, 90.2 cm, a gift of Maria Amalia, in the Schatzkammer since 1863), no. 1129 for a knob size (6 cm × 3 cm), and three CC0 Rijksmuseum sticks on Commons (BK-NM-7544, BK-KOG-621, BK-NM-12519: 91 cm × 2 cm, brass tip). Links only, no image in the repo.
- 2026-11-29: step 2 done - `art/treasures/spazierstock.py` builds the stick headless in Blender 5.2.1: 1,880 triangles (knob 504, dome 308, collar 384, shaft 336, ferrule 208, eyelets 120, hole floors 20), one mesh, one material, two 1024 px images (base colour; metallic / roughness), 0.902 m. The texture is painted with numpy: warped-noise tortoiseshell, gold piqué dots, bands and a festoon, four gold-rimmed medallions with a mother-of-pearl bust in profile (wig, queue and bow, jabot, gold drapery), a gold rosette on the top, a near-black fibrous baleen shaft. Each face is turned to match its part's outward direction (single-sided material). Renders: `test-results/contribute/TASK-004/spazierstock-whole.png`, `-upper.png`, `-knob.png`. The `.blend` (1,247,166 bytes) is written with `bpy.data.libraries.write`; checked on the decompressed file: blocks GLOB, SC, OB, ME, MA, 2 × IM, no UI, no local path.
- 2026-11-29: step 3 done - `public/assets/models/treasures/spazierstock.glb`: 185,076 bytes, 1 mesh, 1,880 triangles, material OPAQUE (single-sided), textures WebP 110,232 + 57,490 bytes, kept as exported (`inspect-glb.ts`). Within the budget (3,000 triangles, 1 material, 1024 px, 500 KB). The script clamps projected UVs to 0..1 (one dome vertex came out at −2.7e−9, which stopped the pack step from quantizing UVs).
- 2026-11-29: step 4 done - `src/assets/manifests/treasures.ts` (new): `treasures.spazierstock` (185,076 bytes, area interiors, no eras: never fetched until placed). `public/assets/LICENSES.json`: record `karlsberg-quest.spazierstock` (CC0-1.0, author kniest94, source the `.blend` on GitHub, German name: after Schatzkammer no. 1130, knob FIKTION); the policy sentence now names TASK-003 and TASK-004. `tests/assets.test.ts`: 25/26; the one failure is the symlink case, which needs symlink rights on Windows (`EPERM`), the same on `main`.
- 2026-11-29: step 5 done - new `tests/treasures.test.ts`: each treasures model under 500 KB, at most 3,000 triangles, one material, WebP textures at most 1024 px, real size, +Y up with the origin inside the footprint and at the base or above, no animation or skin; the walking stick is 0.902 m along +Y, knob up, centred on the shaft axis (bounds x ±0.0146, y −0.8759..0.0261, z ±0.0146). New `tests/glb-fixture.ts`: the GLB reader (meshopt, WebP) and the triangle count, now shared with `tests/weapons.test.ts` (it throws on a non-triangle primitive). Treasures 3/3, weapons 4/4; `pnpm typecheck` green.
- 2026-11-29: step 6 done - look check. Blender renders (Eevee): `test-results/contribute/TASK-004/spazierstock-whole.png` (900 × 1600), `-upper.png`, `-knob.png`. In the game on the real GPU (1280 × 720, `?era=1789`, `kq.spawnAsset`, then placed on the view axis with a medallion facing the camera; camera zoom 1.6 and 5 for the shots, since the near plane is 0.2 m): `ingame-stand.png`, `ingame-knob.png`; the model loads through the asset loader with world light (one MeshStandardMaterial, single-sided, 1,880 triangles). Three rounds on the look: the tortoiseshell noise is domain-warped (it followed the noise grid), the busts are drawn as profile silhouettes (wig, queue and bow, jabot, drapery), the knob is fuller with a flatter dome, and the shaft strip moved off the atlas edge (a light seam). Renders and shots are local, not committed.
- 2026-11-29: step 7 done - docs: `art/treasures/README.md` (rebuild, budget, axes, FAKT with sources, FIKTION, CC0 references), `docs/ART-DIRECTION.md` §8 (the second track; a model after a piece with no free photo follows the catalogue text and labels its inventions FIKTION), `CONTRIBUTING.md` (link to the treasures README), `docs/ARCHITECTURE.md` (D-009 note), `docs/PRD.md` changelog row. This task's notes: the stick confirmed as no. 1130; Hebe and Ceres survive as former stove crowns (bronze, Mannlich, Paris about 1785, Residenzmuseum room 100), and their entry does not name the Karlsberg. No `docs/ACTION-RPG.md` §14 row: nothing in the game uses the model yet.
- 2026-11-29: step 8 done, gates green - `pnpm typecheck`, `pnpm validate` (28 warnings, none new), `pnpm build` (the GLB is in `dist/assets/models/treasures/`). `pnpm test`: 2,906 passed; failing locally only Windows cases: the known files (`content-packs`, `save-fuzz`, `voice-moss`, `voice-assets`, `voice-service`), `routes` byte-for-byte (a CRLF checkout) and the `assets` symlink case (`EPERM`); `i18n-text` timed out once while Blender ran and passes alone. The script was tidied after the build; a second build gives a byte-identical raw GLB. Committed as d8ccb09c (model, manifest, licence, tests); e2e `art` is running.
- 2026-11-29: shipped - merged `main` (54 commits; one conflict in the `docs/PRD.md` changelog, both rows kept), then `pnpm typecheck`, `pnpm validate` and `pnpm build` green again. PR <https://github.com/schloss-karlsberg/karlsberg-quest/pull/171>. E2E locally (`--workers=1`): `e2e/art.spec.ts` 2 of 3 green, the `?q=high` test times out at its screenshot as on untouched `main` here; CI is the reference. Status stays `todo` (running collection task).

## Models so far
<!-- Append one line per model: - [x] <German name> (<English>) · <file> · @author · PR #n -->
- [x] Spazierstock Herzog Karls II. August (walking stick of Duke Karl II. August) · `public/assets/models/treasures/spazierstock.glb` · @kniest94 · PR #171

## Notes
- Task stays open until the owner closes it.
- The historical claims here come from the owner's notes and are unverified, except the ones checked below.
- **Checked 2026-11-29** in the room books of the Residenz München (<https://www.residenz-muenchen.de/deutsch/service/Raumbuch_Schatzkammer.pdf>, <https://www.residenz-muenchen.de/deutsch/service/Raumbuch_Residenzmuseum.pdf>):
  - **Prunk-Spazierstock:** confirmed. It is Schatzkammer no. 1130 (room IX), German or Italian (?), about 1730: a baleen shaft and a tortoiseshell knob with gold piqué and busts of gold and mother-of-pearl, 90.2 cm. It was a gift of Maria Amalia of Saxony to Karl II. August and came into the Schatzkammer in 1863 (`Raumbuch_Schatzkammer.pdf`, pp. 267–268; details in `art/treasures/README.md`).
  - **Hebe and Ceres:** what survives are two former stove crowns („ehemalige Ofenbekrönungen“), not whole stoves. They are bronze figures, patinated and partly gilt, designed by Johann Christian von Mannlich, Paris, about 1785, in room 100 of the Residenzmuseum („Themenraum Max I. Joseph“; `Raumbuch_Residenzmuseum.pdf`, p. 89). The entry does not name the Karlsberg.
- Hunting weapons (incl. the flintlock rifles) are in TASK-003.
