---
id: TASK-230
aliases:
- TASK-230
title: 'Tour camera: crowding by walkers, rocks and poles'
slug: tour-camera-crowding
status: done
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
updated: 2026-12-03
---

# Tour camera: crowding by walkers, rocks and poles

Round-thirteen playtest R13-8: in the tour the camera is very close and the frame is cluttered.

- At the Quelle trough the player model dithers and a dark blurred pole or branch cuts across the screen.
- On the Felsenpfad the camera hugged a huge rock that filled a third of the view.
- Walking in the group, other walkers' heads and bodies fill the frame.

## Done (round sixteen, 2026-12-03, branch `fix/r16-tour-view`)

The full tour was played on the real GPU (Apple M5 Pro, ANGLE Metal, desktop Chrome) by a
scripted follower in real time, at desktop size (1720×1232 canvas pixels, Hoch and Niedrig) and
in a 640×360 viewport, with a ray probe from the lens naming every mesh within 2.2 m of it.

- **Passing visitors.** Offending meshes: the visitors' own bodies (`characters.human.adventurer`,
  `…woman`, `…farmer`: `Adventurer_Body_1`, `Adventurer_Head_4`, `Formal_Body_2`, `Farmer_Pants`
  and the rest of the stand-ins' parts), drawn at 20–60 % as a dither the size of the frame: at
  every stop the gathering stands where the boom puts the camera, and on the walks the files
  pass through it. Fixed: people at the lens or between it and the character are not drawn
  (`lensDistance` / `lensFade`, npc/look.ts); the person walked up to stays whole. Tests:
  `tests/npc-look.test.ts`, `tests/people.test.ts`; `e2e/walk.spec.ts` (b).
- **Quelle fittings.** Offending solids: the mossy boulders (`HOLLOW_BOULDERS`), the hollowed-log
  trough, the dry wall and the information board in `scenery-karlsbergquelle-props`. Camera
  collision was two-dimensional, so a boulder a metre behind the character stopped the boom
  like a house wall: the rig pulled in to 0.55 m, rose over the head and looked straight down
  (the dithered player model; the dark band across the screen was the brook `quelle-brook` seen
  from above). Fixed: solids carry their top, the boom passes over what ends below the lens.
  Before the wall, in eight directions at the resting pitch, 167 of 488 poses were squeezed;
  now 1. Tests: `tests/camera.test.ts`, `tests/quelle-place.test.ts`.
- **Felsenpfad.** The sandstone rocks and benches carry tops too. What still fills the lower
  right corner at the stop is the terrain bank itself (solid ground, no mesh to fade): the boom
  cranes over it and the group, the sign and the path stay in view. Accepted.
- **Trunks.** A beech whose bark was 0.5–1.5 m from the lens stood as a dithered column over up
  to a quarter of the frame. Gone inside 0.8 m now (`SEE_LENS`), the dithered band 0.6 m deep.
- **Frame time, 16 people, with and without the fade** (interleaved batches, every frame
  finished on the GPU): standing at the Quelle 28.1 ms / 29.1 ms median, walking in the files
  26.2 ms / 28.1 ms; draw calls and triangles identical. `docs/PERFORMANCE.md` §3.11.
- Not fixed, noted: at 640×360 without touch the desktop HUD (objective line, vitals, the
  control hint and the dialogue card) overlaps itself. A layout matter for the HUD package; the
  3D view is clear at that size.
