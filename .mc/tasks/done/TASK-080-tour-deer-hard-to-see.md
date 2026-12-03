---
id: TASK-080
aliases:
- TASK-080
title: Tour deer are hard to see from the sneak path
slug: tour-deer-hard-to-see
status: done
priority: 3
owner: ''
projects: []
customers: []
tags:
- dev
- tour
- photo
- ux
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-27
updated: 2026-12-03
---

# Tour deer are hard to see from the sneak path

## Done (round sixteen, 2026-12-03)

- **A roe doe and fawn instead of the scaled horse.** Both wear the CC0 deer of the Quaternius
  pack (`public/assets/models/characters/deer.glb`, same rig and clips as the horse),
  re-proportioned toward a roe per bone and recoloured (`src/systems/fauna/specs.ts`).
  Evidence: `tests/fauna.test.ts` „roe silhouette (TASK-080)“ (leg length, neck carriage, ears,
  tail, the fawn four fifths of the doe with a child's head) and „the deer model carries what
  the roe specs name“.
- **Kept: the grey-brown coat and the pale rump patch.** The coat colour is unchanged; the patch
  now also reaches round the haunches. Evidence: `tests/fauna.test.ts` „paint: the roe has a
  white rump and NO spots“.
- **Kept: the glade at 698 / −773, the lookout, the downhill view.** No content, route or
  cinematic file changed. Evidence: `tests/tour-slice.test.ts`, `tests/walk-system.test.ts`.
- **Kept: grazing, the chestnut reaction and the flight.** The behaviour layer
  (`src/systems/animals/`) is untouched; grazing now uses the long neck from a level back.
  Evidence: `tests/animals-deer.test.ts`, `tests/animals-system.test.ts`, `tests/fauna.test.ts`
  „deer graze on straight legs from a level back“ and „deer walk without sliding“;
  `e2e/animals.spec.ts` (e), (f).
- **Photo framing.** The targets' spheres still hold the animals. Evidence: `tests/fauna.test.ts`
  „photo framing: the target spheres … hold the standing doe and fawn“.
- **Checked under fog at pixel ratio 1 and 2 on a real GPU from the marker approach, third
  person against the viewfinder.** Apple M5 Pro (Metal), Chrome, 1309 × 739, Hoch and
  Niedrig, at 30, 20 and 15 m, viewfinder at 1× and 2×, grazing, a noise landing, the flight
  and the `reh` shot. Pixel ratio 2 was set in the page on a 1× display; Hoch renders at most
  1.25× there, so that is what a 2× display shows. Result: through the viewfinder
  at 2× the pair reads as a roe doe and her fawn at every distance; in third person it does at
  15 and 20 m, and at 30 m (about a dozen pixels per animal) what reads is the white rump and
  the raised head, as before. Recorded in `docs/design/tour/README.md`, „The deer stop“.

## Left to a person

- The first shutter's cost on a slower device, and how the pair reads on a phone's screen:
  TASK-202, „Deer stop“. If the shutter hitches, measure the visibility readback and the ray
  fallback separately.
