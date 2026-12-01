---
id: TASK-230
aliases:
- TASK-230
title: 'Tour camera: crowding by walkers, rocks and poles'
slug: tour-camera-crowding
status: todo
priority: 3
owner: ''
projects: []
customers: []
tags:
- camera
- render
- dev
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-01
updated: 2026-12-01
---

# Tour camera: crowding by walkers, rocks and poles

Round-thirteen playtest R13-8: in the tour the camera is very close and the frame is cluttered.

- At the Quelle trough the player model dithers and a dark blurred pole or branch cuts across the screen.
- On the Felsenpfad the camera hugged a huge rock that filled a third of the view.
- Walking in the group, other walkers' heads and bodies fill the frame.

## Done already (PR #196)

- Placed solid NPCs (story placements that are not bound to a live person) dither to a ghost (20 %)
  when the rig's lens is within 0.7–1.7 m of their chest (`lensFade` / `lensFor` in
  `src/systems/npc/look.ts`). Not in photo mode, not under a cut-scene camera, not for the
  conversation partner. Test: `tests/npc-look.test.ts`.
- This does NOT reach the walking tour group: the walkers are people-API persons
  (`src/systems/walk/bodies.ts` → `src/systems/people/standin.ts`), and a placement bound to a
  person hides its own figure. The walkers in R13-8 are therefore not faded yet (item 0 below).

## Still to do

0. **Lens fade for people-API persons.** Give the people system the same fade (registry `tick`
   knows the camera; pass the lens distance in `PersonTick` and dither the person's solid
   materials with `alphaHash`). The authored bodies share their materials (`owned: false` in
   `src/systems/people/authored.ts`), so a per-person fade needs a per-person material or a
   per-mesh uniform; measure the cost with 16 walkers on a real GPU.
1. **Rocks and poles that are not forest props.** Vegetation props (ferns, bushes, rocks from
   `src/world/vegetation/props.ts`) and trees already get the see-through patch (`SEE_GLSL`). Find
   what the Felsenpfad rock and the Quelle "pole" are (scenery GLB, a building part, a fence post?)
   with `kq.debug` at the two spots, and give their materials the same patch, or a lens-only fade.
2. **Boom against big rocks.** Where the boom shortens against a rock face, prefer to swing it
   sideways or raise it a little (the rig's crane) instead of pressing the lens into the rock.
   Check `CameraRig` collision (`free()`, the crane) on the Felsenpfad.
3. **Walk spacing.** The group walks bunched around the player; give the followers a lateral
   offset away from the camera's line to the player (walk runtime `src/systems/walk/`).
4. Playtest: walk the whole tour on desktop and at 640×360; no walker, rock or pole covers more
   than a quarter of the frame for more than a moment.
