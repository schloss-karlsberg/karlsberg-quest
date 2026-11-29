---
id: TASK-003
aliases:
- TASK-003
title: '3D models: princely hunting and parade weapons'
slug: 3d-models-princely-hunting-and-parade-weapons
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
updated: 2026-11-28
---

# 3D models: princely hunting and parade weapons

> **Running collection task.** It stays open until the owner closes it. Each contributor picks
> **one** weapon, models it in Blender, opens a PR, and adds a line to "Models so far" below.
> Don't move it to `done` yourself; leave it in `todo` (or put it back there after your PR).

## Current work

- Keep accepting additional CC0 weapon models against the existing per-model checklist.
- Gates installs the WebP encoder so the oversized-texture regression can exercise the real packer on Linux.

## Description

Duke Karl II. August of Pfalz-Zweibrücken, who built the Karlsberg, was notorious for his
excessive passion for hunting. Around the Karlsberg grounds he had huge game enclosures built.
The Bayerisches Nationalmuseum in Munich has a hall dedicated to the princely hunt of the
Wittelsbachs, with ornate hunting and parade weapons:

- hunting swords (**Jagdschwerter**)
- hangers / hunting cutlasses (**Hirschfänger**)
- boar swords and boar spears (**Saufänger**, **Saufeder**)
- ornate flintlock hunting rifles (**Steinschloss-Jagdgewehre**) of the Wittelsbachs, partly made
  for the court by Zweibrücken gunsmiths (Bayerisches Nationalmuseum). *Per owner notes — verify
  before using in lore/codex.*

**What to make:** one hunting or parade weapon of your choice, inspired by that kind of collection
(second half of the 18th century fits the game best). It should be an original model in the spirit of
the period, not a scan or a copy of a specific museum piece. Use only **public-domain or CC0**
reference images (e.g. Wikimedia Commons files marked PD/CC0); list your references in the PR.
No copyrighted photos go into the repo or into textures.

## Pipeline and conventions (read first)

- **Rules:** `CONTRIBUTING.md` (CC0 / licensed AI only, credits, untrusted downloads) and
  `docs/ART-DIRECTION.md` §8 "Assets" (licence, pipeline, layout, manifest + loader).
- **Look:** stylized modern game look (`docs/ART-DIRECTION.md` top): clean shapes, readable
  silhouette, rich but not noisy materials (steel, gilded brass, horn/antler, wood grip). No
  photoreal scan detail.
- **Blender:** the repo's Blender work so far is the character pipeline in `scripts/chars/`
  (`README.md`, `mpfb/README.md`; Blender 5.3.0). For a weapon, plain hand modelling is fine.
- **Export and pack:** export glTF/GLB from Blender, then pack it:
  `pnpm assets:pack <raw.glb> public/assets/models/weapons/<name>.glb --tex 1024`
  (`scripts/assets/pack-gltf.ts`: weld/prune, WebP textures, meshopt). Check it with
  `npx tsx scripts/assets/inspect-glb.ts public/assets/models/weapons/<name>.glb`
  (materials, textures, triangles). The `weapons/` folder is new; the first PR creates it.
- **Source file:** commit the `.blend` next to the art sources, proposal: `art/weapons/<name>.blend`
  (packed textures, no external paths, no personal data in file paths). Keep it small (under ~10 MB).
- **Manifest:** add an entry to a new `src/assets/manifests/weapons.ts` (same shape as
  `src/assets/manifests/architecture.ts`: `id`, `kind: 'model'`, `url`, `area`, `bytes`, `licence`).
- **Credits:** add a record to `public/assets/LICENSES.json` (name, author, source, licence, files,
  what was done, date). `tests/assets.test.ts` checks every file has a record and the byte count is right.
  - **Own work as a source** (the first PR, the Hirschfänger, 2026-11-28; the owner confirms in
    review): the record's `source` is your `.blend` on GitHub,
    `https://github.com/schloss-karlsberg/karlsberg-quest/blob/main/art/weapons/<name>.blend`
    (`OWN_WORK_SOURCE` in `src/assets/types.ts`); `tests/assets.test.ts` checks the file exists.
    Your own model is released as CC0 (MIT for code). Example: `art/weapons/README.md`.
- **Budget (proposal, nothing official yet):** at most **3,000 triangles** per weapon (a spear
  or a rifle may use up to 4,000), **one material** (two if really needed), **one 1024 px texture set**
  (base colour + optional normal/ORM, WebP after packing), packed GLB **under 500 KB**. Real-world
  scale in metres, +Y up, origin at the grip (where the hand holds it), blade along +Z, no animation.

## Where it could appear in the game (optional ideas, not part of this task)

- As a display piece: a weapon rack or wall trophy in a castle room or a hunting lodge
  (`src/systems/interiors/`, e.g. `props.ts`, `festsaal.ts`), or in the hunt chapter
  ("Die Parforcejagd", `docs/ACTION-RPG.md`).
- As an item: `src/rpg/items.ts` already has `kind: 'weapon'` entries (the Messstab line).
  A Hirschfänger could be a pickup or a collection item there. German name and text required.
- As equipment on NPCs: the Pikeur or the huntsmen in the hunt chapter.

## Acceptance Criteria (per model / per PR)
- [ ] One weapon, original model, inspired by the princely hunting collection; references are PD/CC0 and listed in the PR
- [ ] `.blend` source committed (proposed `art/weapons/<name>.blend`)
- [ ] Packed GLB in `public/assets/models/weapons/<name>.glb` via `pnpm assets:pack`
- [ ] Within the budget above (paste the `inspect-glb.ts` output in the PR)
- [ ] Record in `public/assets/LICENSES.json` and an entry in `src/assets/manifests/weapons.ts`; `pnpm test` (incl. `tests/assets.test.ts`) passes
- [ ] Screenshot of the model in the PR (Blender render or in the game)
- [ ] Conventional Commit / PR title, e.g. `feat(content): add a Hirschfänger model`
- [ ] A line added to "Models so far" below

## Plan: kniest94 - Claude Opus 5.5
_Status: approved 2026-11-28_

**Weapon:** a **Hirschfänger** (hunting hanger), German, about 1760 to 1780: a short single-edged blade with a clipped point and a fuller, gilt brass S-shaped quillons with acorn ends, a small shell guard on the outer side, a stag-antler grip with gilt studs, and a gilt pommel cap. Original model in the spirit of the period, not a copy of one museum piece.

**Approach:** The model is built in Blender by a Python script (`art/weapons/hirschfaenger.py`, run headless), so it can be rebuilt and reviewed, and the saved `.blend` can still be edited by hand. One material with one texture set:
- base colour: steel, gilt brass and antler swatches, a gilt etched band on the blade;
- metallic / roughness: the same zones.

The script writes the `.blend` (textures packed) and a raw GLB with WebP textures; `pnpm assets:pack` makes the game file. There is no `cwebp` on this machine, so the pack script keeps a texture that is already WebP and within `--tex` as it is (it only re-encodes the others, as before). The open point of the first PR: own work gets the repo URL as its allowed source (`ALLOWED_SOURCES`), and the asset test checks that the named source file exists. The owner decides on that in the PR. Nothing in the game uses the model yet (the task's "Where it could appear" ideas stay follow-ups).

**Files to touch:**
- `art/weapons/hirschfaenger.py` (new): the Blender build script (geometry, UVs, texture, material, export).
- `art/weapons/hirschfaenger.blend` (new): the saved source, packed textures, no local paths.
- `art/weapons/README.md` (new): how to rebuild, the PD/CC0 references (links only), the sourced facts.
- `public/assets/models/weapons/hirschfaenger.glb` (new): the packed model.
- `src/assets/manifests/weapons.ts` (new): the manifest entry (`weapons.hirschfaenger`, kind `model`, no eras, so it is never fetched until something places it).
- `public/assets/LICENSES.json`: the own-work record (CC0-1.0, source = the `.blend` on GitHub) and the policy text.
- `src/assets/types.ts`: the repo URL in `ALLOWED_SOURCES`, the `LicenceRecord.source` comment.
- `scripts/assets/pack-gltf.ts`: keep WebP textures that already fit.
- `tests/assets.test.ts`: an own-work record names a file that exists in the repo.
- `tests/weapons.test.ts` (new): every weapons model stays in the budget.
- `docs/ART-DIRECTION.md` §8, `CONTRIBUTING.md` (art assets): own Blender models, how they are credited.
- `docs/PRD.md`: changelog row.
- this task file: plan, progress, the open point, "Models so far".

**Steps:**
- [x] 1. References and facts: PD/CC0 pictures of 18th-century Hirschfänger (Met Open Access, Wikimedia Commons; licence checked per file, links only, no image in the repo), and the facts with sources in `art/weapons/README.md`.
- [x] 2. The Blender script: blade, quillons, shell, grip, pommel; UVs, the texture set, one material; real scale, origin at the grip, blade along +Z, spine +Y. It writes the `.blend` and the raw GLB.
- [x] 3. `pack-gltf.ts` keeps fitting WebP textures; pack the GLB; `inspect-glb.ts` within the budget.
- [x] 4. Licence record, `ALLOWED_SOURCES`, policy text and `src/assets/manifests/weapons.ts`.
- [x] 5. Tests: the own-work source exists (`tests/assets.test.ts`); the weapons budget (`tests/weapons.test.ts`).
- [x] 6. Look check: a Blender render (side and three-quarter view) and the model in the game (placed by the console next to the player, 1789 daylight), screenshots.
- [x] 7. Docs: `docs/ART-DIRECTION.md` §8, `CONTRIBUTING.md`, `docs/PRD.md`, `art/weapons/README.md`, this task's open point.
- [x] 8. Gates and commit: `pnpm typecheck`, `pnpm test`, `pnpm validate`, `pnpm build`.

**Test plan:**
- `pnpm exec vitest run tests/assets.test.ts tests/weapons.test.ts`. The weapons test reads each weapons GLB with gltf-transform and checks: at most 3,000 triangles (4,000 for a spear or a rifle), at most two materials, textures at most 1024 px, under 500 KB, real scale (longest side 0.3 to 2.5 m), the longest axis is Z, the origin inside the grip end.
- `npx tsx scripts/assets/inspect-glb.ts public/assets/models/weapons/hirschfaenger.glb`, output into the PR.
- No e2e: nothing in the game loads the model. The in-game look is checked by hand: `pnpm dev`, `http://localhost:5280/?debug&nosave&fresh&notitle&era=1789`, the model placed next to the player from the console, screenshot in daylight.
- Before screenshots: none, the model is new (nothing to compare).

**Risks:**
- The glTF exporter's WebP output and the metallic / roughness packing in Blender 5.2 (this machine has 5.2.1, the chars README names 5.3.0). Fallback: PNG textures and installing `cwebp`.
- The thin blade and the small parts must hold up in the game's light and at distance: check in the game, not only in Blender.
- Own work as an allowed source needs the owner's OK; until then the PR says so.

**Open questions:**
- Weapon: Hirschfänger (recommended), or a Saufeder (boar spear) or a Jagdschwert?
- Credit: the licence record's author as `kniest94`, or another name?
- `cwebp`: keep WebP from Blender as planned (no new tool), or would you rather install `cwebp`?

## Progress: kniest94 - Claude Opus 5.5

- Branch: `feat/task-003-hirschfaenger`
- 2026-11-28: plan approved.
- 2026-11-28: step 1 done - references and facts in `art/weapons/README.md`: the DHM text on 18th-century Hirschfänger (more delicate, shorter blade, cast gilt brass hilt, small shell and quillons, often no knuckle guard), the BNM piece W 2732 (curved blade, antler grip, brass shell with stag and hind), sizes from four public-domain Met records (64 to 75 cm, blades 52 to 59 cm), and Boeheim's 1890 illustration on Commons (PD). Links only, no image in the repo.
- 2026-11-28: step 2 done - `art/weapons/hirschfaenger.py` builds the Hirschfänger headless in Blender 5.2.1: 2,114 triangles (blade 502, guard 44, quillons 460, shell 296, grip 332, ferrule 120, cap 252, studs 108), one mesh, one material, two 1024 px images (base colour; metallic / roughness), 0.69 m, blade 0.55 m. Renders: `test-results/contribute/TASK-003/hirschfaenger-side.png`, `-three-quarter.png`. Plan change: the `.blend` is written with `bpy.data.libraries.write` (the scene and its data, no UI), because the workspaces' file browsers kept the local working folder (a path with the user name); checked on the decompressed file: no local path. Blender resolves relative paths against the drive root, so the script makes them absolute.
- 2026-11-28: step 3 done - `scripts/assets/pack-gltf.ts` keeps a texture that is already WebP within `--tex` (no second lossy pass, no `cwebp`); other textures go through `cwebp` as before. `public/assets/models/weapons/hirschfaenger.glb`: 98,436 bytes, 1 mesh, 2,114 triangles, material OPAQUE (single-sided), textures WebP 52,700 + 19,558 bytes (`inspect-glb.ts`). Within the budget (3,000 triangles, 1 material, 1024 px, 500 KB).
- 2026-11-28: step 4 done - `src/assets/types.ts`: `OWN_WORK_SOURCE` (the repo on GitHub, `blob/main/`) in `ALLOWED_SOURCES`, the record comments say what source and date mean for own work. `public/assets/LICENSES.json`: record `karlsberg-quest.hirschfaenger` (CC0-1.0, author kniest94, source the `.blend` on GitHub, German name with FIKTION) and one policy sentence on own models. `src/assets/manifests/weapons.ts`: `weapons.hirschfaenger` (98,436 bytes, area interiors, no eras: never fetched until placed). `tests/assets.test.ts` green (8/8).
- 2026-11-28: step 5 done - `tests/assets.test.ts` (+1): every own-work record names a file under `art/` that exists, with an author. New `tests/weapons.test.ts`: each weapons model under 500 KB, 0.3 to 2.5 m long, longest axis Z with the business end along +Z, origin inside, at most 3,000 triangles (4,000 above 1.2 m), at most two materials, WebP textures at most 1024 px, no animation or skin. The Hirschfänger: bounds x −0.011..0.020, y −0.047..0.040, z −0.077..0.610. Both green (11/11).
- 2026-11-28: step 6 done - look check. Blender renders (Eevee, 1600 × 900): `test-results/contribute/TASK-003/hirschfaenger-side.png`, `hirschfaenger-three-quarter.png`. In the game on the real GPU (1280 × 720, `?era=1789`, `kq.spawnAsset` then placed 0.62 m and 0.36 m in front of the camera): `ingame-hand.png`, `ingame-hilt.png`; the model loads through the asset loader with world light and the sky IBL (one MeshStandardMaterial, single-sided, 2,114 triangles). Plan change: fully metallic steel and gilt read dark in the game (its IBL is 0.45, the hemisphere ambient does most of the fill; first try: `ingame-*-metal1.png`), so steel is metallic 0.70 and gilt 0.75, as the avatar's brass (0.75); the GLB is now 100,004 bytes. Blender's `.blend1` backups are ignored (`.gitignore`). Renders and shots are local, not committed.
- 2026-11-28: step 7 done - docs: `docs/ART-DIRECTION.md` §8 (own work as a licence source, „Own models“: `art/<track>/`, a UI-free `.blend`, the build script, WebP kept by the pack step, the GitHub source, metalness about 0.7 to 0.75 in the game; the pipeline comment), `CONTRIBUTING.md` (own models welcome as CC0), `docs/ARCHITECTURE.md` (D-009 note), `docs/PRD.md` changelog row, `art/weapons/README.md`; this task's open point and the same point in TASK-004 now say how own work is credited. No `docs/ACTION-RPG.md` §14 row: nothing in the game uses the model yet.
- 2026-11-28: step 8 done, gates green - `pnpm typecheck`, `pnpm validate` (28 warnings, none new), `pnpm build` (the GLB is in `dist/assets/models/weapons/`). `pnpm test`: 2,655 passed; failing locally only the known Windows files (`content-packs`, `save-fuzz`, `voice-moss`, `voice-assets`, `voice-service`: path separators and symlinks, the same on `main`). No e2e: nothing in the game loads the model; checked by hand on the real GPU (step 6).
- 2026-11-28: shipped - PR: https://github.com/schloss-karlsberg/karlsberg-quest/pull/156 (the task stays `todo`: running collection). e2e `art` + `smoke` 11/14 locally; three time out under SwiftShader at a screenshot or a click (also alone); the same three on untouched `main` are being checked.
- 2026-11-28: on untouched `main` 44227c02 (this branch's base) in a worktree on this machine, the same three e2e tests time out the same way (art `?q=high`, smoke tour start with audio, smoke every era), so they are this machine, not the change; the worktree is removed. Merged `origin/main` into the branch (`docs/PRD.md`: both changelog rows kept).

## Models so far
<!-- Append one line per model: - [x] <German name> (<English>) · <file> · @author · PR #n -->
- [x] Hirschfänger (hunting hanger) · `public/assets/models/weapons/hirschfaenger.glb` · @kniest94 · PR #156

## Notes
- Task stays open until the owner closes it.
- German terms: Jagdschwert (hunting sword), Hirschfänger (hanger / hunting cutlass), Saufänger
  (boar sword), Saufeder (boar spear), Steinschloss-Jagdgewehr (flintlock hunting rifle),
  Prunkwaffe (parade weapon).
- See also TASK-004 (surviving Karlsberg treasures) for the non-weapon pieces.
- Museum named, not linked: the URL of the museum's online collection was not checked.
